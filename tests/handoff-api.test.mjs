import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {createHandoffApi} from '../packages/kb-service/handoff-api.js'
import { withHostRequestAuth } from '../packages/kb-service/host-request-auth.js'

const source=readFileSync(new URL('../src/client/index.js',import.meta.url),'utf8')
const start=source.indexOf('    function createApiTransport(')
const factory=vm.runInNewContext(source.slice(start,source.indexOf('    const apiTransport=',start))+'\ncreateApiTransport')

test('OCR provider validation preserves field errors without changing other HTTP errors',async()=>{
  const invalid={ok:false,reason:'invalid-provider',errors:[{field:'id',message:'id 需为 3..40 位小写字母/数字/-/_'}]}
  const call=factory({fetch:async()=>new Response(JSON.stringify(invalid),{status:400})})
  const result=await call({op:'parse.provider.save',provider:{kind:'ocr'}})
  assert.equal(result.errors[0].message,invalid.errors[0].message)
  await assert.rejects(call({op:'document.save'}),/HTTP 400/)
  const generic=factory({fetch:async()=>new Response('{}',{status:400})})
  await assert.rejects(generic({op:'parse.provider.save'}),/HTTP 400/)
})

test('live HTTP route remains present during handoff; queued mutation executes once after ready',async t=>{
  const gate=createHandoffApi();let writes=0,polls=0
  const handler=(req,res)=>{writes++;res.setHeader('content-type','application/json');res.end(JSON.stringify({ok:true,saved:true}))}
  const server=http.createServer((req,res)=>{
    if(req.url==='/kb-upgrade/status'){
      if(++polls===3)gate.attach(handler)
      res.setHeader('content-type','application/json');res.end(JSON.stringify(gate.status()));return
    }
    return gate.handle(req,res)
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))
  const base='http://127.0.0.1:'+server.address().port
  const call=factory({fetch:(url,options)=>fetch(base+url,options),delay:async()=>{}})
  const value=await call({op:'capture.create',text:'synthetic'})
  assert.equal(value.saved,true);assert.equal(writes,1);assert.equal(polls,3)
  gate.fail({code:'TEST_FAILURE'}) // An attached real handler remains authoritative.
  assert.equal((await call({op:'status'})).ok,true)
})

test('real HTTP 405, dropped responses and unproven rejection never replay writes',async()=>{
  for(const response of [new Response('{}',{status:405}),new Response(JSON.stringify({code:'SERVICE_STARTING'}),{status:503}),null]){
    let calls=0
    const call=factory({fetch:async()=>{calls++;if(!response)throw Error('transport lost');return response},delay:async()=>{}})
    await assert.rejects(call({op:'document.save'}));assert.equal(calls,1)
  }
})

test('waiting has a deadline and a real handoff failure remains visible',async()=>{
  let clock=0,writes=0
  const call=factory({now:()=>clock,timeoutMs:3,delay:async()=>{clock++},fetch:async url=>{
    if(url==='/kb-upgrade/status')return new Response(JSON.stringify({phase:'starting'}))
    writes++;return new Response(JSON.stringify({code:'SERVICE_STARTING',requestNotExecuted:true}),{status:503})
  }})
  await assert.rejects(call({op:'document.save'}),e=>e.code==='SERVICE_START_TIMEOUT');assert.equal(writes,1)
  const failed=factory({fetch:async url=>url.endsWith('/status')?new Response(JSON.stringify({failed:true,code:'REAL_FAILURE'})):new Response(JSON.stringify({code:'SERVICE_STARTING',requestNotExecuted:true}),{status:503})})
  await assert.rejects(failed({op:'status'}),e=>e.code==='REAL_FAILURE')
})

test('detaching restores the waiting guard; preparation failure is not reported as ready',()=>{
  const gate=createHandoffApi(),detach=gate.attach(()=>{})
  assert.equal(gate.status().phase,'ready');detach();assert.equal(gate.status().phase,'starting')
  gate.fail({code:'PREPARE_FAILED'});assert.equal(gate.status().failed,true)
})

test('host admission precedes settings reads, writes, handoff responses and event subscriptions', async t => {
  const calls = []
  const ctx = { get: () => connection }
  let connection = {
    admit(request) {
      if (request.headers.origin === 'https://external.invalid') return { rejection: 403 }
      if (request.headers.cookie === 'fixture=owner') return { peer: { principal: { kind: 'owner' } } }
      if (request.headers.cookie === 'fixture=other') return { peer: { principal: { kind: 'other' } } }
      return { rejection: 401 }
    },
  }
  const handoff = createHandoffApi()
  const routes = new Map([
    ['/kb-core/api', withHostRequestAuth(ctx, handoff.handle)],
    ['/kb-core/workbench-events', withHostRequestAuth(ctx, (_req, res) => {
      calls.push('subscribe')
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end('data: {}\n\n')
    })],
  ])
  const server = http.createServer((req, res) => routes.get(req.url)(req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const request = (route, options) => fetch(`http://127.0.0.1:${server.address().port}/kb-core/${route}`, options)
  const owner = { cookie: 'fixture=owner' }
  const write = { method: 'POST', body: 'fixture setting', headers: { 'content-type': 'application/json' } }

  assert.equal((await request('api', write)).status, 401)
  const starting = await request('api', { headers: owner })
  assert.equal(starting.status, 503)
  assert.equal((await starting.json()).requestNotExecuted, true)
  handoff.attach(async (req, res) => {
    calls.push(req.method)
    for await (const chunk of req) calls.push(chunk.toString())
    res.end('{}')
  })
  assert.equal((await request('api')).status, 401)
  assert.equal((await request('api', write)).status, 401)
  assert.equal((await request('workbench-events', { headers: { cookie: 'fixture=other' } })).status, 403)
  assert.equal((await request('workbench-events', { headers: { ...owner, origin: 'https://external.invalid' } })).status, 403)
  assert.deepEqual(calls, [])

  assert.equal((await request('api', { headers: owner })).status, 200)
  assert.equal((await request('api', { ...write, headers: { ...write.headers, ...owner } })).status, 200)
  const stream = await request('workbench-events', { headers: owner })
  assert.match(stream.headers.get('content-type'), /text\/event-stream/)
  assert.equal(await stream.text(), 'data: {}\n\n')
  assert.deepEqual(calls, ['GET', 'POST', 'fixture setting', 'subscribe'])

  connection = { requestRejection: req => req.headers.cookie === 'fixture=owner' ? undefined : 401 }
  assert.equal((await request('api')).status, 401)
  assert.equal((await request('api', { headers: owner })).status, 200)
  connection = { admit: () => { throw Error('unavailable') } }
  assert.equal((await (await request('api', { headers: owner })).json()).code, 'HOST_AUTH_UNAVAILABLE')
  connection = undefined
  const unavailable = await request('workbench-events', { headers: owner })
  assert.equal(unavailable.status, 503)
  assert.equal(unavailable.headers.get('cache-control'), 'no-store')
  assert.deepEqual(calls, ['GET', 'POST', 'fixture setting', 'subscribe', 'GET'])
})

test('DSH 0.3 admission runs through a fiber that injected connection.authentication', async t => {
  const scoped = {
    admit(request) {
      if (request.headers.cookie === 'fixture=owner') return { peer: { principal: { kind: 'owner' } } }
      if (request.headers.cookie === 'fixture=other') return { peer: { principal: { kind: 'other' } } }
      return { rejection: 401 }
    },
  }
  const raw = { admit() { throw Error('cannot get property "connection.authentication" without inject') } }
  let injected = null
  const ctx = {
    get: name => name === 'connection' ? raw : undefined,
    inject(deps, callback) {
      injected = deps
      callback({ get: name => name === 'connection' ? scoped : undefined, effect: () => {} })
      return Promise.resolve()
    },
  }
  const handler = withHostRequestAuth(ctx, (_req, response) => response.end('ok'))
  assert.deepEqual(injected, ['connection', 'connection.authentication'])
  const server = http.createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/kb-core/api`
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await fetch(url, { headers: { cookie: 'fixture=other' } })).status, 403)
  const ok = await fetch(url, { headers: { cookie: 'fixture=owner' } })
  assert.equal(ok.status, 200)
  assert.equal(await ok.text(), 'ok')
})
