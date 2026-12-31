import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { migrateArchive, mountRegistryMigration } from '../packages/kb-service/registry-migration.js'

const name = '@kingsleyasher/dsh-knowledge-base', version = '3.4.3'
const integrity = 'sha512-' + Buffer.alloc(64, 42).toString('base64')
const spec = 'file:/local directory/资料.tgz', ref = 'file:../../local directory/资料.tgz'
const release = { name, version, dsh: {bundle:{patch:['./cordis.patch.yml']}}, dist:{ integrity } }
const ok = () => Response.json(release)
const read = file => readFile(file, 'utf8')
const anchor = process.env.DSH_TEST_ANCHOR
const integration = { skip: !anchor && 'Set DSH_TEST_ANCHOR to the DSH CLI package.json to run with its real writer and YAML parser' }

async function fixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'kb-source-'))
  t.after(() => rm(dir, {recursive:true, force:true}))
  const packageRoot = path.join(dir,'node_modules',name)
  await mkdir(packageRoot, {recursive:true})
  await writeFile(path.join(packageRoot,'package.json'), JSON.stringify(release))
  const file = path.join(dir,'package.json'), lock = path.join(dir,'pnpm-lock.yaml')
  const config = {dependencies:{[name]:spec,other:'1.0.0'},dsh:{profile:{bundles:['other',name]}}}
  await writeFile(file,JSON.stringify(config))
  const text = `lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      '${name}':
        specifier: ${spec}
        version: ${ref}
      other:
        specifier: 1.0.0
        version: 1.0.0
packages:
  '${name}@${ref}':
    resolution: {integrity: ${integrity}, tarball: ${ref}}
    version: ${version}
    engines: {dsh: '>=0.4.0-alpha.1 <0.5.0-0'}
  other@1.0.0: # formatting stays
    resolution: {integrity: ${integrity}}
snapshots:
  '${name}@${ref}': {}
  other@1.0.0: {}
`
  await writeFile(lock,text)
  const profile = {dir,installAnchor:anchor}
  const run = options => migrateArchive({version, profile, packageRoot, fetch:ok,...options})
  return {dir,packageRoot,file,lock,config,text,profile,run}
}

test('TGZ lookup sends only the exact public package version. Offline and unpublished versions stay local',async t=>{
  const {file,lock,text,config,run} = await fixture(t)
  let url
  assert.equal(await run({tools:{},fetch:async value=>{url=value; return new Response('',{status:404})}}),'unpublished')
  assert.equal(url,'https://registry.npmjs.org/@kingsleyasher%2fdsh-knowledge-base/3.4.3')
  assert.equal(await run({tools:{},fetch:async()=>{throw Error('offline')}}),'offline')
  for (const patch of [{name:'other'},{version:'3.4.4'},{dsh:{}},{dist:{integrity:'sha1-weak'}}]) {
    assert.equal(await run({tools:{},fetch:()=>Response.json({...release,...patch})}),'mismatch')
  }
  assert.equal(await read(file),JSON.stringify(config))
  assert.equal(await read(lock),text)
})

test('non-archives, development builds and foreign roots never contact npm',async t=>{
  const {file,config,run} = await fixture(t)
  let calls = 0
  const fetch = () => { calls++;return ok() }
  assert.equal(await run({tools:{},fetch,version:'3.4.3+desktop.1'}),'unsupported')
  assert.equal(await run({tools:{},fetch,packageRoot:process.cwd()}),'unsupported')
  for (const source of ['3.4.3','link:../dev','file:../dev','git+https://example.org/repo.git','npm:other@1']) {
    config.dependencies[name]=source
    await writeFile(file,JSON.stringify(config))
    assert.equal(await run({tools:{},fetch}),'skipped')
  }
  assert.equal(calls,0)
})

test('the writer lock protects concurrent DSH changes and a prepared offline transaction',async t=>{
  const {file,lock,dir,text,config,run} = await fixture(t)
  const tools = {withFileLock:async (key,fn)=>{assert.equal(key,file);return fn()}}
  const journal = path.join(dir,'.kb-safe-updates')
  await mkdir(journal)
  await writeFile(path.join(journal,'transaction.json'),'{"phase":"prepared"}')
  assert.equal(await run({tools}),'busy')
  await rm(journal,{recursive:true})
  config.dependencies[name]='link:../dev'
  assert.equal(await run({tools,fetch:async()=>{await writeFile(file,JSON.stringify(config));return ok()}}),'changed')
  assert.equal(await read(file),JSON.stringify(config))
  assert.equal(await read(lock),text)
})

test('verified pin survives reload, preserves other packages and notifies the DSH plugin page once',integration,async t=>{
  const {profile,packageRoot,file,lock,config,text,run} = await fixture(t)
  const events = []
  const ctx = {get:()=>profile,effect:fn=>t.after(fn()),emit:(...args)=>events.push(args)}
  t.mock.method(globalThis,'fetch',ok)
  const status = mountRegistryMigration(ctx,version,packageRoot)
  assert.deepEqual(await Promise.all([status(),status()]),['migrated','migrated'])
  assert.deepEqual(events,[['plugin-manager/changed',{reason:'bundle'}]])
  config.dependencies[name]=version
  assert.deepEqual(JSON.parse(await read(file)),config)
  assert.equal(await read(lock),text.replace(spec,version).replace(', tarball: '+ref,'')
    .replace('    version: '+version+'\n    engines:', '    engines:').replaceAll(ref,version))
  assert.equal(await run(),'skipped')
  assert.equal(globalThis.fetch.mock.calls.length,1)
})

test('digest mismatch and unsupported lock layouts are left untouched',integration,async t=>{
  const {file,lock,text,config,run} = await fixture(t)
  for (const [copy,result] of [[text.replace(integrity,'sha512-other'),'mismatch'],
    [text.replace("'9.0'","'8.0'"),'unsupported'],[text.replace(spec,spec+'x'),'unsupported']]) {
    await writeFile(lock,copy)
    assert.equal(await run(),result)
    assert.equal(await read(file),JSON.stringify(config))
    assert.equal(await read(lock),copy)
  }
})

test('manifest write failure rolls the lock back and a crash between renames can resume',integration,async t=>{
  const {file,lock,text,config,run} = await fixture(t)
  const boot = createRequire(createRequire(anchor).resolve('@deepseek-ai/dsh-app-boot/package.json'))
  const {withFileLock,writeFileAtomic} = boot('@deepseek-ai/dsh-atomic-write')
  let after
  const tools = {yaml:boot('yaml'),withFileLock,writeFileAtomic:async (target,content,opts)=>{
    if (target===file) {after=await read(lock);throw Error('write failed')}
    return writeFileAtomic(target,content,opts)
  }}
  await assert.rejects(run({tools}),/write failed/)
  assert.equal(await read(file),JSON.stringify(config))
  assert.equal(await read(lock),text)
  await writeFile(lock,after)
  assert.equal(await run(),'migrated')
  assert.equal(JSON.parse(await read(file)).dependencies[name],version)
  assert.equal(await read(lock),after)
})

test('the same running Host retries after two hours and stops after migration',integration,async t=>{
  const {profile,packageRoot,file,config} = await fixture(t)
  t.mock.timers.enable({apis:['setTimeout']})
  let calls = 0
  t.mock.method(globalThis,'fetch',()=>++calls === 1 ? new Response('',{status:404}) : ok())
  const ctx = {get:()=>profile,effect:fn=>t.after(fn()),emit(){}}
  const status = mountRegistryMigration(ctx,version,packageRoot)
  assert.equal(await status(),'unpublished')
  assert.equal(await read(file),JSON.stringify(config))
  t.mock.timers.tick(7200000)
  assert.equal(await status(),'migrated')
  t.mock.timers.tick(7200000)
  assert.equal(await status(),'migrated')
  assert.equal(calls,2)
})

test('disabling the plugin cancels the lookup without changing the installation',integration,async t=>{
  const {profile,packageRoot,file,lock,config,text} = await fixture(t)
  let dispose, started
  const lookup = new Promise(resolve=>{started=resolve})
  t.mock.method(globalThis,'fetch',async (_,options)=>{
    started(options.signal)
    return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))
  })
  const ctx = {get:()=>profile,effect:fn=>{dispose=fn()}}
  const status = mountRegistryMigration(ctx,version,packageRoot)
  const signal = await lookup
  dispose()
  await status()
  assert.equal(signal.aborted,true)
  assert.equal(await read(file),JSON.stringify(config))
  assert.equal(await read(lock),text)
})
