import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {mkdir,mkdtemp,writeFile,rm,readdir,stat} from 'node:fs/promises'
import {createEmbeddedKernel} from '../packages/kb-core/src/embedded.js'
import {buildAssociations,parseScope} from '../packages/kb-core/src/association-index.js'
import {forSearchModel,executeKbSearch} from '../packages/kb-service/tool-router.js'
import {evidenceRange,structureDocument} from '../packages/kb-core/src/retrieval-chunks.js'

async function fixture(t) {
  const base=await mkdtemp(path.resolve('.association-')),root=path.join(base,'lib')
  const k=createEmbeddedKernel({stateDir:path.join(base,'state')})
  t.after(async()=>{
    k.dispose()
    assert.equal(path.dirname(base),process.cwd());assert.match(path.basename(base),/^\.association-[\w-]+$/)
    await rm(base,{recursive:true,force:true,maxRetries:3})
  })
  await mkdir(root);assert.ok((await k.openCore().bind(root,{confirmInit:true})).ok)
  const kbId=(await k.core.status()).kbId
  const call=(op,session)=>k.dispatch({expectedKbId:kbId,...op},session)
  return {k,root,call,put:(file,text)=>writeFile(path.join(root,file),text),search:(q,args)=>call({op:'search.list',mode:'hybrid',q,...args})}
}
const note=(category,text,tags='讲义')=>`---\ncategory: ${category}\ntags: [${tags}]\n---\n${text}`
async function sizes(dir){
  const out={}
  for(const file of await readdir(dir,{recursive:true})){const s=await stat(path.join(dir,file));if(s.isFile())out[file]=s.size}
  return out
}

test('catalog members page independently of chunk top-K, without extra index files',async t=>{
  const {root,call,put,search}=await fixture(t)
  for(let i=0;i<120;i++)await put(`L${i}.md`,note(i?'学习与课程/高等代数':'学习与课程/数学分析',i?'向量空间 TEST_RULE':('# 规则\nTEST_RULE\n').repeat(91)))
  await put('00-画像/hidden.md',note('学习与课程/高等代数','TEST_RULE'))
  await mkdir(path.join(root,'90-收件箱'),{recursive:true})
  await put('90-收件箱/pending.md',note('学习与课程/高等代数','TEST_RULE'))
  await put('材料.pdf','%PDF-test');await put('other.md',note('学习与课程/英语','TEST_RULE','外语'))
  const plan=(await call({op:'architecture.preview'})).architecture
  await call({op:'architecture.apply',confirm:true,planId:plan.planId,revision:plan.revision})
  await call({op:'architecture.classify',path:'材料.pdf',category:'任务成品/数学分析课笔记',tags:['课件']})
  const dir=path.join(root,'索引层'),before=await sizes(dir)
  const files=[];let offset=0
  do {
    const page=await search('标签：讲义',{offset,limit:17})
    assert.equal(page.mode,'members');assert.equal(page.total,120);assert.equal(page.retrievalTrace.semantic,false)
    files.push(...page.items.map(i=>i.path));offset=page.more?page.nextOffset:null
  }while(offset!==null)
  assert.equal(new Set(files).size,120);assert.ok(files.every(p=>/^L\d+.md$/.test(p)))
  assert.equal((await search('列出数学专业的所有资料')).total,121)
  assert.equal((await search('分类:学习与课程')).total,121)
  assert.equal((await search('分类:高等代数')).total,119)
  assert.equal((await search('列出标签为讲义的所有文件')).total,120)
  await assert.rejects(search('关联:"incomplete'),{code:'BAD_QUERY'})
  assert.equal((await search('标签:讲义 分类:学习与课程/数学分析 TEST_RULE',{mode:'exact'})).total,1)
  assert.equal((await search('学科:数学 标签:课件')).items[0].path,'材料.pdf')
  const page=await executeKbSearch(call,{query:'标签:讲义',limit:10,offset:110})
  assert.equal(page.hits.length,10);assert.equal(page.more,false)
  assert.equal(forSearchModel('kb_search',page).items,undefined)
  assert.deepEqual(await sizes(dir),before)
  t.diagnostic(`Index bytes before and after: ${Object.values(before).reduce((n,x)=>n+x,0)}`)
  const ordinary=await search('TEST_RULE',{mode:'fulltext',limit:100})
  assert.ok(ordinary.total>50)
  await call({op:'architecture.classify',path:'L0.md',category:'归档',tags:['新版']})
  assert.equal((await search('标签:讲义')).total,119)
  const changed=await search('标签:新版 TEST_RULE')
  assert.equal(changed.items[0].path,'L0.md');assert.deepEqual(changed.items[0].tags,['新版'])
})

test('bidirectional explicit references outrank shared subjects; directories are not citations',async t=>{
  const {put,search,call}=await fixture(t)
  await put('A 1.md',note('学习与课程/数学分析','# 条件\n前提：一致收敛且每项连续。\n## 推论\n极限函数连续。\n[附录](B.md)\n'+('例题与练习。\n\n').repeat(400)))
  await put('B.md',note('附录','独立正文','附注'))
  await put('C.md',note('学习与课程/高等代数','行列式','代数'))
  await put('00-画像/private.md',note('学习与课程/数学分析','[私密](../B.md)'))
  const rel=await search('关联:A 1.md')
  assert.deepEqual(rel.items.map(f=>f.path),['B.md','C.md']);assert.match(rel.items[1].snippet,/同学科/)
  assert.match((await search('关联:B.md')).items[0].snippet,/被该文件引用/)
  const scoped=await search('关联:"A 1.md" 独立正文',{mode:'exact'})
  assert.deepEqual(scoped.items.map(f=>f.path),['B.md']);assert.match(scoped.items[0].snippet,/引用了该文件/)
  assert.equal((await search('关联:00-画像/private.md')).total,0)
  const prefs=await call({op:'preferences.get'})
  await call({op:'preferences.save',expectedRevision:prefs.revision,preferences:{...prefs.preferences,showPrivate:true,allowPrivateQuestions:false}})
  const ordinary=await executeKbSearch(call,{query:'学科:数学'})
  assert.ok(ordinary.hits.some(hit=>hit.path==='00-画像/private.md'))
  const {version}=await call({op:'preferences.get'})
  const {questionId}=await call({op:'question.create',policyVersion:version,sessionId:'local'},'local')
  const ask=query=>call({op:'question.search',query,questionId},'local')
  const list=await ask('学科:数学');assert.equal(list.members.length,2);assert.deepEqual(list.sources,[])
  const packet=await ask('学科:数学 极限函数连续'),model=forSearchModel('kb_question_search',packet)
  const [hit]=model.sources
  assert.match(hit.text,/前提：一致收敛且每项连续/);assert.match(hit.text,/极限函数连续/)
  assert.ok(hit.more);assert.ok(hit.text.length<1000);assert.doesNotMatch(hit.text,/category:/)
  assert.equal(model.retrievalTrace,undefined);assert.match(model.retrievalDisclosure.footer,/学科/)
  const check=await call({op:'question.validate',questionId,answer:hit.citation},'local')
  assert.equal(check.valid.length,1);assert.deepEqual(check.invalid,[])
})

test('quoted ranges, manual edges and Unicode boundaries',()=>{
  const scope=parseScope({q:'分类:"A B" 关联:"X Y" keyword'})
  assert.equal(scope.query,'keyword');assert.equal(scope.relatedTo,'X Y')
  const idx=buildAssociations([{path:'X Y'},{path:'Z',category:'A B/小节'}])
  assert.equal(idx.select(scope,[{from:'Z',to:'X Y',type:'manual'}])[0].reason,'手动关联')
  const text='🙂'.repeat(2600)+'a+b'+'🙂'.repeat(600),doc={text,...structureDocument(text)}
  const chunk=doc.chunks.find(c=>text.slice(c.start,c.end).includes('a+b'))
  const r=evidenceRange(doc,chunk,'a+b');assert.equal(r.text,text.slice(r.start,r.end));assert.ok(r.text.isWellFormed());assert.match(r.text,/a\+b/)
})

test('upgrade prepares local scopes and relations once without enabling cloud; manual rebuild remains available',async t=>{
  const {k,call,put,search}=await fixture(t)
  await put('one.md',note('学习与课程/数学分析','[见第二讲](two.md)'))
  await put('two.md',note('学习与课程/高等代数','线性空间'))
  const receipt=await k.workbench.runIndexUpgrade()
  assert.equal(receipt.status,'current',JSON.stringify(receipt.errors))
  assert.equal(receipt.mechanisms.local.format,'file-associations-v1')
  assert.notEqual(receipt.mechanisms.local.fulltext,'disabled')
  assert.equal(receipt.mechanisms.vector.state,'disabled')
  assert.equal((await call({op:'atlas.relations.status'})).sync.status,'synced')
  const again=await call({op:'upgrade.check'})
  assert.deepEqual(again.upgrade.mechanisms.local,receipt.mechanisms.local)
  await assert.rejects(call({op:'retrieval.rebuild-local'},'agent'),{code:'ADMIN_ONLY'})
  await put('two.md',note('学习与课程/高等代数','线性空间','新讲义'))
  const manual=await call({op:'retrieval.rebuild-local'})
  assert.equal(manual.local.relations,'synced')
  assert.deepEqual((await search('标签:新讲义')).items.map(i=>i.path),['two.md'])
})
