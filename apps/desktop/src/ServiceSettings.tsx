import {useEffect,useState} from 'react';import {RefreshCw,CheckCircle2,Server,Link2} from 'lucide-react';import {api,bytes} from './types';import {Banner} from './components';import './service-settings.css';
export default function ServiceSettings(){
 const [info,setInfo]=useState<any>(),[health,setHealth]=useState<any>(),[config,setConfig]=useState<any>(),[secret,setSecret]=useState(''),[rerankSecret,setRerankSecret]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [keyMessage,setKeyMessage]=useState(''),[rerankMessage,setRerankMessage]=useState('');
 async function refresh(reset=false){const [i,h]=await Promise.all([api('providers'),api('health')]);setInfo(i);setHealth(h);setConfig((c:any)=>{
  if(reset||!c)return structuredClone(i.retrieval.config);
  const latest=i.retrieval.config;
  if(latest.revision!==c.revision||latest.embedding.endpoint!==c.embedding.endpoint)return c;
  return {...c,profiles:latest.profiles,embedding:{...c.embedding,credentialRef:latest.embedding.credentialRef},rerank:{...c.rerank,credentialRef:latest.rerank.credentialRef}};
 });}
 useEffect(()=>{void refresh(true).catch(e=>setError(e.message));const t=setInterval(()=>void refresh().catch(()=>{}),4000);return()=>clearInterval(t);},[]);
 async function run(fn:()=>Promise<unknown>){setBusy(true);setError('');setMessage('');try{await fn();await refresh();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 const change=(type:string,key:string,value:unknown)=>setConfig((c:any)=>({...c,[type]:{...c[type],[key]:value}}));
 async function source(value:string){setKeyMessage('');setRerankMessage('');await api('providers',{source:value,expectedRevision:info.revision});setSecret('');setRerankSecret('');await refresh(true);setMessage(value==='independent'?'已切换客户端独立配置。':'已切换共享配置。');}
 function changeRerank(key:string,value:unknown){setRerankMessage('');change('rerank',key,value);}
 async function saveRerank(){
  const {enabled,endpoint,model}=config.rerank,rerankApiKey=rerankSecret.trim();
  setRerankMessage('正在保存重排序设置…');
  try{
   const result=await api('knowledge',{write:true,operation:{op:'retrieval.save-rerank',expectedRevision:config.revision,profile:info.retrieval.profile,rerank:{enabled,endpoint,model},rerankApiKey}});
   if(!result.saved||(rerankApiKey&&!result.keySaved))throw Error('未收到保存确认，请刷新检查。');
   setRerankSecret('');setConfig((c:any)=>({...c,revision:result.revision,rerank:result.rerank}));setRerankMessage(result.note);
  }catch(e:any){setRerankMessage((e.code?.startsWith('API_')?'重排序未保存：':'未确认保存：')+e.message);}
 }
 async function saveKey(){
  setKeyMessage('正在保存向量 API Key…');
  try{
   const result=await api('knowledge',{write:true,operation:{op:'retrieval.save-key',expectedRevision:config.revision,endpoint:config.embedding.endpoint,profile:info.retrieval.profile,embeddingApiKey:secret.trim()}});
   if(!result.keySaved)throw Error('未收到密钥保存确认，请刷新检查。');
   setSecret('');setConfig((c:any)=>({...c,revision:result.revision}));setKeyMessage(result.note||'向量 API Key 已加密保存。');
  }catch(e:any){setKeyMessage('未确认保存：'+e.message);}
 }
 async function action(op:string){const result=await api('knowledge',{write:true,operation:{op:'retrieval.'+op,...(['save','test'].includes(op)?{expectedRevision:config.revision,config,...(secret?{embeddingApiKey:secret}:{}),...(rerankSecret?{rerankApiKey:rerankSecret}:{})}:{})}});if(op==='save'){setRerankMessage(rerankSecret.trim()&&result.saved?'重排序 API Key 已加密保存。':'');setKeyMessage(secret.trim()&&result.saved?'向量 API Key 已加密保存。':'');setSecret('');setRerankSecret('');await refresh(true);}else if(op==='rebuild'){const i=await api('providers');setInfo(i);setConfig((c:any)=>({...c,revision:i.retrieval.config.revision,embedding:{...c.embedding,generation:i.retrieval.config.embedding.generation}}));}setMessage(result.note?result.note:op==='test'?'连接成功，返回 '+result.dimension+' 维向量。':op==='save'?'配置已保存。':'操作已提交。');}
 if(!info||!config)return <p role="status">{error||'正在读取共库状态…'}</p>;
 const retrieval=info.retrieval,estimate=retrieval.estimate,endpointChanged=config.embedding.endpoint!==retrieval.config.embedding.endpoint;
 const rerankChanged=['endpoint','model','enabled'].some(k=>config.rerank[k]!==retrieval.config.rerank[k]);
 return <div className="service-settings"><div className="service-status"><Server size={20}/><div><strong>共库服务已连接</strong><small>{health?.writers??1} 个写入者 · {health?.indexers??1} 个索引协调器 · {health?.connections??1} 个连接</small></div><button aria-label="刷新共库状态" onClick={()=>run(()=>refresh(true))}><RefreshCw size={16}/></button></div>
  <p className="muted">同一个库共用全文、向量与索引状态。退出客户端或 DSH 后，另一端继续使用本地能力。</p>
  {config.revision!==info.retrieval.config.revision?<Banner>设置已在另一端更新，请点击刷新读取最新版本后再保存。</Banner>:null}<h3>向量配置来源</h3><label className="field"><span>配置来源</span><select aria-label="向量配置来源" value={info.source} disabled={busy} onChange={e=>run(()=>source(e.target.value))}><option value="auto">自动 · 优先复用插件</option><option value="shared" disabled={!info.pluginConfigured}>与插件共享</option><option value="independent">客户端独立配置</option></select></label>
  <div className="source-note"><Link2 size={16}/>{info.effectiveSource==='shared'?'正在共用插件的配置、凭据和向量索引。修改会同步到插件。':info.pluginConfigured?'客户端独立配置，保留插件原有模型与索引。':'尚未检测到同库插件配置，当前使用客户端配置。'}{info.pluginSource?<small>来源：{info.pluginSource}</small>:null}</div>
  <label className="compact-preference"><span>启用云端向量检索</span><input type="checkbox" checked={config.enabled} disabled={busy} onChange={e=>setConfig({...config,enabled:e.target.checked})}/></label>
  <label className="field"><span>Embedding API 地址</span><input aria-label="Embedding API 地址" value={config.embedding.endpoint} onChange={e=>change('embedding','endpoint',e.target.value)}/></label>
  <label className="field"><span>向量模型</span><input aria-label="向量模型" value={config.embedding.model} onChange={e=>change('embedding','model',e.target.value)}/></label>
  <label className="field"><span>向量 API Key</span><input type="password" autoComplete="new-password" aria-label="向量 API Key" value={secret} disabled={busy} onChange={e=>{setSecret(e.target.value);setKeyMessage('')}} placeholder="输入新 Key；不会读回已保存的 Key"/></label>
  <div className="row-actions"><button className="primary" disabled={busy||!secret.trim()||endpointChanged||config.revision!==retrieval.config.revision} onClick={()=>run(saveKey)}>保存向量 API Key</button></div>
  <p role="status" className="muted">{endpointChanged?'接口地址已更改，请使用下方的“保存向量设置”。':keyMessage||(secret?'新密钥尚未保存，仅保存密钥不会修改其他设置。':retrieval.credentialStatus?.embedding?'向量密钥已加密保存，留空继续使用。':'尚未保存可用的向量密钥。')}</p>
  <details><summary>高级向量与重排序设置</summary><label className="field"><span>向量维度（可留空自动检测）</span><input type="number" min="1" value={config.embedding.dimensions??''} onChange={e=>change('embedding','dimensions',e.target.value?Number(e.target.value):undefined)}/></label><label className="field"><span>每批条数</span><input type="number" min="1" max="256" value={config.embedding.batchSize} onChange={e=>change('embedding','batchSize',Number(e.target.value))}/></label><label className="compact-preference"><span>允许私密资料发送至向量 API</span><input type="checkbox" checked={config.allowPrivateCloud} onChange={e=>setConfig({...config,allowPrivateCloud:e.target.checked})}/></label>
   <label className="compact-preference"><span>启用 Rerank API</span><input type="checkbox" disabled={busy} checked={config.rerank.enabled} onChange={e=>changeRerank('enabled',e.target.checked)}/></label>
   <label className="field"><span>Rerank API 地址</span><input disabled={busy} value={config.rerank.endpoint} onChange={e=>changeRerank('endpoint',e.target.value)}/></label>
   <label className="field"><span>Rerank 模型</span><input disabled={busy} value={config.rerank.model} onChange={e=>changeRerank('model',e.target.value)}/></label>
   <label className="field"><span>重排序 API Key（留空保留同一接口的密钥）</span><input type="password" disabled={busy} autoComplete="new-password" value={rerankSecret} onChange={e=>{setRerankSecret(e.target.value);setRerankMessage('')}}/></label>
   <div className="row-actions"><button className="primary" disabled={busy||!config.rerank.endpoint.trim()||(!rerankChanged&&!rerankSecret.trim())||config.revision!==retrieval.config.revision} onClick={()=>run(saveRerank)}>{rerankChanged?'保存重排序设置':'保存重排序 API Key'}</button></div>
   <p role="status" className="muted">{rerankMessage||(rerankChanged?'仅保存重排序开关、接口、模型与密钥，不修改向量设置。':rerankSecret?'新密钥尚未保存。':retrieval.credentialStatus?.rerank?'重排序密钥已加密保存，留空继续使用。':config.rerank.endpoint?'尚未保存重排序密钥。':'请先填写重排序接口地址。')}</p>
   <p className="muted">开启后，混合或语义检索会向重排序接口发送查询和最多 40 个候选片段，遵循已保存的私密资料云端授权。失败时保留原排序。</p>
  </details>
  <div className="row-actions"><button disabled={busy} onClick={()=>run(()=>action('test'))}>测试连接</button><button className="primary" disabled={busy} onClick={()=>run(()=>action('save'))}>保存向量设置</button></div>
  {error?<Banner error>{error}</Banner>:message?<Banner><CheckCircle2 size={16}/>{message}</Banner>:null}
  <h3>共享索引状态</h3><dl className="service-facts"><dt>状态</dt><dd>{retrieval.progress.state}</dd><dt>全文覆盖</dt><dd>{estimate.documents} 份资料</dd><dt>向量覆盖</dt><dd>{estimate.completedVectors} / {estimate.uniqueVectorInputs} 个输入</dd><dt>实际占用</dt><dd>{bytes(estimate.actualBytes)}</dd><dt>索引位置</dt><dd>{estimate.storagePath}</dd><dt>扩展剪藏地址</dt><dd>{health?.clipper?.endpoint??'正在启动…'}</dd><dt>DSH</dt><dd>{health?.dsh?.online?'已连接 · 模型任务可用':'离线 · 本地与向量检索仍可用，模型整理不可用'}</dd></dl>
  <div className="row-actions">{[['resume','继续构建'],['pause','暂停'],['rebuild-local','重建本地索引'],['rebuild','重建向量索引']].map(([op,label])=><button key={op} disabled={busy||op==='rebuild'&&!retrieval.config.enabled} onClick={()=>run(()=>action(op))}>{label}</button>)}</div>
  <p className="muted">升级后自动检查索引，复用兼容向量。本地重建覆盖全文、引用关系、标签、分类和学科；手动重建向量会重新调用接口。</p>
 </div>;
}
