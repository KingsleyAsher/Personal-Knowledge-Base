import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { createHostUpdates, pluginInstallSource } from '../packages/kb-service/host-updates.js'
import { resolveStateDir } from '../src/host/index.js'

const name = '@kingsleyasher/dsh-knowledge-base'
async function profile(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'kb-dsh-update-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'package.json')
  return { dir, file, set: spec => writeFile(file, JSON.stringify({ dependencies: { [name]: spec } })) }
}

test('use the profile selected by DSH even when the package lives elsewhere', () => {
  const root = path.resolve('linked-package'), profileDir = path.resolve('profiles', 'active')
  assert.equal(resolveStateDir({}, root, profileDir).stateDir, path.join(profileDir, 'kb-state'))
  assert.equal(resolveStateDir({stateDir:'custom'}, root, profileDir).stateDir, path.join(profileDir, 'custom'))
  const absolute = path.resolve('original')
  assert.equal(resolveStateDir({stateDir:absolute}, root, profileDir).stateDir, absolute)
})

test('DSH owns registry and Git updates. Only an existing local archive may use the transactional installer', async t => {
  const {dir, file, set} = await profile(t)
  const ctx = { get: key => key === 'profileContext' ? {dir} : key === 'pluginManager' ? {installBundle(){}} : undefined, effect(){} }
  const latest = await readFile(new URL('../release-manifest-v2.json', import.meta.url))
  const updates = createHostUpdates({ctx, build:{version:'3.3.0'}, fetch: async () => new Response(latest)})
  assert.equal(await pluginInstallSource(dir), 'unknown')
  await writeFile(file, '{')
  assert.equal(await pluginInstallSource(dir), 'unknown')
  for (const [spec, source] of [
    ['file:../kb.tgz','archive'], ['file:./local','directory'], ['link:/plugins/kb','directory'],
    ['3.4.2','registry'], ['^3.4.2','registry'], ['latest','registry'], ['git+https://example.org/kb.git#abc','git'],
    ['npm:other@1','unknown'], ['https://example.org/kb.tgz','unknown'], [undefined,'unknown'],
  ]) {
    await set(spec)
    const before = await readFile(file,'utf8')
    const result = await updates.check()
    assert.equal(result.installSource,source)
    assert.equal(result.installSupported,source === 'archive')
    assert.equal(result.updateAvailable,true)
    if (source !== 'archive') {
      const request = {expectedVersion:result.latestVersion, transactionId:'previous'}
      assert.equal((await updates.prepare(request)).code,'CAPABILITY_UNSUPPORTED')
      assert.equal((await updates.install(request)).code,'CAPABILITY_UNSUPPORTED')
    }
    assert.equal(await readFile(file,'utf8'),before)
  }
})
