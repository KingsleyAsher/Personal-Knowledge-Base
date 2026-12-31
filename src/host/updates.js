import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { parseKnowledgeVersion, compareKnowledgeVersions, updateDecision } from './versioning.js'

// Manifest checks remain read-only. Every newer selected-channel version is eligible
// for automatic installation; verification and activation stay host-managed.
export const UPDATE_REPOSITORY = 'https://github.com/KingsleyAsher/Personal-Knowledge-Base'
export const UPDATE_MANIFEST_URL = 'https://raw.githubusercontent.com/KingsleyAsher/Personal-Knowledge-Base/main/release-manifest-v2.json'
export const UPDATE_PREVIEW_MANIFEST_URL = 'https://raw.githubusercontent.com/KingsleyAsher/Personal-Knowledge-Base/main/preview-manifest.json'
export const UPDATE_INTERVAL_MS = 2 * 60 * 60 * 1000

export function startAutomaticChecks(checker, timers = globalThis) {
  const startup = timers.setTimeout(() => { void checker.check() }, 15000)
  const interval = timers.setInterval(() => { void checker.check({ force: true }) }, UPDATE_INTERVAL_MS)
  return () => { timers.clearTimeout(startup); timers.clearInterval(interval) }
}

export function compareStableVersions(a, b) {
  if (parseKnowledgeVersion(a)?.channel !== 'stable' || parseKnowledgeVersion(b)?.channel !== 'stable') throw Error('版本号格式无效')
  return compareKnowledgeVersions(a, b)
}

export function compareReleaseVersions(a, b) {
  return compareKnowledgeVersions(a, b)
}

const REPO_PATH = 'KingsleyAsher/Personal-Knowledge-Base'
const MAX_UPDATE_BYTES = 16 * 1024 * 1024
export const UPDATE_PACKAGE_NAMES = Object.freeze(['@kingsleyasher/dsh-knowledge-base'])
export const UPDATE_PART_BYTES = 384 * 1024
export const UPDATE_SOURCES = Object.freeze([
  { id: 'gitee', name: 'Gitee', repository: 'https://gitee.com/' + REPO_PATH,
    file: rel => 'https://gitee.com/' + REPO_PATH + '/raw/main/' + rel,
    hosts: ['gitee.com', 'raw.giteeusercontent.com'] },
  { id: 'gitcode', name: 'GitCode', repository: 'https://gitcode.com/' + REPO_PATH,
    file: rel => 'https://api.gitcode.com/api/v5/repos/' + REPO_PATH + '/raw/' + rel + '?ref=main',
    hosts: ['api.gitcode.com', 'raw.gitcode.com', 'gitcode.com'] },
  { id: 'github', name: 'GitHub', repository: UPDATE_REPOSITORY,
    file: rel => 'https://raw.githubusercontent.com/' + REPO_PATH + '/main/' + rel,
    hosts: ['raw.githubusercontent.com'] },
])

function selectedSources(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.some(id => !UPDATE_SOURCES.some(s => s.id === id))) throw Error('更新源无效')
  return [...new Set(ids)].map(id => UPDATE_SOURCES.find(s => s.id === id))
}

// Follow only a bounded set of HTTPS redirects belonging to the selected service.
// No cookies, authorization, mirror-provided download URLs or user paths are sent.
async function sourceBytes(fetchFn, source, rel, limit, timeoutMs) {
  const controller = new AbortController()
  let timer = setTimeout(() => controller.abort(), timeoutMs)
  // Large archives may take longer than a metadata request. Bound idle time
  // between chunks, and retain a separate hard ceiling for the whole download.
  const streaming = limit > 1024 * 1024
  const rawDeadlineMs = streaming ? (source.id === 'github' ? 5 * 60 * 1000 : 90 * 1000) : 0
  const deadline = rawDeadlineMs ? setTimeout(() => controller.abort(), rawDeadlineMs) : null
  const progress = () => { if (streaming) { clearTimeout(timer); timer = setTimeout(() => controller.abort(), timeoutMs) } }
  let url = source.file(rel)
  try {
    for (let redirects = 0; redirects <= 4; redirects++) {
      const target = new URL(url)
      if (target.protocol !== 'https:' || target.port || target.username || target.password || !source.hosts.includes(target.hostname)) throw Error('更新源跳转不受信任')
      const response = await fetchFn(url, { signal: controller.signal, redirect: source.id === 'github' ? 'error' : 'manual', cache: 'no-store',
        headers: { accept: '*/*', ...(source.id.startsWith('gitcode') ? { referer: source.repository } : {}) } })
      if ([301,302,303,307,308].includes(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (!location || redirects === 4) throw Error('更新源跳转次数过多')
        url = new URL(location, url).href
        continue
      }
      if (!response.ok) throw Object.assign(Error('HTTP ' + response.status), { status: response.status })
      progress()
      if (!response.body) throw Error('更新源未返回内容')
      if ((response.headers.get('content-type') || '').toLowerCase().includes('text/html')) { await response.body.cancel(); throw Error('更新源返回网页，无法作为下载文件') }
      const reader = response.body.getReader(), chunks = []; let bytes = 0
      try {
        for (;;) {
          const { done, value } = await reader.read(); if (done) break
          progress()
          bytes += value.byteLength
          if (bytes > limit) { await reader.cancel(); throw Error('更新文件超过允许大小') }
          chunks.push(Buffer.from(value))
        }
      } finally { reader.releaseLock() }
      return Buffer.concat(chunks)
    }
  } catch (error) {
    if (controller.signal.aborted) throw Error('连接超时')
    throw error
  } finally { clearTimeout(timer); if (deadline) clearTimeout(deadline) }
}

// Look up only this plugin's installed release. Never send a local archive path.
export async function npmRelease(version, signal, fetchFn = globalThis.fetch) {
  if (parseKnowledgeVersion(version)?.channel !== 'stable') throw Error('Invalid registry version')
  const source = { id: 'npm', hosts: ['registry.npmjs.org'],
    file: () => 'https://registry.npmjs.org/' + UPDATE_PACKAGE_NAMES[0].replace('/', '%2f') + '/' + version }
  const raw = await sourceBytes((url, options) => fetchFn(url, { ...options,
    signal: signal ? AbortSignal.any([options.signal, signal]) : options.signal }), source, '', 256 * 1024, 8000)
  return JSON.parse(raw.toString('utf8'))
}

export function createUpdateChecker({ currentVersion, fetch: fetchFn = globalThis.fetch, now = Date.now, timeoutMs = 6000,
  previewManifestUrl = UPDATE_PREVIEW_MANIFEST_URL, sourceIds = UPDATE_SOURCES.map(s => s.id) } = {}) {
  // Legacy shared-service installs can see the stable feed, but migration stays manual.
  const localBase = /^(\d+\.\d+\.\d+)\+desktop\.\d+$/.exec(currentVersion)?.[1]
  const comparisonVersion = localBase || currentVersion
  const sources = selectedSources(sourceIds)
  let cached = null, expiresAt = 0, inflight = null
  async function channel(preview) {
    const results = await Promise.all(sources.map(async source => {
      try {
        const raw = await sourceBytes(fetchFn, source, preview ? 'preview-manifest.json' : 'release-manifest-v2.json', 1024 * 1024, timeoutMs)
        const m = JSON.parse(raw.toString('utf8'))
        if (preview && UPDATE_PACKAGE_NAMES.includes(m.package) && m.channel === 'preview' && m.active === false) return { source, ok: true, inactive: true }
        const parsedVersion = parseKnowledgeVersion(m.version, { allowLegacyPreview: preview })
        if (!UPDATE_PACKAGE_NAMES.includes(m.package) || parsedVersion?.channel !== (preview ? 'preview' : 'stable') ||
            m.tgz !== 'local-dsh-knowledge-base-' + m.version + '.tgz' || !/^[a-f0-9]{64}$/.test(m.sha256 || '')) throw Error('更新清单无效')
        if (!/^[a-f0-9]{16}$/.test(m.buildId || '') || !Number.isSafeInteger(m.bytes) || m.bytes < 1 || m.bytes > MAX_UPDATE_BYTES) throw Error('更新清单缺少有效的构建号或大小')
        return { source, manifest: m, ok: true }
      } catch (error) { return { source, ok: false, error: error instanceof SyntaxError ? '更新清单无效' : String(error.message || error).slice(0,180) } }
    }))
    const good = results.filter(x => x.ok && !x.inactive).sort((a,b) => compareReleaseVersions(b.manifest.version,a.manifest.version))
    const sourceStatus = results.map(x => ({ id: x.source.id, name: x.source.name, ok: x.ok, version: x.manifest?.version, error: x.error }))
    if (!good.length && results.some(x => x.inactive)) return { ok: true, available: false, updateAvailable: false, sourceStatus }
    if (!good.length) return { ok: false, sourceStatus, error: '检查更新失败：所有更新源暂不可用，请稍后重试' }
    const chosen = good[0], m = chosen.manifest
    if (good.some(x => x.manifest.version === m.version && (x.manifest.sha256 !== m.sha256 || x.manifest.bytes !== m.bytes || x.manifest.buildId !== m.buildId))) {
      return { ok: false, sourceStatus, error: '检查更新失败：相同版本的更新源摘要不一致，请稍后重试' }
    }
    const comparison = compareReleaseVersions(m.version,comparisonVersion)
    const autoInstallEligible = !localBase && updateDecision(comparisonVersion, m.version).automatic
    return { ok: true, currentVersion, latestVersion: m.version, channel: preview ? 'preview' : 'stable', updateAvailable: comparison > 0, autoInstallEligible, ahead: comparison < 0,
      onlineChecked: true, migrationRequired: Boolean(localBase), checkedAt: new Date(now()).toISOString(), source: chosen.source.repository, sourceId: chosen.source.id, sourceName: chosen.source.name,
      sourceIds: sources.map(s => s.id), sourceStatus,
      downloadUrl: chosen.source.file('dist/' + encodeURIComponent(m.tgz)),
      downloadSources: sources.map(s => ({ id: s.id, name: s.name, url: s.file('dist/' + encodeURIComponent(m.tgz)) })),
      notesUrl: chosen.source.repository + '/blob/main/' + (preview ? 'PREVIEW.md' : 'RELEASE.md'),
      tgz: m.tgz, sha256: m.sha256, bytes: m.bytes, buildId: m.buildId }
  }
  async function latest() {
    const [stable, preview] = await Promise.all([channel(false), previewManifestUrl ? channel(true) : null])
    const result = { ...stable, currentVersion, currentChannel: localBase ? 'local' : parseKnowledgeVersion(currentVersion, { allowLegacyPreview: true })?.channel || 'unknown', checkedAt: new Date(now()).toISOString() }
    if (preview?.ok) result.preview = preview.available === false || stable.ok && compareReleaseVersions(preview.latestVersion, stable.latestVersion) <= 0 ? { ok: true, available: false, updateAvailable: false, sourceStatus: preview.sourceStatus } : preview
    else if (preview) { result.previewError = '预览版信息暂不可用，可稍后重新检查'; result.previewSourceStatus = preview.sourceStatus }
    return result
  }
  return { check({ force = false } = {}) {
    if (inflight) return inflight
    if (!force && cached && now() < expiresAt) return Promise.resolve({ ...cached, cached: true })
    inflight = latest().catch(() => ({ ok: false, currentVersion, updateAvailable: false, autoInstallEligible: false, error: '更新检查暂不可用，已保留当前插件。' })).then(result => { cached = result; expiresAt = now() + (result.ok ? UPDATE_INTERVAL_MS : 5 * 60 * 1000); return result }).finally(() => { inflight = null })
    return inflight
  } }
}

/** Preflight the archive before handing it to the host package manager. */
export function verifyUpdateArchive(raw, release) {
  if (raw.length !== release.bytes || createHash('sha256').update(raw).digest('hex') !== release.sha256) throw Error('安装包摘要或大小不符，请重新检查更新')
  const tar = gunzipSync(raw, { maxOutputLength: 128 * 1024 * 1024 })
  let info = null
  const paths = new Set()
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = tar.subarray(offset, offset + 512)
    if (header.every((byte) => byte === 0)) break
    const text = (start, end) => header.subarray(start, end).toString('utf8').split('\0')[0]
    const octal = (value) => { if (!/^[0-7]+$/.test(value.trim())) throw Error('安装包 tar 字段无效'); return parseInt(value.trim(), 8) }
    const sum = [...header].reduce((total, byte, i) => total + (i >= 148 && i < 156 ? 32 : byte), 0)
    if (sum !== octal(text(148, 156))) throw Error('安装包 tar 校验失败')
    const size = octal(text(124, 136)), type = text(156, 157), name = [text(345, 500), text(0, 100)].filter(Boolean).join('/')
    const end = offset + 512 + size
    if (!Number.isSafeInteger(size) || end > tar.length) throw Error('安装包内容不完整')
    if (type === 'x' || type === 'g') {
      // Permit timestamps emitted by npm/Python tar; never accept path overrides.
      const metadata = tar.subarray(offset + 512, end).toString('utf8')
      if (/(?:^|\n)\d+ (?:path|linkpath|size)=/.test(metadata)) throw Error('安装包不允许重写路径或大小')
    } else {
      if (!['', '0', '5'].includes(type) || !name.startsWith('package/') || /[\\:]/.test(name) || name.split('/').includes('..')) throw Error('安装包含不允许的路径或链接')
      const canonical = name.replace(/\/$/, '').toLowerCase()
      if (paths.has(canonical)) throw Error('安装包含重复路径')
      paths.add(canonical)
      if (name === 'package/package.json') {
        if (info !== null || type === '5') throw Error('安装包清单重复或无效')
        info = JSON.parse(tar.subarray(offset + 512, end).toString('utf8'))
      }
    }
    offset += 512 + Math.ceil(size / 512) * 512
  }
  if (!UPDATE_PACKAGE_NAMES.includes(info?.name) || info.version !== release.latestVersion || !info.dsh?.bundle) throw Error('安装包名称、版本或插件声明不符')
  return info
}

/** Downloads only to a hash-specific cache. No client-supplied URL/path is used. */
export function createUpdateDownloader({ checker, cacheDir, fetch: fetchFn = globalThis.fetch, timeoutMs = 20000 } = {}) {
  let inflight = null, inflightVersion = null
  async function download(expectedVersion) {
    if (!cacheDir) throw Error('当前宿主未提供插件更新缓存目录')
    const checked = await checker.check({ force: true })
    const release = checked.preview?.latestVersion === expectedVersion ? checked.preview : checked
    if (!release.ok) throw Error(release.error)
    if (!release.updateAvailable) throw Error('没有可安装的新版本')
    if (!parseKnowledgeVersion(expectedVersion, { allowLegacyPreview: true }) || expectedVersion !== release.latestVersion) throw Error('发布版本已变化，请重新检查更新')
    if (release.tgz !== 'local-dsh-knowledge-base-' + expectedVersion + '.tgz' || !/^[a-f0-9]{64}$/.test(release.sha256 || '') || !/^[a-f0-9]{16}$/.test(release.buildId || '') || !Number.isSafeInteger(release.bytes) || release.bytes < 1 || release.bytes > MAX_UPDATE_BYTES) throw Error('发布清单缺少有效的大小、摘要或构建号')
    const dir = path.resolve(cacheDir, release.sha256)
    const target = path.join(dir, release.tgz)
    await mkdir(dir, { recursive: true })
    const result = { ok: true, spec: target, latestVersion: release.latestVersion, buildId: release.buildId, bytes: release.bytes, sha256: release.sha256 }
    try {
      const existing = await stat(target)
      if (existing.isFile() && existing.size === release.bytes) {
        verifyUpdateArchive(await readFile(target), release)
        return { ...result, cached: true }
      }
    } catch { /* missing or corrupt cache is downloaded again */ }
    const temporary = target + '.' + randomUUID() + '.tmp'
    const sources = selectedSources(release.sourceIds || ['github'])
    sources.sort((a,b) => (a.id === release.sourceId ? -1 : b.id === release.sourceId ? 1 : 0))
    // The npm tarball is byte-identical to the release archive. Domestic npm
    // mirrors serve it quickly and are not subject to raw-file moderation.
    const npmName = UPDATE_PACKAGE_NAMES.at(-1)
    const npmUrl = host => 'https://' + host + '/' + npmName + '/-/' + npmName.split('/').pop() + '-' + encodeURIComponent(expectedVersion) + '.tgz'
    const npmSources = [
      { id: 'npmmirror', name: 'npmmirror', hosts: ['registry.npmmirror.com', 'cdn.npmmirror.com'], file: () => npmUrl('registry.npmmirror.com') },
      { id: 'npm', name: 'npm', hosts: ['registry.npmjs.org'], file: () => npmUrl('registry.npmjs.org') },
    ]
    // Domestic raw endpoints can reject a large binary or trickle it for
    // minutes before failing. Their fixed, digest-addressed text parts are
    // small and reliable, so try them before any large raw archive. Parts are
    // not executable until the assembled archive passes the same full
    // preflight below.
    const partsSources = sources.filter(s => s.id !== 'github').map(mirror => ({ ...mirror, id: mirror.id + '-parts', name: mirror.name + ' 分片', parts: true }))
    const ordered = release.sourceId && release.sourceId !== 'github' ? [...npmSources, ...partsSources, ...sources] : [...sources, ...npmSources, ...partsSources]
    // Raw mirrors can expose a new manifest while denying the larger archive.
    // Use fixed maintainer-owned distribution endpoints, never manifest URLs.
    if (ordered.some(s => s.id === 'github')) {
      ordered.push({ id: 'github-pages', name: 'GitHub Pages', hosts: ['kingsleyasher.github.io'],
        file: () => 'https://kingsleyasher.github.io/Personal-Knowledge-Base/downloads/' + encodeURIComponent(release.tgz) })
      ordered.push({ id: 'github-release', name: 'GitHub Release', hosts: ['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'],
        file: () => UPDATE_REPOSITORY + '/releases/download/v' + encodeURIComponent(expectedVersion) + '/' + encodeURIComponent(release.tgz) })
    }
    const errors = []
    try {
      for (const source of ordered) {
        try {
          let raw
          if (source.parts) {
            const count = Math.ceil(release.bytes / UPDATE_PART_BYTES), parts = new Array(count)
            let next = 0, failed = false
            const results = await Promise.allSettled(Array.from({ length: Math.min(3, count) }, async () => {
              while (!failed && next < count) {
                const index = next++, bytes = Math.min(UPDATE_PART_BYTES, release.bytes - index * UPDATE_PART_BYTES)
                const rel = 'dist/update-parts/' + release.sha256 + '/' + String(index).padStart(4, '0') + '.b64'
                let part
                for (let attempt = 0; ; attempt++) {
                  try {
                    const encoded = await sourceBytes(fetchFn, source, rel, Math.ceil(bytes / 3) * 4 + 1, timeoutMs)
                    const text = encoded.toString('utf8').trim()
                    if (text.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw Error('更新分片编码无效')
                    part = Buffer.from(text, 'base64')
                    if (part.length !== bytes) throw Error('更新分片大小不符')
                    break
                  } catch (error) {
                    const transient = error.status === 451 || error.status === 429 || error.status >= 500 || error.message === '连接超时'
                    if (!transient || attempt >= 2) throw error
                    await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)))
                  }
                }
                parts[index] = part
              }
            }).map(work => work.catch(error => { failed = true; throw error })))
            const failure = results.find(r => r.status === 'rejected')
            if (failure) throw failure.reason
            raw = Buffer.concat(parts)
          } else raw = await sourceBytes(fetchFn, source, 'dist/' + encodeURIComponent(release.tgz), release.bytes, timeoutMs)
          verifyUpdateArchive(raw, release)
          await writeFile(temporary, raw, { flag: 'wx', mode: 0o600 })
          try { await unlink(target) } catch (error) { if (error.code !== 'ENOENT') throw error }
          await rename(temporary, target)
          return { ...result, downloadSource: source.id, downloadSourceName: source.name }
        } catch (error) {
          errors.push(source.name + '：' + String(error.message || error))
          try { await unlink(temporary) } catch { /* keep no unverified temporary package */ }
        }
      }
      throw Error('安装包下载失败：' + errors.join('；'))
    } finally { try { await unlink(temporary) } catch { /* no partial archive is installable */ } }
  }
  return {
    prepare({ expectedVersion } = {}) {
      if (inflight) return expectedVersion === inflightVersion ? inflight : Promise.reject(Error('另一个更新下载正在进行'))
      inflightVersion = expectedVersion
      inflight = download(expectedVersion).finally(() => { inflight = null; inflightVersion = null })
      return inflight
    },
  }
}

// Digest of the distributed extension ZIP; packaging verifies it before release.
export const EXTENSION_ARCHIVE_SHA256 = '857c52101ce11f0f5252f2c10c01dbf886269541ac525f5a4596c1fd4f427634'
export async function downloadBrowserExtension({ fetch: fetchFn = globalThis.fetch, timeoutMs = 12000 } = {}) {
  const errors = []
  for (const source of UPDATE_SOURCES) {
    try {
      const raw = await sourceBytes(fetchFn, source, 'dist/knowledge-base-browser-extension.zip', 4 * 1024 * 1024, timeoutMs)
      if (createHash('sha256').update(raw).digest('hex') !== EXTENSION_ARCHIVE_SHA256) throw Error('扩展文件校验失败')
      return { ok: true, filename: 'knowledge-base-browser-extension.zip', base64: raw.toString('base64') }
    } catch (error) { errors.push(source.name + '：' + String(error.message || error)) }
  }
  return { ok: false, error: '所有扩展下载源均不可用，请稍后重试。' + errors.join('；') }
}
