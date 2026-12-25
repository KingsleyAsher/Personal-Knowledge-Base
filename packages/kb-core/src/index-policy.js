import path from 'node:path'
import { readFileSync, statSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { atomicJson, locked, relativePath, fail } from './workbench-state.js'

export const EXCLUDED_PARTITION = '排除索引分区'
export const policyFile = root => path.join(root, '.kbmeta', 'index-policy.json')
export const emptyPolicy = () => ({ format: 1, revision: 0, groups: {} })
const normalized = p => String(p || '').replaceAll('\\', '/').normalize('NFC').toLowerCase()
const archived = file => /(^|\/)(原件归档|_archive)(\/|$)/i.test(String(file).replaceAll('\\', '/'))
export const pathWithin = (p, prefix) => normalized(p) === normalized(prefix) || normalized(p).startsWith(normalized(prefix) + '/')

// Parsed policies are keyed by file identity. Any write, rename or replace changes
// at least one field, so a hit is the same bytes the caller would have read. Reads
// still return a fresh copy: several callers edit the policy before saving it.
const policyCache = new Map()
const statKey = st => [String(st.dev), String(st.ino), String(st.size), String(st.mtimeNs), String(st.ctimeNs)].join(':')
export function indexPolicySignature(root) {
  if (!root) return 'none'
  try { return statKey(statSync(policyFile(root), { bigint: true })) }
  catch (e) { if (e.code === 'ENOENT') return 'none'; throw fail('INDEX_POLICY_CORRUPT', '索引排除策略无法读取，已停止索引操作') }
}
function validate(p) {
  if (p?.format !== 1 || !Number.isSafeInteger(p.revision) || !p.groups || typeof p.groups !== 'object' || Array.isArray(p.groups)) throw fail('INDEX_POLICY_CORRUPT', '索引排除策略格式损坏')
  for (const g of Object.values(p.groups)) {
    if (!g || !Array.isArray(g.files) || !['included', 'excluded', 'excluding', 'including', 'failed'].includes(g.state)) throw fail('INDEX_POLICY_CORRUPT', '资料排除记录损坏')
    for (const f of g.files) { relativePath(f.normal); relativePath(f.current); if (f.target) relativePath(f.target) }
  }
  return p
}
// Fail closed on damaged policy. Cache entries are always revalidated by identity.
export function readIndexPolicy(root) {
  if (!root) return emptyPolicy()
  const file = policyFile(root)
  let key
  try { key = statKey(statSync(file, { bigint: true })) }
  catch (e) { if (e.code === 'ENOENT') { policyCache.delete(file); return emptyPolicy() } throw fail('INDEX_POLICY_CORRUPT', '索引排除策略无法读取，已停止索引操作') }
  const hit = policyCache.get(file)
  if (hit && hit.key === key) return structuredClone(hit.value)
  let p
  try { p = validate(JSON.parse(readFileSync(file, 'utf8'))) }
  catch (e) { if (e.code === 'ENOENT') return emptyPolicy(); if (e.code === 'INDEX_POLICY_CORRUPT') throw e; throw fail('INDEX_POLICY_CORRUPT', '索引排除策略无法读取，已停止索引操作') }
  if (policyCache.size >= 32) policyCache.delete(policyCache.keys().next().value)
  policyCache.set(file, { key, value: p })
  return structuredClone(p)
}
// One pass over the policy turns every directory entry check into prefix lookups.
export function createPolicyMatcher(policy) {
  const source = policy?.groups ?? {}
  const exact = new Map(), all = new Set(), pend = new Set(), pendingPrefix = normalized('90-收件箱')
  for (const g of Object.values(source)) {
    const paths = []
    for (const f of g.files ?? []) for (const candidate of [f.normal, f.current, f.target, ...(f.aliases || [])]) if (candidate) paths.push(normalized(candidate))
    for (const n of paths) { if (!exact.has(n)) exact.set(n, g); if (g.state !== 'included' || g.pending) pend.add(n); if (g.state !== 'included') all.add(n) }
  }
  const inside = (n, prefix) => n === prefix || n.startsWith(prefix + '/')
  const excludedPartition = normalized(EXCLUDED_PARTITION)
  const excluded = (file, pending = true) => {
    const n = normalized(file)
    if (inside(n, excludedPartition)) return true
    const group = exact.get(n)
    if (pending && inside(n, pendingPrefix) && !archived(file) && group?.pending !== false) return true
    const restricted = pending ? pend : all
    for (let end = n.length; end > 0; end = n.lastIndexOf('/', end - 1)) {
      if (restricted.has(n.slice(0, end))) return true
    }
    return false
  }
  return { excluded, groupFor: file => exact.get(normalized(file)) }
}
export function groupFor(policy, file) {
  return Object.values(policy.groups).find(g => g.files.some(f => [f.normal, f.current, f.target, ...(f.aliases || [])].filter(Boolean).some(p => normalized(p) === normalized(file))))
}
export function policyExcluded(policy, file, pending = true) {
  if (pathWithin(file, EXCLUDED_PARTITION)) return true
  const group = groupFor(policy, file)
  if (pending && pathWithin(file, '90-收件箱') && !archived(file) && group?.pending !== false) return true
  return Object.values(policy.groups).some(g => (g.state !== 'included' || pending && g.pending) && g.files.some(f => [f.normal, f.current, f.target, ...(f.aliases || [])].filter(Boolean).some(p => pathWithin(file, p))))
}
export function policyExcludes(root) {
  const p = readIndexPolicy(root)
  return [EXCLUDED_PARTITION, ...Object.values(p.groups).filter(g => g.state !== 'included' || g.pending).flatMap(g => g.files.flatMap(f => [f.normal, f.current, f.target, ...(f.aliases || [])].filter(Boolean)))]
}
export function referenceExcluded(policy, file, target) {
  let name
  try { name = decodeURIComponent(String(target).split('#')[0].split('|')[0]) } catch { return true }
  if (/^[a-z][a-z0-9+.-]*:/i.test(name)) return false
  const relative = path.posix.normalize(path.posix.join(path.posix.dirname(file), name))
  if ([name, relative, name + '.md', relative + '.md'].some(p => policyExcluded(policy, p))) return true
  if (!name.includes('/')) {
    const stem = normalized(name).replace(/\.md$/, '')
    return Object.values(policy.groups).filter(g => g.state !== 'included').some(g => g.files.some(f => [f.normal, f.current].some(p => normalized(path.posix.basename(p)).replace(/\.md$/, '') === stem)))
  }
  return false
}
export function resolveAssetPath(root, file, policy, matcher) {
  const g = matcher ? matcher.groupFor(file) : groupFor(policy || readIndexPolicy(root), file)
  return g?.files.find(f => [f.normal, f.current, f.target, ...(f.aliases || [])].filter(Boolean).some(p => normalized(p) === normalized(file)))?.current || file
}
export function excludedSource(root, file) {
  const p = readIndexPolicy(root), g = groupFor(p, file)
  return pathWithin(file, EXCLUDED_PARTITION) || Boolean(g && g.state !== 'included')
}
export async function savePolicy(root, policy) {
  policy.revision++
  await atomicJson(policyFile(root), policy)
  policyCache.delete(policyFile(root))
}
export async function registerDerived(root, source, current, normal) {
  if (!source) return
  await locked(policyFile(root), async () => {
    const p = readIndexPolicy(root)
    let g = groupFor(p, source)
    if (!g && (pathWithin(source, EXCLUDED_PARTITION) || pathWithin(source, '90-收件箱'))) {
      const id = randomUUID()
      const excluded = pathWithin(source, EXCLUDED_PARTITION)
      g = p.groups[id] = { id, state: excluded ? 'excluded' : 'included', excluded, pending: true, files: [{ current: source, normal: excluded ? source.slice(EXCLUDED_PARTITION.length + 1) : source }], savedLinks: [] }
    }
    if (!g) return
    if (!g.files.some(f => normalized(f.current) === normalized(current))) g.files.push({ current, normal, ...(['excluding', 'including', 'failed'].includes(g.state) ? { target: g.excluded ? EXCLUDED_PARTITION + '/' + normal : normal } : {}) })
    await savePolicy(root, p)
  })
}
