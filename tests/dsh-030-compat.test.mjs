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

test('desktop default and legacy knowledge requests create ordinary DSH sessions', async () => {
  const calls = []
  const controller = {create: async arg => { calls.push(arg); return {sessionId:arg.sessionId} },prompt(){},follow(){}}
  const ctx = {get:name=>name==='sessionController'?controller:undefined, inject(){}}
  const port = createDshHostPort({ctx,workspace:{workspaceId:'main'},libraryRoot:'synthetic-root',send:async()=>{}})
  for (const preset of ['@host-default','knowledge','custom']) await port.handle('dsh.createSession',{preset},preset)
  assert.deepEqual(calls.map(c=>c.agentPreset),[undefined,undefined,'custom'])
})

test('knowledge tools use static rules, not a profile patch or a preset package', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url),'utf8'))
  assert.deepEqual(pkg.dsh.bundle.patch,['./cordis.patch.yml'])
  assert.ok(!pkg.files.includes('presets'))
  const launcher = await readFile(new URL('../apps/desktop/main/real-backend/prepare-profile.cjs',import.meta.url),'utf8')
  assert.doesNotMatch(launcher,/knowledge-agent|presets\//)
  const {installKnowledgePolicy} = await import('../src/host/knowledge-policy.js')
  const rules = [], scope = {effect:fn=>fn(),get:key=>key==='systemPrompt'?{context:rule=>rules.push(rule)}:undefined}
  installKnowledgePolicy({get:()=>undefined,inject:(_,fn)=>fn(scope)})
  assert.equal(rules.length,1); assert.equal(rules[0].interpolate,false)
  assert.ok([...rules[0].text].length <= 200, 'keep the resident knowledge policy within 200 characters')
  for (const name of ['kb_search','kb_record','kb_question_search','kb_flow_resolve','knowledge_request','kb_parse']) assert.ok(rules[0].text.includes(name))
  assert.match(rules[0].text,/偏好、经历、人际关系.*按需.*kb_search.*不预载画像/)
  assert.match(rules[0].text,/仅明确要求才用 kb_record/)
  assert.doesNotMatch(rules[0].text,/\{\{|[a-z]:[\\/]|AGENTS\.md/i)
})

test('one-shot knowledge delegation authorizes live objects without a preset service', async t => {
  const {createDelegate,isLiveKnowledgeGrant,isReadOnlyKnowledgeAgent} = await import('../src/host/gateway.js')
  const home = await mkdtemp(path.resolve('..','kb-delegate-')), old = process.env.DSH_HOME
  process.env.DSH_HOME = home
  t.after(async()=>{if(old===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=old;await rm(home,{recursive:true,force:true})})
  const child = {id:'child',session:{append(){},events:[{type:'assistant/message',data:{message:{content:[{type:'text',text:'done'}]}}},{type:'turn/end',data:{kind:'completed'}}]},
    followup(msg){
      const text = msg.content[0].text
      assert.ok(!text.includes(home)); assert.ok(isLiveKnowledgeGrant(child,agents))
      assert.ok([...text].length < 150); assert.match(text,/禁止再次委派/)
      assert.match(text,isReadOnlyKnowledgeAgent(child) ? /只读/ : /明确要求的写入/)
    },whenIdle:async()=>{}}
  const agents = {get:id=>id===child.id?child:null,async create(opts){
    assert.ok(!('agentPreset' in opts.meta)); await opts.setup({},child);return {agent:child,dispose(){}}
  }}
  const gateway = createDelegate({get:key=>key==='agents'?agents:undefined},{rootRoute:{provider:'test',model:'test'},targets:[{id:'knowledge',preset:'knowledge',cwd:home}]})
  const result = await gateway.delegateTo('knowledge','整理收件箱','write')
  assert.equal(result.answer,'done');assert.equal(isLiveKnowledgeGrant(child,agents),false)
  assert.equal(isReadOnlyKnowledgeAgent(child),false)
  await gateway.delegateTo('knowledge','列出待整理资料','read')
  assert.equal(isReadOnlyKnowledgeAgent(child),true)
  await assert.rejects(gateway.delegateTo('knowledge','改写','write',undefined,{agent:child}),{code:'DELEGATION_UNAUTHORIZED'})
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
  assert.equal(pkg.version, '3.4.1')
  assert.equal((await import('../src/host/kbcore.js')).VERSION, pkg.version)
  assert.equal(pkg.engines?.dsh, '>=0.1.1-0 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0')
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

test('DSH 0.4.0-rc.1 per-agent approval listeners pass Cordis EventOptions instead of a boolean', async () => {
  const options = []
  const agent = {
    id: 'session-1',
    session: { seq: 1, header: {} },
    ctx: { on(name, _listener, config) { options.push([name, config]); return () => {} } },
    followup() {},
    whenIdle: async () => {},
  }
  const services = {
    sessionController: {
      create() {}, prompt() {},
      async resolveAgent() { return { agent } },
      async *follow() { throw Object.assign(new Error('synthetic stop'), { code: 'FORBIDDEN' }) },
    },
    agents: { get: id => id === agent.id ? agent : undefined },
    workspaceRegistry: { list: () => [{ id: 'workspace-1', sessionIds: ['session-1'] }], archivedSessionIds: [] },
  }
  const ctx = { get: name => services[name] }
  const warn = console.warn
  console.warn = () => {}
  const port = createDshHostPort({ ctx, workspace: { workspaceId: 'workspace-1' }, libraryRoot: 'synthetic-root', send: async () => {} })
  try {
    await port.handle('dsh.follow', { sessionId: 'session-1' })
    assert.deepEqual(options, [
      ['approval/request', { prepend: true }],
      ['user-questions/request', { prepend: true }],
    ])
  } finally {
    console.warn = warn
    port.dispose()
  }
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
