import test from 'node:test'
import assert from 'node:assert/strict'
import { createUpdatePreparation } from '../packages/kb-service/host-updates.js'

function deferred() {
  let resolve, reject
  const promise = new Promise((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0))

test('async prepare returns immediately and exposes the prepared package through polling', async () => {
  const gate = deferred(), calls = []
  const preparation = createUpdatePreparation(async version => { calls.push(version); return { ok: true, spec: '/cache/package.tgz', buildId: 'a'.repeat(16), latestVersion: version, safeInstall: true, transactionId: 'transaction-fixture', ...await gate.promise } })
  assert.deepEqual(await preparation.prepare('3.2.2', { async: true }), { ok: true, pending: true, expectedVersion: '3.2.2' })
  assert.deepEqual(preparation.prepareStatus('3.2.2'), { ok: true, pending: true, expectedVersion: '3.2.2' })
  assert.deepEqual(await preparation.prepare('3.2.2', { async: true }), { ok: true, pending: true, expectedVersion: '3.2.2' })
  assert.deepEqual(calls, ['3.2.2'])
  gate.resolve({ completed: true }); await tick()
  const ready = preparation.prepareStatus('3.2.2')
  assert.equal(ready.ok, true); assert.equal(ready.pending, false); assert.equal(ready.transactionId, 'transaction-fixture'); assert.equal(ready.completed, true)
  assert.deepEqual(await preparation.prepare('3.2.2', { async: true }), ready)
  assert.equal(calls.length, 1)
})

test('a running preparation for another version is rejected; legacy synchronous callers still await completion', async () => {
  const gate = deferred(), preparation = createUpdatePreparation(async version => ({ ok: true, pending: false, spec: '/cache/' + version + '.tgz', transactionId: 't', ...await gate.promise }))
  const synchronous = preparation.prepare('3.2.2')
  assert.deepEqual(await preparation.prepare('3.2.3', { async: true }), { ok: false, code: 'STATE_BUSY', error: '另一个更新下载正在进行，请稍后重试' })
  gate.resolve({ latestVersion: '3.2.2' })
  const result = await synchronous
  assert.equal(result.ok, true); assert.equal(result.pending, false); assert.equal(result.spec, '/cache/3.2.2.tgz'); assert.equal(result.latestVersion, '3.2.2')
})

test('failed preparation is reported by polling and restarted only on a new prepare request', async () => {
  let attempts = 0
  const preparation = createUpdatePreparation(async version => { attempts++; if (attempts === 1) throw Error('安装包下载失败：Gitee 分片：HTTP 403'); return { ok: true, spec: '/cache/pkg.tgz', transactionId: 't' } })
  await preparation.prepare('3.2.2', { async: true }); await tick()
  const failed = preparation.prepareStatus('3.2.2')
  assert.equal(failed.ok, false); assert.equal(failed.pending, false); assert.match(failed.error, /HTTP 403/)
  assert.equal(preparation.prepareStatus('3.2.3').code, 'UPDATE_PREPARE_CHANGED')
  assert.deepEqual(await preparation.prepare('3.2.2', { async: true }), { ok: true, pending: true, expectedVersion: '3.2.2' })
  await tick()
  assert.equal(attempts, 2); assert.equal(preparation.prepareStatus('3.2.2').ok, true)
})

test('status without an active preparation is explicit and idle', () => {
  assert.equal(createUpdatePreparation(async () => ({})).prepareStatus('3.2.2').code, 'UPDATE_PREPARE_IDLE')
})
