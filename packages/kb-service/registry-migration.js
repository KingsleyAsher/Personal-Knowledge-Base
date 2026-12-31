import { createHash } from 'node:crypto'
import { lstat, readFile, realpath, unlink } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { npmRelease, UPDATE_INTERVAL_MS, UPDATE_PACKAGE_NAMES } from '../../src/host/updates.js'
import { parseKnowledgeVersion } from '../../src/host/versioning.js'

const [name] = UPDATE_PACKAGE_NAMES
const read = file => readFile(file, 'utf8')
const fingerprint = text => createHash('sha256').update(text).digest('hex')
const archive = spec => typeof spec === 'string' && /^file:.+\.(tgz|tar\.gz)$/i.test(spec)

async function optional(file) {
  try { return await read(file) } catch (error) { if (error.code !== 'ENOENT') throw error }
}

// Keep these dependencies optional. A DSH without the same writer lock or
// parser must still be able to load the plugin and use the local archive.
function hostTools(anchor) {
  const boot = createRequire(createRequire(anchor).resolve('@deepseek-ai/dsh-app-boot/package.json'))
  const { withFileLock, writeFileAtomic } = boot('@deepseek-ai/dsh-atomic-write')
  return { withFileLock, writeFileAtomic, yaml: boot('yaml') }
}

// pnpm v9 lock format, single DSH importer, dependency-free bundle. Edit just
// our fields so comments, integrity pins and formatting of other plugins survive.
function registryLock(yaml, text, spec, version, integrity) {
  const doc = yaml.parseDocument(text)
  if (doc.errors.length || doc.warnings.length) return
  const lock = doc.toJS({ maxAliasCount: 0 })
  const base = ['importers', '.', 'dependencies', name]
  const dep = lock?.importers?.['.']?.dependencies?.[name]
  if (lock?.lockfileVersion !== '9.0' || Object.keys(lock.importers ?? {}).length !== 1 ||
      dep?.specifier !== spec || !archive(dep.version)) return
  const oldKey = name + '@' + dep.version, newKey = name + '@' + version
  const entry = lock.packages?.[oldKey]
  if (entry?.version !== version || entry.resolution?.tarball !== dep.version ||
      !isDeepStrictEqual(lock.snapshots?.[oldKey], {}) || lock.packages[newKey] || lock.snapshots[newKey]) return
  if (entry.resolution.integrity !== integrity) return 'mismatch'

  const edits = []
  function replace(node, value) { edits.push([node.range[0], node.range[1], value]) }
  const keyNode = (mapping, key) => mapping.items.find(pair => pair.key.value === key).key
  for (const field of ['specifier', 'version']) {
    replace(doc.getIn([...base, field], true), version)
    dep[field] = version
  }
  const pkg = doc.getIn(['packages', oldKey])
  replace(pkg.get('resolution', true), '{integrity: ' + integrity + '}')
  const start = keyNode(pkg, 'version').range[0]
  const line = text.lastIndexOf('\n', start) + 1
  if (text.slice(line, start).trim()) return
  edits.push([line, pkg.get('version', true).range[2], ''])
  delete entry.version
  delete entry.resolution.tarball
  for (const section of ['packages', 'snapshots']) {
    replace(keyNode(doc.get(section), oldKey), "'" + newKey + "'")
    lock[section][newKey] = lock[section][oldKey]
    delete lock[section][oldKey]
  }
  for (const [from, to, value] of edits.sort((a,b) => b[0] - a[0])) {
    text = text.slice(0, from) + value + text.slice(to)
  }
  if (text.includes(oldKey) || !isDeepStrictEqual(yaml.parse(text, { maxAliasCount: 0 }), lock)) return
  return text
}

export async function migrateArchive({ profile, packageRoot, version, signal, fetch, tools }) {
  if (!profile?.dir || parseKnowledgeVersion(version)?.channel !== 'stable') return 'unsupported'
  const dir = profile.dir, manifest = path.join(dir, 'package.json'), lock = path.join(dir, 'pnpm-lock.yaml')
  const marker = path.join(dir, '.kb-npm-migration.json')
  const spec = JSON.parse(await read(manifest)).dependencies?.[name]
  if (!archive(spec)) return 'skipped'
  const installed = path.join(dir, 'node_modules', name)
  if ((await lstat(installed)).isSymbolicLink() || await realpath(installed) !== await realpath(packageRoot)) return 'unsupported'
  try { tools ??= hostTools(profile.installAnchor) } catch { return 'unsupported' }

  // Do not hold up DSH's install/reload while waiting for the registry.
  let release
  try { release = await npmRelease(version, signal, fetch) }
  catch (error) { return error.status === 404 ? 'unpublished' : 'offline' }
  const integrity = release?.dist?.integrity
  if (release?.name !== name || release.version !== version || !release.dsh?.bundle ||
      typeof integrity !== 'string' || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) return 'mismatch'

  return tools.withFileLock(manifest, async () => {
    const transaction = await optional(path.join(dir, '.kb-safe-updates', 'transaction.json'))
    if (transaction && ['prepared', 'publishing'].includes(JSON.parse(transaction).phase)) return 'busy'
    for (const file of [manifest, lock]) if (!(await lstat(file)).isFile()) return 'unsupported'
    const raw = await read(manifest), config = JSON.parse(raw)
    if (config.dependencies?.[name] !== spec || !config.dsh?.profile?.bundles?.includes(name)) return 'changed'
    if ((await lstat(installed)).isSymbolicLink() || await realpath(installed) !== await realpath(packageRoot)) return 'changed'
    const pkg = JSON.parse(await read(path.join(installed, 'package.json')))
    if (pkg.name !== name || pkg.version !== version || !isDeepStrictEqual(pkg.dsh?.bundle, release.dsh.bundle)) return 'changed'

    const before = await read(lock)
    const write = (file, content) => tools.writeFileAtomic(file, content, { mode: 0o600 })
    // A crash between the two renames leaves the original file: spec active.
    // Finish only the exact previously verified pair, never a foreign lockfile.
    const receipt = text => JSON.stringify({ version, integrity, manifest: fingerprint(raw), lock: fingerprint(text) })
    const resume = await optional(marker) === receipt(before)
    const after = resume ? before : registryLock(tools.yaml, before, spec, version, integrity)
    if (!after || after === 'mismatch') return after || 'unsupported'
    config.dependencies[name] = version
    signal?.throwIfAborted()
    if (!resume) {
      await write(marker, receipt(after))
      await write(lock, after)
    }
    try {
      await write(manifest, JSON.stringify(config, null, 2) + '\n')
    } catch (error) {
      if (!resume) await write(lock, before)
      throw error
    }
    await unlink(marker).catch(() => {})
    return 'migrated'
  }, { waitMs: 10000, signal })
}

// Never await the profile lock in apply(): DSH may still hold it while
// activating a freshly installed bundle. Schedule retries only for archives.
export function mountRegistryMigration(ctx, version, packageRoot = path.resolve(import.meta.dirname, '../..')) {
  const profile = ctx.get('profileContext')
  let state = 'unsupported', pending
  ctx.effect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    let timer
    const run = () => {
      pending = migrateArchive({ profile, version, packageRoot, signal }).catch(() => 'busy').then(result => {
        state = result
        if (signal.aborted) return
        if (state === 'migrated') {
          try { ctx.emit('plugin-manager/changed', { reason: 'bundle' }) } catch {}
        } else if (['busy', 'changed', 'unpublished', 'offline', 'mismatch'].includes(state)) {
          timer = setTimeout(run, ['busy', 'changed'].includes(state) ? 60000 : UPDATE_INTERVAL_MS)
          timer.unref?.()
        }
      })
    }
    run()
    return () => { controller.abort(); clearTimeout(timer) }
  }, 'kb: migrate verified TGZ to npm')
  return async () => { await pending; return state }
}
