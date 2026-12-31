import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../src/client/index.js', import.meta.url), 'utf8')
const code = source.slice(source.indexOf('    const RELEASE_VERSION ='), source.indexOf('    function apply(ctx)'))
const currentReleaseVersion = /const RELEASE_VERSION = '([^']+)'/.exec(code)?.[1]
const key = 'dsh-kb-release-state'
function storage(version) {
  const data = new Map(version ? [[key, JSON.stringify({ version })]] : [])
  return { getItem: k => data.get(k) ?? null, setItem: (k, value) => data.set(k, String(value)) }
}
const api = () => vm.runInNewContext(code + '\n({ loadReleaseNotices, acknowledgeReleaseNotice, rememberPreviousClientVersion, shouldShowReleaseNotice, compareReleaseVersions, RELEASE_NOTICES })')
const versions = notice => Array.from(notice?.releases ?? [], entry => entry.version)

test('stable patch stays quiet; the next minor upgrade starts at the installed patch', () => {
  const { loadReleaseNotices, acknowledgeReleaseNotice } = api(), store = storage('2.0.0')
  assert.equal(loadReleaseNotices(store, '2.0.1'), null)
  const entries = [{ version: '2.0.1', items: ['补丁'] }, { version: '2.1.0', items: ['迭代'] }]
  const notice = loadReleaseNotices(store, '2.1.0', entries)
  assert.equal(notice.fromVersion, '2.0.1')
  assert.deepEqual(versions(notice), ['2.1.0'])
  acknowledgeReleaseNotice(store, notice)
  assert.equal(loadReleaseNotices(store, '2.1.0', entries), null)
})

test('stable major and minor upgrades show one summary without interim previews', () => {
  const p = api(), store = storage('1.1.6')
  assert.deepEqual(versions(p.loadReleaseNotices(store, '2.0.0')), ['2.0.0'])
  assert.equal(p.shouldShowReleaseNotice('2.0.0', '2.0.9'), false)
  assert.equal(p.shouldShowReleaseNotice('2.0.9', '2.1.0'), true)
})

test('skipping beta releases gives one combined popup and preserves it until closed', () => {
  const p = api(), store = storage('2.0.2-beta6')
  const notice = p.loadReleaseNotices(store, '2.0-beta9')
  assert.equal(notice.fromVersion, '2.0.2-beta6')
  assert.deepEqual(versions(notice), ['2.0-beta7', '2.0-beta8', '2.0-beta9'])
  assert.deepEqual(versions(p.loadReleaseNotices(store, '2.0-beta9')), versions(notice))
  p.acknowledgeReleaseNotice(store, notice)
  assert.equal(p.loadReleaseNotices(store, '2.0-beta9'), null)
})

test('an unclosed beta popup does not widen the next upgrade range', () => {
  const p = api(), store = storage('2.0-beta7')
  assert.deepEqual(versions(p.loadReleaseNotices(store, '2.0-beta8')), ['2.0-beta8'])
  const notice = p.loadReleaseNotices(store, '2.0.0')
  assert.equal(notice.fromVersion, '2.0-beta8')
  assert.deepEqual(versions(notice), ['2.0-beta9', '2.0.0'])
})

test('fresh install, downgrade, bad storage, and legacy markers', () => {
  const p = api(), fresh = storage()
  assert.equal(p.loadReleaseNotices(fresh, '2.0.0'), null)
  assert.equal(JSON.parse(fresh.getItem(key)).version, '2.0.0')
  assert.equal(p.loadReleaseNotices(fresh, '1.1.6'), null)
  assert.equal(p.loadReleaseNotices({ getItem() { throw Error('disabled') } }), null)
  const legacy = storage(); legacy.setItem('dsh-kb-release-seen:1.1.3', '1')
  assert.equal(p.loadReleaseNotices(legacy, '2.0.0').fromVersion, '1.1.3')
})

test('hot load captures beta9 as the actual previous version before replacing the client', () => {
  const p = api(), store = storage('1.1.3')
  p.rememberPreviousClientVersion(store, '2.0.2-beta9')
  const note = p.loadReleaseNotices(store, '2.0.0')
  assert.equal(note.fromVersion, '2.0.2-beta9')
  assert.deepEqual(versions(note), ['2.0.0'])
})

test('current release is documented and preview ordering is numeric', () => {
  const p = api()
  assert.ok(p.RELEASE_NOTICES.some(entry => entry.version === currentReleaseVersion))
  assert.equal(p.compareReleaseVersions('2.0-beta10', '2.0-beta9'), 1)
  assert.equal(p.compareReleaseVersions('2.0-beta9', '2.0.0'), -1)
  assert.equal(p.compareReleaseVersions('2.0-beta9', '2.0.2-beta9'), 1)
  assert.equal(p.compareReleaseVersions('2.0.2-beta9', '2.0-beta9'), -1)
})

test('canonical beta9 migration from legacy beta9 produces an update summary', () => {
  const p = api(), store = storage('2.0.2-beta9')
  const notice = p.loadReleaseNotices(store, '2.0-beta9')
  assert.equal(notice.fromVersion, '2.0.2-beta9')
  assert.equal(notice.version, '2.0-beta9')
  assert.deepEqual(versions(notice), ['2.0-beta9'])
})

// Minimal hooks harness for the actual popup close path.
function mount(store) {
  let slots = [], cursor = 0, effects = [], dirty = false, output
  const listeners = new Map()
  const react = {
    useState(initial) { const i = cursor++; slots[i] ??= { value: initial }; return [slots[i].value, value => { slots[i].value = typeof value === 'function' ? value(slots[i].value) : value; dirty = true }] },
    useMemo(fn) { return (slots[cursor++] ??= { value: fn() }).value },
    useRef(value) { return react.useMemo(() => ({ current: value })) },
    useEffect(fn, deps) { const i = cursor++, old = slots[i]; if (!old || deps.some((v, n) => v !== old.deps[n])) effects.push(() => { old?.cleanup?.(); slots[i] = { deps, cleanup: fn() } }) },
  }
  const context = {
    react, reactDom: { createPortal: element => element }, e: (tag, props, ...children) => ({ tag, props: props || {}, children }),
    document: { createElement: () => ({ setAttribute() {}, remove() {} }), body: { appendChild() {} } },
    window: { localStorage: store, addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: name => listeners.delete(name) },
  }
  const Component = vm.runInNewContext('let releaseNoticeClaimed = false;\n' + code + '\nReleaseNotice', context)
  function flush() { for (let n = 0; n < 10; n++) { dirty = false; cursor = 0; effects = []; output = Component(); effects.forEach(fn => fn()); if (!dirty) return } throw Error('render did not settle') }
  flush()
  return { get output() { return output }, flush, listeners }
}
function find(element, predicate) { if (!element || typeof element !== 'object') return; if (predicate(element)) return element; for (const child of (element.children || []).flat()) { const match = find(child, predicate); if (match) return match } }
for (const action of ['Escape', 'close', 'backdrop', 'link']) test(`aggregated popup persists ${action} dismissal`, () => {
  const store = storage('2.0-beta7'), p = api()
  p.loadReleaseNotices(store, currentReleaseVersion)
  const view = mount(store)
  assert.ok(find(view.output, node => node.props.role === 'dialog'))
  assert.equal(find(view.output, node => node.tag === 'h3'), undefined)
  assert.equal(find(view.output, node => node.props.className === 'kb-release-version'), undefined)
  const expectedItems = Array.from(new Set(p.loadReleaseNotices(store, currentReleaseVersion).releases.flatMap(release => Array.from(release.items))))
  const actualItems = find(view.output, node => node.tag === 'ul').children.flat().map(node => node.children[0])
  assert.deepEqual(actualItems, expectedItems)
  if (action === 'Escape') view.listeners.get('keydown')({ key: 'Escape' })
  if (action === 'close') find(view.output, node => node.tag === 'button').props.onClick()
  if (action === 'link') find(view.output, node => node.tag === 'a').props.onClick()
  if (action === 'backdrop') { const target = {}; view.output.props.onMouseDown({ target, currentTarget: target }) }
  view.flush()
  assert.equal(view.output, null)
  assert.equal(JSON.parse(store.getItem(key)).explainedVersion, currentReleaseVersion)
  assert.equal(mount(store).output, null)
})


test('stale dismissed and pending versions cannot leak ancient changes into 3.1', () => {
  const p = api(), store = storage()
  store.setItem(key, JSON.stringify({version:'3.0.2',explainedVersion:'1.1.3',pendingFrom:'1.1.3'}))
  const notice = p.loadReleaseNotices(store, '3.1.0')
  assert.equal(notice.fromVersion, '3.0.2')
  assert.deepEqual(versions(notice), ['3.1.0'])
  assert.equal(p.loadReleaseNotices(store, '3.1.0').fromVersion, '3.0.2')
  p.acknowledgeReleaseNotice(store, notice)
  assert.equal(p.loadReleaseNotices(store, '3.1.0'), null)
})
test('legacy pending records on an already installed version are retired without replay', () => {
  const p = api(), store = storage()
  store.setItem(key, JSON.stringify({version:'3.1.0',explainedVersion:'1.1.3',pendingFrom:'1.1.3'}))
  assert.equal(p.loadReleaseNotices(store, '3.1.0'), null)
})


test('3.4.1 is quiet for patch upgrades and included in skipped release summaries', () => {
  const p=api()
  assert.equal(p.loadReleaseNotices(storage('3.4.0'),'3.4.1'),null)
  const notice=p.loadReleaseNotices(storage('3.3.0'),'3.4.1')
  assert.ok(notice.releases.some(r=>r.version==='3.4.1'&&r.items.join(' ').includes('重排序')))
})

test('3.4.2 is quiet for patch upgrades and included in skipped release summaries', () => {
  const p=api()
  assert.equal(p.loadReleaseNotices(storage('3.4.1'),'3.4.2'),null)
  const notice=p.loadReleaseNotices(storage('3.3.0'),'3.4.2')
  assert.ok(notice.releases.some(r=>r.version==='3.4.2'&&r.items.join(' ').includes('0.4.0-rc.1')))
})

test('3.3.0 upgrades display the 3.4.0 privacy and profile changes until dismissed', () => {
  const store = storage('3.3.0')
  const p = api(), notice = p.loadReleaseNotices(storage('3.3.0'), '3.4.0')
  assert.equal(notice.fromVersion, '3.3.0')
  assert.deepEqual(versions(notice), ['3.4.0'])
  const text = notice.releases[0].items.join(' ')
  for (const item of ['展示隐私内容','普通对话','按需检索','不会预加载个人画像','无需切换']) assert.ok(text.includes(item))
  assert.equal(p.loadReleaseNotices(storage(), '3.4.0'), null)
  assert.equal(currentReleaseVersion, JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version)
  const view = mount(store)
  assert.ok(find(view.output, node => node.props.role === 'dialog'))
  assert.equal(find(view.output, node => node.props.id === 'kb-release-intro').children[0], '以下为从 3.3.0 升级到 ' + currentReleaseVersion + ' 的更新内容。')
  assert.ok(find(view.output, node => node.tag === 'li' && node.children[0].includes('展示隐私内容')))
  find(view.output, node => node.tag === 'button').props.onClick()
  view.flush()
  assert.equal(mount(store).output, null)
})

test('3.2.3 upgrades show the 3.3.0 index changes until dismissed, not on a fresh install', () => {
  const p = api(), store = storage('3.2.3')
  const notice = p.loadReleaseNotices(store, '3.3.0')
  assert.equal(notice.fromVersion, '3.2.3')
  assert.deepEqual(versions(notice), ['3.3.0'])
  const text = notice.releases[0].items.join(' ')
  for (const item of ['自动检查索引', '学科:数学', '保存向量 API Key', '分块预览']) assert.ok(text.includes(item))
  assert.equal(p.loadReleaseNotices(store, '3.3.0').fromVersion, '3.2.3')
  p.acknowledgeReleaseNotice(store, notice)
  assert.equal(p.loadReleaseNotices(store, '3.3.0'), null)
  assert.equal(p.loadReleaseNotices(storage(), '3.3.0'), null)
})

test('forced 3.2.1 notice appears for patch upgrades and fresh installations then stays dismissed', () => {
  const p = api()
  const upgraded = p.loadReleaseNotices(storage('3.2.0'), '3.2.1')
  assert.deepEqual(versions(upgraded), ['3.2.1'])
  assert.equal(upgraded.fromVersion, '3.2.0')
  p.acknowledgeReleaseNotice(storage('3.2.0'), upgraded)
  const store = storage('3.2.0')
  const first = p.loadReleaseNotices(store, '3.2.1')
  assert.ok(first)
  p.acknowledgeReleaseNotice(store, first)
  assert.equal(p.loadReleaseNotices(store, '3.2.1'), null)
  const fresh = storage(), freshNotice = p.loadReleaseNotices(fresh, '3.2.1')
  assert.deepEqual(versions(freshNotice), ['3.2.1'])
  p.acknowledgeReleaseNotice(fresh, freshNotice)
  assert.equal(p.loadReleaseNotices(fresh, '3.2.1'), null)
})

test('3.1.1 patch stays quiet while a skipped 3.0.2 installation sees only 3.1 entries', () => {
  const p = api()
  assert.equal(p.loadReleaseNotices(storage('3.1.0'), '3.1.1'), null)
  const notice = p.loadReleaseNotices(storage('3.0.2'), '3.1.1')
  assert.equal(notice.fromVersion, '3.0.2')
  assert.deepEqual(versions(notice), ['3.1.0', '3.1.1'])
})
