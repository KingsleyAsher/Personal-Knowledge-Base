import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdir, mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createEmbeddedKernel } from '../packages/kb-core/src/embedded.js'
import { createDesktopFiles } from '../packages/kb-service/desktop-files.js'
import { MAX_FRAME_BYTES } from '../packages/kb-contracts/index.js'
import { startService } from '../packages/kb-service/service.js'
import { connectService } from '../packages/kb-service/client.js'

async function fixture(t) {
  const run = await mkdtemp(path.resolve('.review-')), root = path.join(run, 'library')
  assert.equal(path.dirname(run), process.cwd())
  assert.match(path.basename(run), /^\.review-[\w-]+$/)
  const k = createEmbeddedKernel({stateDir:path.join(run, 'state')})
  t.after(async () => { k.dispose(); await rm(run, {recursive:true, force:true, maxRetries:3}) })
  await mkdir(root)
  await k.openCore().bind(root, {confirmInit:true})
  return {run, root, k}
}

async function checkMedia(call, file, data) {
  let offset = 0, first
  const parts = []
  while (offset < data.length) {
    const r = await call({op:'atlas.media', path:file, offset, ...(first ? { fingerprint:first.fingerprint } : {})})
    first ??= r
    assert.equal(r.offset, offset)
    assert.equal(r.fingerprint, first.fingerprint)
    assert.equal(r.total, data.length)
    assert.ok(Buffer.byteLength(JSON.stringify(r)) < MAX_FRAME_BYTES - 1024)
    const part = Buffer.from(r.base64,'base64')
    assert.ok(part.length > 0); parts.push(part); offset += part.length
  }
  assert.ok(parts.length > 1)
  assert.deepEqual(Buffer.concat(parts), data)
  assert.equal(first.revision, createHash('sha256').update(data).digest('hex'))
  return first
}

test('media frames retain annotation revisions, reject changed files and support legacy reads', async t => {
  const {k, root} = await fixture(t), file = '20-知识笔记/preview.PDF'
  const bytes = Buffer.alloc(1200001, 'PDF-test-')
  await writeFile(path.join(root,file), bytes)
  const first = await checkMedia(op=>k.dispatch(op), file, bytes)
  assert.equal(first.mime, 'application/pdf')
  await writeFile(path.join(root,file), Buffer.from('changed'))
  await assert.rejects(k.dispatch({op:'atlas.media', path:file, offset:393216, fingerprint:first.fingerprint}), {code:'FILE_CHANGED'})
  await assert.rejects(k.dispatch({op:'atlas.media', path:file, offset:-1}), {code:'BAD_REQUEST'})
  assert.equal((await k.dispatch({op:'atlas.media',path:file})).base64, Buffer.from('changed').toString('base64'))
  const code = '20-知识笔记/source.py'
  await writeFile(path.join(root,code),'print("hello")')
  assert.equal((await k.dispatch({op:'atlas.detail',path:code})).content.text,'print("hello")')
})

test('scoped lists filter binary names, page before verification and preserve sorted pages', async t => {
  const {k,root} = await fixture(t), prefix='20-知识笔记/review'
  await mkdir(path.join(root,prefix,'sub'),{recursive:true})
  for (const name of ['lookupOnly.md','lookupOnly.pdf','sub/lookupOnly.md','sub/lookupOnly.pdf']) await writeFile(path.join(root,prefix,name),'lookupOnly')
  for (let i=0;i<120;i++) await writeFile(path.join(root,prefix,`entry-${i}.md`),'testquery')
  const scope = await k.dispatch({op:'atlas.list', prefix, direct:true, q:'lookupOnly', mode:'fulltext'})
  assert.deepEqual(scope.items.map(f=>f.path).sort(),[prefix+'/lookupOnly.md',prefix+'/lookupOnly.pdf'])
  const args = {op:'search.list', prefix, mode:'fulltext', q:'testquery', sort:'name'}
  const all = await k.dispatch({...args,limit:100})
  assert.ok(all.items.length>20)
  const before = k.workbench.runtimeStats().sourceReads
  const page = await k.dispatch({...args,offset:9,limit:1})
  const after = k.workbench.runtimeStats().sourceReads
  assert.equal(page.total,all.total); assert.equal(page.nextOffset,10)
  assert.equal(page.items[0].path,all.items[9].path)
  assert.equal(after.reads-before.reads,1); assert.equal(after.reused-before.reused,1)
  t.diagnostic(`warm list: candidates=${page.total}, reads=${after.reads-before.reads}, reused=${after.reused-before.reused}, verifyAndResultsMs=${page.retrievalTrace.timings.verifyAndResultsMs.toFixed(1)}`)
})

test('desktop search reaches the 501st entry without changing listing page size', async t => {
  const {run,root} = await fixture(t)
  await mkdir(path.join(root,'notes'))
  for (let i=1;i<=501;i++) await writeFile(path.join(root,'notes',`${i}.md`),'')
  const files = await createDesktopFiles({root,desktopRoot:run,privateDir:path.join(run,'private'),core:{},withLock:fn=>fn(),candidateOnly:false})
  assert.equal((await files.call('desktop.list',{parent:'notes'})).nextOffset,500)
  const found = await files.call('desktop.search',{mode:'name',query:'notes/501.md'})
  assert.deepEqual(found.items.map(f=>f.path),['notes/501.md'])
})

test('Windows shared pipe transfers large preview blocks and desktop search metadata', {skip:process.platform!=='win32',timeout:30000}, async t => {
  const {run,root} = await fixture(t), file='20-知识笔记/sample.png', data=Buffer.alloc(1100000,'image')
  await writeFile(path.join(root,'.desktop-preview.json'), JSON.stringify({schemaVersion:1,synthetic:true}))
  await writeFile(path.join(root,file),data)
  await writeFile(path.join(root,'20-知识笔记/样本.md'),'测试正文 sharedPreviewTest')
  const service = await startService({library:root,privateDir:path.join(run,'private'),python:'python',desktopRoot:run})
  let host,desktop
  try {
    const settings = {pipe:service.pipe,python:'python',credentialFile:service.bootstrapFile}
    host = await connectService({...settings,kind:'dsh-adapter'})
    await host.call('migration.commit',{planId:'fresh',quiescent:true})
    desktop = await connectService({...settings,kind:'desktop'})
    // Inspect the activation receipt directly: upgrade.get would run the check itself.
    let receipt
    for(let i=0;i<150;i++){
      const raw=await readFile(path.join(root,'.kbmeta/system-state.json'),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e})
      if(raw){receipt=JSON.parse(raw);if(receipt.status!=='checking')break}
      await new Promise(resolve=>setTimeout(resolve,20))
    }
    assert(receipt,'automatic upgrade did not start')
    assert.equal(receipt.status,'current',JSON.stringify(receipt.errors))
    assert.equal(receipt.mechanisms.local.format,'file-associations-v1')
    assert.notEqual(receipt.mechanisms.local.fulltext,'disabled')
    assert.equal(receipt.mechanisms.vector.state,'disabled')
    const {retrieval}=await desktop.call('providers.get')
    const saved=await desktop.call('workspace.write',{operation:{op:'retrieval.save-key',expectedRevision:retrieval.config.revision,
      profile:retrieval.profile,endpoint:retrieval.config.embedding.endpoint,embeddingApiKey:'synthetic-offline-credential'}})
    assert(saved.keySaved);assert(!JSON.stringify(saved).includes('synthetic-offline-credential'))
    const after=(await desktop.call('providers.get')).retrieval
    assert(after.credentialStatus.embedding);assert(!after.config.enabled)
    const rank=await desktop.call('workspace.write',{operation:{op:'retrieval.save-rerank',expectedRevision:after.config.revision,
      profile:after.profile,rerank:{enabled:false,endpoint:'https://example.invalid/rerank',model:'rank'},rerankApiKey:'synthetic-rerank-key'}})
    assert(rank.keySaved);assert(!JSON.stringify(rank).includes('synthetic-rerank-key'))
    const rankSettings=(await desktop.call('providers.get')).retrieval
    assert(rankSettings.credentialStatus.rerank);assert.deepEqual(rankSettings.config.embedding,after.config.embedding)
    const [first, result] = await Promise.all([
      checkMedia(operation=>host.call('adapter.dispatch',{operation}),file,data),
      desktop.call('workspace.read',{operation:{op:'search.list',q:'sharedPreviewTest',mode:'fulltext',includeDesktopMetadata:true}})
    ])
    assert.equal(first.mime,'image/png'); assert.equal(result.desktopMetadata,true)
    assert.equal(result.items[0].name,'样本.md')
    const stat = await desktop.call('desktop.stat',{path:result.items[0].path})
    assert.deepEqual(result.items[0].access,stat.access); assert.equal(result.items[0].revision,stat.revision)
  } finally {desktop?.close();host?.close();await service.close()}
})
