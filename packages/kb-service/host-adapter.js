import { MODEL_POLICY_CAPABILITY } from './compatibility.js'
import { toolWrites } from './operations.js'
import {createHostUpdates} from './host-updates.js';
import {publishKnowledgeMemory} from './memory-sync.js';
import {normalizeToolResult,forSearchModel} from './tool-router.js';
import {atomic,readJson,serialQueue} from './io.js';
import os from 'node:os';
import {AsyncLocalStorage} from "node:async_hooks";
import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { connectService } from './client.js'
import { randomUUID } from 'node:crypto'
import {createInboxHost} from './inbox-host.js'
import {connectRuntime,defaultServiceHome} from './runtime.js'
import {exportPluginVector} from './vector-profiles.js'
import {startDshHostBridge} from './dsh-host.js'
import {startDesktopHostLinks} from './desktop-host-links.js'
import {createParseSourceAuthority} from '../kb-core/src/parse-source-authority.js'
import {createFlowWorkspaceManager} from '../kb-core/src/flow-workspace.js'
import {registerHostAssets} from './host-assets.js'
import {withHostRequestAuth} from './host-request-auth.js'
// Called only by an explicitly configured Host. It never starts an embedded writer.
export async function mountServiceHost(ctx, config, { registryMigration, isLiveKnowledgeGrant, isReadOnlyKnowledgeAgent = () => false, gatewayApply, createCitationGuard, build, getFlowWorkspace,installApi,legacyStateDir,profileDir,library,python='python' }) {
  const definitions = JSON.parse(await readFile(new URL('./tool-definitions.json', import.meta.url),'utf8'))
  const connectHost = options => connectRuntime({...options,required:[...options.required,MODEL_POLICY_CAPABILITY]})
  const runtime=config.serviceConnection?null:await connectHost({library,home:config.shared?.home??defaultServiceHome(),python:config.shared?.python??python,kind:'dsh-adapter',preferredVersion:build.version,candidateRoot:config.shared?.candidateRoot??process.env.KB_SHARED_CANDIDATE_ROOT,required:['workspace.read','providers.get','host.bridge']})
  const primaryClient=runtime?.client??await connectService({...config.serviceConnection,kind:'dsh-adapter'}),routing=new AsyncLocalStorage();const client=new Proxy(primaryClient,{get(target,key){const source=routing.getStore()??target,value=Reflect.get(source,key);return typeof value==='function'?value.bind(source):value}})
  if(!primaryClient.welcome.capabilities?.includes(MODEL_POLICY_CAPABILITY)){
    if(runtime)await runtime.close();else primaryClient.close()
    throw Error('共享服务缺少模型隐私过滤能力，请关闭旧服务后重新加载插件')
  }
  if(createCitationGuard){const guard=createCitationGuard({validate:(operation,agentId)=>{const target=desktopLinks?.clientForAgent(ctx.get('agents')?.get(agentId));if(target===null)throw Error('该会话知识库已断开');return (target??primaryClient).call('workspace.read',{operation});},log:message=>console.warn('[kb-citations] '+message)});ctx.effect(()=>ctx.on('agent/turn-stopping',guard),'kb-service: final citation check')}
  if(legacyStateDir)try{const s=await client.call('host.tool',{name:'kb_status',input:{}}),provider=await exportPluginVector({stateDir:legacyStateDir,root:s.kbPath,kbId:s.kbId,sourceId:'profile:'+path.basename(profileDir??legacyStateDir)});if(provider)await client.call('providers.syncPlugin',provider)}catch{/* Existing shared settings remain authoritative. */}
  const inboxHost=createInboxHost({client,getLLM:()=>ctx.get('llm'),getWorkspace:getFlowWorkspace})
  const routeFile=path.join(legacyStateDir??profileDir??path.join(os.homedir(),'.dsh/knowledge-desktop-client'),'desktop-session-libraries.json'),sessionOwners=await readJson(routeFile,{}),saveRoute=serialQueue();
  const primaryId=primaryClient.welcome.library.instanceId;
  const memoryListeners=new Set();
  const notifyMemory=event=>{if(event.event!=='memory.changed')for(const listener of memoryListeners)listener(event)};
  const recordSession=(instanceId,id)=>saveRoute(async()=>{
    const previous=ownerFor(id);
    sessionOwners[id]=instanceId;
    if(previous!==ownerFor(id))notifyMemory({event:'connection.changed'});
    await atomic(routeFile,sessionOwners);
  });
  const ownerFor=id=>sessionOwners[id]&&sessionOwners[id]!==primaryId?sessionOwners[id]:undefined;
  const workspaceManager=createFlowWorkspaceManager({getRegistry:()=>controllerScope.get('workspaceRegistry'),isolated:true,displayName:'知识库客户端',singleName:true});
  let nativeBridge,desktopLinks,bridgeTimer,bridgeError='',controllerScope,desktopFilesScope
  const sharedStatus=async()=>({...await client.call('host.tool',{name:'kb_status',input:{}}),serviceRuntimeVersion:(await client.call('service.health')).coreVersion,build,runtimeMode:'service',inboxServerManaged:!!nativeBridge,dshConnection:{controller:!!controllerScope,error:bridgeError}})
  // DSH 0.3 hosts expose native file actions through desktopFiles.open(); keep
  // the injected scope alive so calling into it satisfies Cordis' inject check.
  ctx.inject(['desktopFiles','fs'],scope=>{desktopFilesScope=scope;scope.effect(()=>()=>{if(desktopFilesScope===scope)desktopFilesScope=null},'kb-service: desktop files scope')})
  let starting=false
  async function ensureBridge(){if(starting||nativeBridge||!controllerScope)return;starting=true;try{const s=await sharedStatus(),workspace=await workspaceManager.ensure(library);nativeBridge=startDshHostBridge({client,ctx:controllerScope,workspace,ensureWorkspace:()=>workspaceManager.ensure(library),ownsSession:id=>!sessionOwners[id]||sessionOwners[id]===primaryId,onSessionCreated:id=>recordSession(primaryId,id),libraryRoot:s.kbPath,label:'DSH · '+path.basename(profileDir??'当前 Host'),onError:e=>{bridgeError=e.code??e.message;}});bridgeError=''}catch(e){if(bridgeError!==e.message)console.warn('[kb-service] DSH bridge pending:',e.message);bridgeError=e.message;}finally{starting=false}}
  const hasService=name=>{try{return ctx.get(name)!==undefined}catch{return false}}
  const extraInject=['remoteAccess','agentDefaultModel','sessionQuery','workingDirectory','desktopFiles','modelController','fs'].filter(hasService)
  // DSH 0.3 sessionController and sessionSkillCatalog methods read these sibling
  // services through the caller's fiber, so inject them together with the base set.
  ctx.inject(['sessionController','workspaceRegistry','llm',...extraInject],scope=>{controllerScope=scope;void ensureBridge();desktopLinks=startDesktopHostLinks({ctx:scope,python,connectRuntime:connectHost,startBridge:startDshHostBridge,primaryRoot:library,ownerFor,recordSession,workspaceFor:()=>workspaceManager.ensure(library),onLibraryEvent:notifyMemory,onError:e=>{bridgeError=e.code??e.message;}});scope.effect(()=>()=>{void desktopLinks?.dispose();nativeBridge?.dispose();nativeBridge=null;controllerScope=null},'kb-service: detach native Host')})
  bridgeTimer=setInterval(()=>void ensureBridge(),1000);bridgeTimer.unref?.();void ensureBridge()
  ctx.effect(()=>()=>{clearInterval(bridgeTimer);nativeBridge?.dispose()},'kb-service: native DSH bridge')
  publishKnowledgeMemory(ctx,(operation,context)=>{
    const agent=context?.session?ctx.get('agents')?.get(context.session):null;
    if(context?.session&&!agent){
      if(context.purpose!=='memory-management')throw Error('knowledge_memory_session_unavailable');
      const owner=ownerFor(context.session);
      const historicalClient=owner?desktopLinks?.clientForLibrary(owner):primaryClient;
      if(!historicalClient)throw Error('knowledge_memory_library_disconnected');
      return historicalClient.call('workspace.read',{operation});
    }
    if(agent&&ownerFor(agent.id)&&!desktopLinks)throw Error('knowledge_memory_library_disconnected');
    const target=agent?desktopLinks?.clientForAgent(agent):undefined;
    if(target===null)throw Error('knowledge_memory_library_disconnected');
    return (target??primaryClient).call('workspace.read',{operation});
  },listener=>{memoryListeners.add(listener);const off=primaryClient.subscribe(ev=>{if(ev.event!=='memory.changed')listener(ev)});return()=>{off();memoryListeners.delete(listener)}},!!runtime);
  let connected = true
  ctx.effect(() => () => { connected=false;nativeBridge?.dispose();void runtime?.close();client.close() }, 'kb-service: close Host connection')
  function trusted(exec,name,input) {
    if (!exec) return true // direct trusted Host/UI invocation, no wire caller claims
    const agent = exec.agent, agents = ctx.get('agents')
    if (!agent || agents?.get(agent.id)!==agent) return false
    return !(name==='kb_import'&&input?.action==='parse') || knowledge(exec)
  }
  function knowledge(exec){
    if (exec?.signal?.aborted || !isLiveKnowledgeGrant(exec?.agent,ctx.get('agents'))) return false
    const h1=ctx.get('h1Isolation')
    return h1 ? h1.getStatus?.()?.ready === true : config.parse?.allowWithoutIsolation !== false
  }
  const parseSources=createParseSourceAuthority({getAgents:()=>ctx.get('agents'),getBinding:()=>client.call('host.tool',{name:'kb_status',input:{}}),getController:()=>ctx.get('sessionController'),knowledgeCaller:exec=>knowledge(exec)?{ok:true}:{ok:false,reason:'FORBIDDEN',detail:'库内资料需要知识库会话授权'}})
  async function parseInput(input,exec){
    const a={...input};if(!['source','submit','test-parse'].includes(a.action))return {input:a};
    if([a.sourcePath,a.sourceRef,a.sourceRel,a.attachmentId].filter(Boolean).length>1)throw Error('请选择一种解析来源');
    let ref;if(a.attachmentId)ref=await parseSources.issueAttachment(a.attachmentId,exec);else if(a.sourcePath)ref=await parseSources.issue(a.sourcePath,exec);
    if(ref&&a.action==='source')return {immediate:{ok:true,action:'source',...ref}};
    if(ref?.sourceRel)a.sourceRel=ref.sourceRel;
    const token=a.sourceRef??ref?.sourceRef;delete a.attachmentId;delete a.sourcePath;delete a.sourceRef;
    if(!token)return {input:a};
    const source=await parseSources.resolve(token,exec),data=source.data??await readFile(source.abs);if(data.length>64*1024*1024)throw Error('外部解析原件超过 64 MiB，请分段导入');
    let stageId;for(let at=0;at<Math.max(1,data.length);at+=220000){const r=await client.call('desktop.importStage',{name:source.name,data:data.subarray(at,at+220000).toString('base64'),final:at+220000>=data.length,...(stageId?{stageId}:{})});stageId=r.stageId;}
    return {input:a,sourceStage:stageId};
  }
  const tools = ctx.get('tools')
  if (!tools) throw Error('Host tools service is required')
  for (const definition of definitions) {
    const entry = { name:definition.name, description:definition.description ?? '共享知识库服务：'+definition.name, parameters:definition.parameters,
      output:{schema:definition.outputSchema,render:(_args,value)=>[{type:'text',text:JSON.stringify(forSearchModel(definition.name,value))}]},
      isConcurrencySafe:()=>false,
      async execute(input,exec) {const invoke=async()=>{const target=desktopLinks?.clientForAgent(exec?.agent);if(target===null)return {ok:false,reason:'HOST_UNAVAILABLE'};return routing.run(target??primaryClient,async()=>{
        if (!trusted(exec,definition.name,input)) return {ok:false,reason:'CALLER_UNVERIFIED'}
        if (isReadOnlyKnowledgeAgent(exec?.agent) && toolWrites(definition.name,input??{})) throw Error('只读委派不得写入知识库')
        if (['kb_inbox','kb_deliverable'].includes(definition.name) && !knowledge(exec)) return {ok:false,reason:'KNOWLEDGE_DELEGATION_REQUIRED',error:'请用 knowledge_request 委派本项任务'}
        try {
          if (!connected) return {ok:false,reason:'HOST_UNAVAILABLE'}
          const requestId = input?.requestId ? 'host-'+definition.name+'-'+input.requestId : randomUUID()
          const parsed=definition.name==='kb_parse'?await parseInput(input??{},exec):{input:input??{}};if(parsed.immediate)return parsed.immediate
          const value = await client.call('host.tool',{name:definition.name,input:parsed.input,hostAuthority:knowledge(exec)?'knowledge':'workspace',...(parsed.sourceStage?{sourceStage:parsed.sourceStage}:{}),...(exec?.agent?.id?{hostSession:String(exec.agent.id)}:{})},{requestId})
          if (definition.name==='kb_status') return {...value,build,service:{connected:true,...client.welcome.library}}
          return value
        } catch(e) {return {ok:false,reason:e.code??'HOST_UNAVAILABLE',error:e.message}}
       });};return normalizeToolResult(definition.name,input,await invoke());},
    }
    ctx.effect(()=>tools.register(entry),'kb-service: '+entry.name)
  }
  if (gatewayApply && !ctx.get('tools').get('knowledge_request')) {
    const gateway={...(config.gateway??{})}
    gateway.targets ??= [{id:'knowledge',preset:'',cwd:'',describe:'知识库管家',toolName:'knowledge_request'}]
    gateway.resolveTarget=async (target,parent)=>{
      if(target.id!=='knowledge')return target
      const owner=parent && ownerFor(parent.id)
      const connection=owner ? desktopLinks?.clientForLibrary(owner) : primaryClient
      if(!connection)throw Error('会话所属知识库已断开')
      const status=await connection.call('host.tool',{name:'kb_status',input:{}})
      if(!status.bound||!status.kbPath)throw Error('Shared library unavailable')
      return {...target,cwd:(await getFlowWorkspace(status.kbPath)).workspacePath,
        onChild:owner ? child=>recordSession(owner,child.id) : undefined}
    }
    gatewayApply(ctx,gateway)
  }
  const send=(res,status,value)=>{res.statusCode=status;res.setHeader('content-type','application/json; charset=utf-8');res.end(JSON.stringify(value))}
  const sameOrigin=req=>req.headers['sec-fetch-site']!=='cross-site' && (!req.headers.origin || (()=>{try{return new URL(req.headers.origin).host===req.headers.host}catch{return false}})())
  const updates=createHostUpdates({ctx,build,profileDir,registryMigration,quiesce:runtime?()=>runtime.prepareUpgrade():null,resume:runtime?()=>runtime.resume():null,withUpdateLock:runtime?task=>runtime.withUpdateLock(task):undefined});
  const server=ctx.get('webServer')
  if(server?.register) {
    await registerHostAssets({ctx,server,root:path.resolve(import.meta.dirname,'../..'),client,send,sameOrigin})
    const apiHandler=async(req,res)=>{
      if(!sameOrigin(req)) return send(res,403,{ok:false,code:'FORBIDDEN'})
      try {
        if(req.method==='GET') return send(res,200,{ok:true,status:{...await sharedStatus(),build}})
        if(req.method!=='POST'||String(req.headers['content-type']??'').split(';')[0].trim()!=='application/json') return send(res,403,{ok:false,code:'FORBIDDEN'})
        let size=0;const chunks=[]
        for await (const chunk of req){size+=chunk.length;if(size>900000) return send(res,413,{ok:false,code:'BAD_REQUEST'});chunks.push(chunk)}
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8'))
        const aliases={'import-plan':'import.plan','import-run':'import.run','import-status':'import.status','import-cancel':'import.cancel','import-waiting':'import.waiting','import-parse':'import.parse'};body.op=aliases[body.op]??body.op
        if(body.op==='updates.check')return send(res,200,await updates.check(body))
        if(body.op==='updates.install')return send(res,200,await updates.install(body))
        if(body.op==='updates.status')return send(res,200,await updates.status())
        if(body.op==='updates.prepare')return send(res,200,await updates.prepare(body))
        if(body.op==='updates.prepareStatus')return send(res,200,updates.prepareStatus(body))
        if(body.op==='pick-dir'){const cap=ctx.get('directoryPicker')?.capability();if(cap?.kind!=='native'||!cap.pick)return send(res,200,{ok:false,reason:'no-directory-picker'});const path=await cap.pick(AbortSignal.timeout(300000));return send(res,200,{ok:true,path,canceled:!path});}
        if(body.op==='atlas.file-action'){const f=await client.call('desktop.stat',{path:body.path}),s=await sharedStatus(),c=controllerScope?.get('sessionController'),open=typeof c?.openWorkspacePath==='function'?(req,sig)=>c.openWorkspacePath(req,sig):desktopFilesScope?(req,sig)=>desktopFilesScope.get('desktopFiles').open(req,sig):null;if(!open)throw Error('DSH 本机文件操作未连接');return send(res,200,{ok:true,...await open({path:path.join(s.kbPath,f.path),action:body.action},AbortSignal.timeout(15000))});}
        if(body.op==='status') return send(res,200,{ok:true,status:await sharedStatus()})
        const inbox=await inboxHost(body);if(inbox)return send(res,200,inbox)
        if(body.op==='index.policy.set')return send(res,200,await client.call('policy.setIndexExcluded',{paths:body.paths??[body.path],excluded:body.excluded,expectedRevision:body.expectedPolicyRevision},{requestId:body.requestId??randomUUID()}))
        return send(res,200,await client.call('adapter.dispatch',{operation:body},{requestId:body.requestId??randomUUID()}))
      }catch(e){send(res,200,{ok:false,code:e.code??'HOST_UNAVAILABLE',error:e.message})}
    };
    ctx.effect(()=>installApi?installApi(apiHandler):server.register({kind:'exact',path:'/kb-core/api',handler:withHostRequestAuth(ctx,apiHandler)}),'kb-service: existing workbench API')
    ctx.effect(()=>server.register({kind:'exact',path:'/kb-core/workbench-events',handler:withHostRequestAuth(ctx,async(req,res)=>{
      if(req.method!=='GET'||!sameOrigin(req))return send(res,403,{ok:false})
      res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store'})
      res.write(': shared-service\n\n')
      const off=client.subscribe(event=>res.write('data: '+JSON.stringify(event)+'\n\n'))
      const heartbeat=setInterval(()=>res.write(': heartbeat\n\n'),15000);res.once('close',()=>{off();clearInterval(heartbeat)})
      try{await client.call('events.subscribe')}catch(e){if(!res.destroyed)res.write('data: '+JSON.stringify({type:'service-unavailable',code:e.code})+'\n\n')}
    })}),'kb-service: existing workbench events')
  }
  return {mode:'service',tools:definitions.map(x=>x.name),client}
}
