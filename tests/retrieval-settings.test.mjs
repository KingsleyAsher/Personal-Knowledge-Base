import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { initialRetrievalConfig } from '../src/host/retrieval-api.js'

test('global knowledge settings mounts shared retrieval form and uses decimal human-readable sizes',async()=>{
  const source=await readFile(new URL('../src/client/workbench-ui.js',import.meta.url),'utf8')
  const element=(type,props,...children)=>({type,props:props||{},children:children.flat()})
  let slots=[],index=0,effects=[]
  const react={Fragment:'fragment',useState(initial){const at=index++;if(!(at in slots))slots[at]=typeof initial==='function'?initial():initial;return [slots[at],v=>{slots[at]=typeof v==='function'?v(slots[at]):v}]},useRef(initial){const [value]=this.useState({current:initial});return value},useEffect(callback){effects.push(callback)}}
  const requests=[],config={revision:0,...initialRetrievalConfig(),enabled:true}
  const factory=vm.runInNewContext(source+'\ncreateWorkbenchUI',{
    document:{createElement:()=>({dataset:{},remove(){}}),head:{appendChild(){}},addEventListener(){},removeEventListener(){}},
    window:{addEventListener(){},removeEventListener(){}},setInterval:()=>0,clearInterval(){},setTimeout,clearTimeout,console,
  })
  const ui=factory({react,e:element,api:async body=>{requests.push(body);if(body.op==='retrieval.save-key'){
    config.revision++;config.embedding.credentialRef='rotated';return {ok:true,keySaved:true,revision:config.revision}
  }else if(body.op==='retrieval.save-rerank'){
    config.revision++;config.rerank={...body.rerank,credentialRef:'ranking'};return {ok:true,saved:true,keySaved:true,revision:config.revision,rerank:config.rerank,note:'重排序 API Key 已加密保存。'}
  }return body.op==='preferences.get'?{ok:true,kbId:'current-library',version:'policy'}:{ok:true,config,progress:{state:requests.some(r=>r.op==='retrieval.pause')?'paused':'building'}}}})
  const render=(component,props)=>{index=0;return component(props)}
  render(ui.RetrievalSettings)
  for(const effect of effects.splice(0))effect()
  await new Promise(resolve=>setImmediate(resolve))
  const root=render(ui.RetrievalSettings)
  const form=root.children.find(n=>typeof n?.type==='function')
  assert(form);assert.equal(form.props.snapshot.kbId,'current-library')
  slots=[];effects=[];render(form.type,form.props)
  for(const effect of effects.splice(0))effect()
  await new Promise(resolve=>setImmediate(resolve))
  const rendered=render(form.type,form.props)
  const flatten=node=>node&&typeof node==='object'?[node,...(node.children||[]).flatMap(flatten)]:[node]
  const text=flatten(rendered).filter(n=>typeof n==='string').join(' ')
  assert(text.includes('完整 Embedding 接口地址'));assert(text.includes('通用重排序 API'));assert(text.includes('保存并启用自动建库'))
  assert(requests.some(r=>r.op==='retrieval.get'&&r.expectedKbId==='current-library'))
  const row=flatten(rendered).find(n=>n?.props?.['aria-label']==='检索配置与索引操作')
  assert(row)
  assert(flatten(row).includes('暂停'));assert(flatten(row).includes('保存并启用自动建库'))
  assert(flatten(row).includes('重建本地索引'));assert(flatten(row).includes('重建向量索引'))
  const keyButton=()=>flatten(render(form.type,form.props)).find(n=>n?.type==='button'&&n.children.includes('保存向量 API Key'))
  assert(keyButton().props.disabled)
  const input=flatten(rendered).find(n=>n?.type==='input'&&n.props.type==='password')
  input.props.onChange({target:{value:'  test-only  '}})
  assert(!keyButton().props.disabled);await keyButton().props.onClick()
  const save=requests.find(r=>r.op==='retrieval.save-key');assert.equal(save.embeddingApiKey,'test-only');assert.equal(save.config,undefined)
  assert(keyButton().props.disabled);assert(flatten(render(form.type,form.props)).includes('向量 API Key 已加密保存。'))
  const nodes=()=>flatten(render(form.type,form.props))
  const rankButton=()=>nodes().find(n=>n?.type==='button'&&n.children[0].startsWith('保存重排序'))
  const rankInput=()=>nodes().filter(n=>n?.type==='input'&&n.props.type==='password')[1]
  assert(rankButton().props.disabled)
  input.props.onChange({target:{value:'unsaved-vector'}})
  const address=nodes().find(n=>n?.type==='label'&&flatten(n).includes('完整 Rerank 接口地址'))
  flatten(address).find(n=>n?.type==='input').props.onChange({target:{value:'https://example.invalid/rerank'}})
  rankInput().props.onChange({target:{value:'  test-rank  '}})
  assert(!rankButton().props.disabled);await rankButton().props.onClick()
  const rankSave=requests.find(r=>r.op==='retrieval.save-rerank')
  assert.equal(rankSave.rerankApiKey,'test-rank');assert.equal(rankSave.expectedRevision,1);assert.equal(rankSave.embeddingApiKey,undefined)
  assert.equal(rankInput().props.value,'');assert(nodes().includes('重排序 API Key 已加密保存。'))
  assert.equal(nodes().find(n=>n?.type==='input'&&n.props.type==='password').props.value,'unsaved-vector')
  assert(rankButton().children.includes('保存重排序 API Key'));assert(rankButton().props.disabled)
  const pause=flatten(row).find(n=>n?.type==='button'&&n.children.includes('暂停'))
  await pause.props.onClick()
  assert(requests.some(r=>r.op==='retrieval.pause'))
  const paused=flatten(render(form.type,form.props));assert(paused.includes('索引构建已暂停'));assert(paused.includes('继续'));assert(!paused.includes('暂停'))
  assert(source.includes("'relations-progress', 'retrieval'"))

  assert.equal(ui.formatSize(1000),'1 KB');assert.equal(ui.formatSize(40960000),'40.96 MB');assert.equal(ui.formatSize(4096000000),'4.1 GB');assert.equal(ui.formatSize(0),'0 B')
  const client=(await readFile(new URL('../src/client/index.js',import.meta.url),'utf8')).replaceAll('\r\n','\n')
  const start=client.indexOf('function WorkbenchSettings()'),end=client.indexOf('function ReleaseNotice()',start)
  const hostSettings=vm.runInNewContext('('+client.slice(start,end).trim()+')',{react,e:element,workbenchUI:ui,UpdatePrompt:()=>{},Section:()=>{},PROJECT_RECORD_URL:'',RELEASE_VERSION:'2.3.0'})
  assert(!flatten(hostSettings()).some(n=>n?.type===ui.RetrievalSettings))
  const section=client.slice(client.indexOf("function Section({ view = 'library' }"),client.indexOf('// ── 顶栏页签'))
  assert(section.includes("hidden: view !== 'retrieval' }, e(workbenchUI.RetrievalSettings)"))
  assert(source.includes('.kbw-global-settings>.kbw-panel{border:0'))
})
