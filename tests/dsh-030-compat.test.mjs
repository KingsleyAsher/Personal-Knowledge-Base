import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { createDshHostPort } from '../packages/kb-service/dsh-host.js'
import { withHostRequestAuth } from '../packages/kb-service/host-request-auth.js'
import { createCore } from '../packages/kb-core/index.js'
import { createFlowWorkspaceManager as createCoreFlowWorkspace } from '../packages/kb-core/src/flow-workspace.js'
import { createFlowWorkspaceManager as createHostFlowWorkspace } from '../src/host/flow-workspace.js'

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

test('knowledge preset drops DSH 0.4 removed workflow and ralph packages and flattens delegation tools', async () => {
  const preset = await readFile(new URL('../presets/01-knowledge-agent.patch.yml', import.meta.url), 'utf8')
  for (const removed of ['dsh-workflow-ptc', 'dsh-tool-workflow', 'dsh-tool-ralph', 'dsh-experimental-ralph-bundle']) {
    assert.ok(!preset.includes(`name: '@deepseek-ai/${removed}'`), removed)
  }
  assert.ok(!/^\s*workflowEngine:/m.test(preset))
  assert.ok(preset.includes("name: '@deepseek-ai/dsh-tool-subagent'"))
  assert.ok(preset.includes("toolName: subagent_fork"))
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

test('DSH 0.4 client binds both dotted and colon-form remote sub-services', async () => {
  const client = await readFile(new URL('../src/client/index.js', import.meta.url), 'utf8')
  assert.ok(client.includes("['remote.session', 'remote:session']"))
  assert.ok(client.includes("['remote.pluginManager', 'remote:pluginManager']"))
})

test('plugin manifest declares its DSH compatibility range', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.name, '@kingsleyasher/dsh-knowledge-base')
  assert.equal(pkg.version, '3.2.0')
  assert.equal(pkg.engines?.dsh, '>=0.1.1-0 <0.4.0-0 || 0.4.0-alpha.1')
})

test('DSH 0.4 host request admission injects the colon-form connection authentication service', async () => {
  const fakeCtx = (services) => ({
    get: name => services[name],
    inject(deps, callback) {
      if (deps.every(dep => dep in services)) callback({ get: name => services[name], effect: () => {} })
      return Promise.resolve()
    },
  })
  for (const authName of ['connection:authentication', 'connection.authentication']) {
    const services = {
      connection: { admit: request => request.owner ? { peer: { principal: { kind: 'owner' } } } : { rejection: 403 } },
      [authName]: {},
    }
    let handled = 0
    const handler = withHostRequestAuth(fakeCtx(services), (_req, res) => { handled++; res.statusCode = 200; res.end('ok') })
    const response = () => ({ headers: {}, setHeader(name, value) { this.headers[name] = value }, end(body) { this.body = body } })
    const allowed = response()
    handler({ owner: true }, allowed)
    assert.equal(handled, 1)
    assert.equal(allowed.statusCode, 200)
    const denied = response()
    handler({ owner: false }, denied)
    assert.equal(handled, 1)
    assert.equal(denied.statusCode, 403)
  }
})

test('DSH 0.4 history pagination falls back from the removed sessionController.page to events', async () => {
  const calls = []
  const snapshot = { type: 'snapshot', records: [{ event: { type: 'user/message', seq: 1, data: { content: 'hi' } } }], hasMore: false }
  const sessionController = {
    create() {}, prompt() {},
    async *follow() { yield snapshot },
    async events(request, signal) { calls.push({ request, aborted: signal.aborted }); return { records: [{ event: { type: 'assistant/message', seq: 4, data: { message: { role: 'assistant', content: [{ type: 'text', text: 'older' }] } } } }], hasMore: true } },
  }
  const services = {
    sessionController,
    agents: { get: () => undefined },
    sessionProjections: { stateOf: () => undefined },
    workspaceRegistry: { list: () => [{ id: 'workspace-1', sessionIds: ['session-1'] }], archivedSessionIds: [] },
  }
  const ctx = { get: name => services[name] }
  const port = createDshHostPort({ ctx, workspace: { workspaceId: 'workspace-1' }, libraryRoot: 'synthetic-root', send: async () => {} })
  const frame = await port.handle('dsh.history', { sessionId: 'session-1', beforeSeq: 3, throughSeq: 6, limit: 12 })
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].request, { address: { kind: 'session', sessionId: 'session-1' }, throughSeq: 6, beforeSeq: 3, maxMessages: 12 })
  assert.equal(calls[0].aborted, false)
  assert.equal(frame.cursor, 6)
  assert.equal(frame.records[0].event.seq, 4)
  assert.equal(frame.hasMore, true)
})

test('DSH 0.4 flow workspaces resolve their directory from the default environment', async () => {
  await mkdir(path.resolve('.test-runs'), { recursive: true })
  const parent = await mkdtemp(path.join(path.resolve('.test-runs'), 'flow-workspace-040-'))
  try {
    for (const createManager of [createCoreFlowWorkspace, createHostFlowWorkspace]) {
      const library = path.join(parent, 'library-' + Math.random().toString(36).slice(2))
      await mkdir(library, { recursive: true })
      const realLibrary = await realpath(library)
      const workspaceDir = path.join(path.dirname(realLibrary), '流程工作区')
      let created = 0
      const workspace = { id: 'workspace-flow', title: '流程工作区', defaultEnvironmentId: 'main', setTitle: async title => { workspace.title = title } }
      const registry = {
        environments: { mainDirectory(id) { if (id !== 'main') throw Error('unknown environment'); return workspaceDir } },
        list: () => [workspace],
        resolveByPath: async value => path.resolve(value) === path.resolve(workspaceDir) ? workspace : undefined,
        create: async () => { created++; return workspace },
      }
      const result = await createManager({ getRegistry: () => registry }).ensure(realLibrary)
      assert.equal(result.workspaceId, 'workspace-flow')
      assert.equal(result.workspacePath, await realpath(workspaceDir))
      assert.equal(created, 0)
    }
  } finally {
    await rm(parent, { recursive: true, force: true })
  }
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
