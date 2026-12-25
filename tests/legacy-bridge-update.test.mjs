import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { test } from 'node:test'

import { createUpdateChecker, verifyUpdateArchive, UPDATE_INTERVAL_MS } from '../src/host/updates.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const legacyManifest = JSON.parse(readFileSync(path.join(root, 'legacy-release-manifest-v2.json'), 'utf8'))
const legacyPreview = JSON.parse(readFileSync(path.join(root, 'legacy-preview-manifest.json'), 'utf8'))
const release = JSON.parse(readFileSync(path.join(root, 'release-manifest-v2.json'), 'utf8'))
const newPreview = { package: '@kingsleyasher/dsh-knowledge-base', channel: 'preview', active: false }
const legacyRaw = readFileSync(path.join(root, 'dist', legacyManifest.tgz))
const releaseRaw = readFileSync(path.join(root, 'dist', release.tgz))

function unpack(raw, destination) {
  const tar = gunzipSync(raw)
  for (let offset = 0; offset + 512 <= tar.length;) {
    const header = tar.subarray(offset, offset + 512)
    if (header.every(byte => byte === 0)) break
    const text = (start, end) => header.subarray(start, end).toString('utf8').split('\0')[0]
    const size = parseInt(text(124, 136).trim(), 8)
    const type = text(156, 157)
    const name = [text(345, 500), text(0, 100)].filter(Boolean).join('/')
    if (type === '0' && name.startsWith('package/')) {
      const target = path.join(destination, ...name.slice('package/'.length).split('/'))
      mkdirSync(path.dirname(target), { recursive: true })
      writeFileSync(target, tar.subarray(offset + 512, offset + 512 + size))
    }
    offset += 512 + Math.ceil(size / 512) * 512
  }
}

function oldUpdater(destination) {
  for (const rel of ['src/host/updates.js', 'src/host/versioning.js', 'packages/kb-contracts/version-policy.js']) {
    const target = path.join(destination, ...rel.split('/'))
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, execFileSync('git', ['show', 'v3.1.8:' + rel], { cwd: root }))
  }
  return pathToFileURL(path.join(destination, 'src/host/updates.js')).href
}

function splitFetch(url) {
  const legacy = url.includes('gitee.com')
  const preview = url.includes('preview-manifest.json')
  if (!preview && url.includes('bridge-target-manifest.json')) return Response.json(release)
  return Response.json(preview ? (legacy ? legacyPreview : newPreview) : (legacy ? legacyManifest : release))
}

function domesticFetch(url) {
  const value = String(url)
  if (value.includes('/dist/update-parts/')) {
    const marker = '/raw/main/'
    const relative = value.includes(marker) ? value.split(marker)[1] : value.split('/raw/')[1].split('?')[0]
    assert.ok(relative.startsWith('dist/update-parts/'))
    return new Response(readFileSync(path.join(root, relative)))
  }
  if (value.endsWith('.tgz')) return new Response('', { status: 403 })
  return splitFetch(value)
}

test('legacy 3.1.8 updater accepts the old-name bridge while the bridge and current release follow split feeds', async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'kb-legacy-bridge-'))
  try {
    const old = await import(oldUpdater(path.join(temp, 'old')))
    assert.equal(old.UPDATE_INTERVAL_MS, 6 * 60 * 60 * 1000)
    const oldResult = await old.createUpdateChecker({ currentVersion: '3.1.8', fetch: splitFetch }).check()
    assert.equal(oldResult.ok, true)
    assert.equal(oldResult.latestVersion, '3.1.10')
    assert.equal(oldResult.updateAvailable, true)
    assert.equal(oldResult.autoInstallEligible, true)
    assert.equal(oldResult.sourceId, 'gitee')
    assert.equal(old.verifyUpdateArchive(legacyRaw, oldResult).name, '@local/dsh-knowledge-base')

    const parts = readFileSync(path.join(root, 'dist', 'update-parts', legacyManifest.sha256, '0000.b64'), 'utf8').trim()
    assert.ok(Buffer.from(parts, 'base64').length <= 384 * 1024)
    const oldChecker = old.createUpdateChecker({ currentVersion: '3.1.8', fetch: domesticFetch })
    const downloader = old.createUpdateDownloader({ checker: oldChecker, cacheDir: path.join(temp, 'cache'), fetch: domesticFetch })
    const downloaded = await downloader.prepare({ expectedVersion: '3.1.10' })
    assert.equal(downloaded.downloadSource, 'gitee-parts')
    assert.equal(downloaded.sha256, legacyManifest.sha256)
    assert.equal(old.verifyUpdateArchive(readFileSync(downloaded.spec), oldResult).version, '3.1.10')

    unpack(legacyRaw, path.join(temp, 'bridge'))
    const bridge = await import(pathToFileURL(path.join(temp, 'bridge/src/host/updates.js')).href)
    assert.equal(bridge.UPDATE_INTERVAL_MS, 2 * 60 * 60 * 1000)
    assert.deepEqual([...bridge.UPDATE_PACKAGE_NAMES], ['@local/dsh-knowledge-base', '@kingsleyasher/dsh-knowledge-base'])
    const bridgeResult = await bridge.createUpdateChecker({ currentVersion: '3.1.10', fetch: domesticFetch }).check()
    assert.equal(bridgeResult.ok, true)
    assert.equal(bridgeResult.latestVersion, release.version)
    assert.equal(bridgeResult.updateAvailable, true)
    assert.equal(bridgeResult.autoInstallEligible, true)
    assert.equal(bridgeResult.sourceId, 'gitee')
    assert.equal(JSON.parse(readFileSync(path.join(root, 'bridge-target-manifest.json'), 'utf8')).sha256, release.sha256)
    const bridgeDownloader = bridge.createUpdateDownloader({ checker: bridge.createUpdateChecker({ currentVersion: '3.1.10', fetch: domesticFetch }), cacheDir: path.join(temp, 'bridge-cache'), fetch: domesticFetch })
    const bridgeDownload = await bridgeDownloader.prepare({ expectedVersion: release.version })
    assert.equal(bridgeDownload.downloadSource, 'gitee-parts')
    assert.equal(bridgeDownload.sha256, release.sha256)
    assert.equal(bridge.verifyUpdateArchive(readFileSync(bridgeDownload.spec), bridgeResult).name, '@kingsleyasher/dsh-knowledge-base')

    assert.equal(UPDATE_INTERVAL_MS, 2 * 60 * 60 * 1000)
    const current = await createUpdateChecker({ currentVersion: release.version, fetch: splitFetch }).check()
    assert.equal(current.ok, true)
    assert.equal(current.latestVersion, release.version)
    assert.equal(current.updateAvailable, false)
    assert.equal(current.sourceStatus.find(source => source.id === 'gitee').ok, false)
    assert.equal(verifyUpdateArchive(releaseRaw, { ...release, latestVersion: release.version }).name, '@kingsleyasher/dsh-knowledge-base')
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
})
