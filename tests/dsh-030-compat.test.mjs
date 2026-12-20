import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { createDshHostPort } from '../packages/kb-service/dsh-host.js'
import { createCore } from '../packages/kb-core/index.js'

test('DSH 0.3 model catalog and native file actions fall back to modelController and desktopFiles', async () => {
  const catalog = { groups: [{ id: 'provider', name: 'Provider', models: [{ id: 'model', reasoning: { efforts: [{ id: 'high' }] } }] }], failures: [] }
  const opened = []
  const services = {
    sessionController: { create() {}, prompt() {}, follow() {} },
    modelController: { catalog: async () => catalog },
    desktopFiles: { open: async request => { opened.push(request); return { opened: true } } },
  }
  const injected = []
  const ctx = {
    get: name => services[name],
    inject(deps, callback) { injected.push(deps); callback({ get: name => services[name], effect: () => {} }); return Promise.resolve() },
  }
  const port = createDshHostPort({ ctx, workspace: { workspaceId: 'workspace-1' }, libraryRoot: 'synthetic-root', send: async () => {} })
  assert.deepEqual(injected, [['modelController', 'llm', 'agentDefaultModel'], ['desktopFiles', 'fs']])
  assert.equal(port.ready(), true)
  assert.deepEqual(await port.models(), catalog)
  assert.deepEqual(await port.handle('file.open', { path: 'synthetic.md', action: 'reveal' }), { opened: true })
  assert.deepEqual(opened, [{ path: 'synthetic.md', action: 'reveal' }])
})

test('knowledge preset no longer references the removed list-agents subpath or backgroundMode', async () => {
  const preset = await readFile(new URL('../presets/01-knowledge-agent.patch.yml', import.meta.url), 'utf8')
  assert.ok(!preset.includes('@deepseek-ai/dsh-tool-subagent-control/list-agents'))
  assert.ok(!/\bbackgroundMode:/.test(preset))
  assert.ok(preset.includes("name: '@deepseek-ai/dsh-tool-subagent-control'"))
  assert.ok(preset.includes('modelSelection: true'))
})

test('public capture and extension routes bypass the DSH 0.3 default required-route gate', async () => {
  const host = await readFile(new URL('../src/host/index.js', import.meta.url), 'utf8')
  assert.ok(host.includes("path: '/kb-core/collect', auth: 'anonymous'"))
  assert.ok(host.includes("path: '/kb-core/clip', auth: 'anonymous'"))
  assert.ok(host.includes("path: '/kb-core/' + asset, auth: 'anonymous'"))
  assert.ok(host.includes("'webserver/request'"))
  const assets = await readFile(new URL('../packages/kb-service/host-assets.js', import.meta.url), 'utf8')
  assert.ok(assets.includes("auth:'anonymous'"))
  assert.ok(assets.includes("'webserver/request'"))
})

test('plugin manifest declares its DSH compatibility range', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.version, '3.1.8')
  assert.equal(pkg.engines?.dsh, '>=0.1.1-0 <0.4.0-0')
})

test('repeated fresh config reads only log when revision or kbPath changes', async () => {
  const parent = path.resolve('.test-runs')
  await mkdir(parent, { recursive: true })
  const stateDir = await mkdtemp(path.join(parent, 'config-log-'))
  const core = createCore({ stateDir })
  try {
    await core.getConfigFresh()
    const logFile = path.join(stateDir, 'kb.log')
    const count = async () => ((await readFile(logFile, 'utf8')).match(/配置从磁盘载入/g) || []).length
    assert.equal(await count(), 0)
    await core.getConfigFresh()
    assert.equal(await count(), 1)
    await core.getConfigFresh()
    await core.getConfigFresh()
    assert.equal(await count(), 1)
    await core.setConfig({ autoIndex: false })
    await core.getConfigFresh()
    assert.equal(await count(), 2)
    await core.getConfigFresh()
    assert.equal(await count(), 2)
  } finally {
    core.dispose?.()
    await rm(stateDir, { recursive: true, force: true })
  }
})
