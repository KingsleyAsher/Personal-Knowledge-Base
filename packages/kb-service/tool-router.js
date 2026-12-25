import path from 'node:path';import {error} from './io.js';
import {toolWrites} from './operations.js';

export async function executeKbSearch(dispatch, { query, retrievalMode, limit, offset }) {
  if (typeof query !== 'string' || !query.trim()) return {ok:false,reason:'BAD_QUERY',coverageNote:'请提供检索内容',hits:[]}
  const found = await dispatch({
    op: 'search.list', mode: 'body', q: query, retrievalMode, offset,
    limit: Math.max(1, Math.min(20, limit || 5)),
  });
  // Discard raw chunks, unredacted summaries and unrelated metadata before transport.
  const items = found.items.map(({path,title,entryId,revision,snippet,line,category}) => ({path,title,entryId,revision,snippet,line,category}));
  const hits = items.map(item => ({ ...item, revision: item.revision?.slice(0, 12) || null }));
  // Match the JSON wire representation of optional fields and non-finite numbers.
  // DSH validates the returned object before it can be rendered.
  return JSON.parse(JSON.stringify({ ...found, ok: true, items, hits }));
}

// Model-facing projection only. Keep the full service result for local UI,
// diagnostics, source registration, and optimistic revision checks.
export function forSearchModel(name,value) {
  if (name === 'kb_status' && value) {
    const {bound,initialized,healthy,healthReason,counts,reason} = value
    return {bound,initialized,healthy,healthReason,entries:counts?.entries,indexState:counts?.indexState,reason}
  }
  if (!value?.ok) return value
  if (name === 'kb_question_search' && Array.isArray(value.sources)) {
    const {retrievalTrace,sources,...packet} = value
    return {...packet,sources:sources.map(({id,title,citation,line,headings,more,text})=>({id,title,citation,line,headings,more,text}))}
  }
  if (name === 'kb_search' && Array.isArray(value.hits)) {
    const {ok,mode,total,totalIsCandidateCount,more,nextOffset,coverageNote,retrievalDisclosure,hits} = value
    return {ok,mode,total,totalIsCandidateCount,more,nextOffset:more?nextOffset:undefined,coverageNote,retrievalDisclosure,
      hits:hits.map(({path,title,entryId,revision,snippet,line,category})=>({path,title,entryId,revision,snippet,line,category}))}
  }
  return value
}

export function normalizeToolResult(name,input,value){
 if(name==='kb_flow')return {...value,action:String(input?.action??'')};
 if(name==='kb_check'&&value?.ok===false)return {execution:'error',quality:'unknown',defects:[],...value};
 return value;
}
export function createToolRouter({kernel,engines,wb,write,online,root,kbId,sourceFromStage}){
 return async function route({name,input,hostSession,hostAuthority,sourceStage},caller){
  const session=hostSession??'host-ui',a=input??{};
  if(name==='kb_status')return kernel.core.status();
  if(name==='kb_bind'){if(path.resolve(a.path??'').toLowerCase()!==root.toLowerCase())throw error('BINDING_CHANGED','一个共库连接只能绑定一个库；请从库切换入口重新连接');return {ok:true,kbPath:root,kbId,initialized:true,alreadyInitialized:true,needsConfirm:false,willCreate:[],willModify:[]};}
  if(name==='kb_init')return {ok:true,kbPath:root,kbId,alreadyInitialized:true,installState:'complete',steps:[]};
  if(name==='kb_search')return executeKbSearch(wb,a);
  if(name==='kb_check'){write(caller);return kernel.core.checkEntry(a);}
  if(name==='kb_inbox'){
   if(a.action==='list'||a.action==='read')return wb({op:'inbox.'+a.action,modelInbox:true,path:a.path,limit:a.limit,offset:a.offset});
   write(caller);
   if(a.action==='complete'){
    try{return await wb({op:'inbox.complete',modelInbox:true,path:a.path,entryPath:a.entryPath});}
    catch(e){if(['BAD_PATH','SOURCE_MISMATCH'].includes(e.code))throw error('BAD_REQUEST',e.message);throw e;}
   }
   throw error('BAD_REQUEST');
  }
  if(name==='kb_record'){
   write(caller);
   return kernel.workbench.recordFromModel({...a,requestId:a.requestId??caller.operationId});
  }
  const map={kb_question_search:'question.search',kb_question_read:'question.read',kb_validate_citations:'question.validate',kb_relation_review:'links.ai.'+(a.action??'inspect'),kb_deliverable:'deliverables.'+(a.action??'prepare')};
  if(map[name]){if(toolWrites(name,a))write(caller);return kernel.dispatch({...a,op:map[name],expectedKbId:kbId},session);}
  if(name==='kb_flow_resolve')return engines.dispatch({...a,op:'flows.resolve'},{session});
  if(name==='kb_flow'){
   if(!['list','get','resolve','runs'].includes(a.action))write(caller);return normalizeToolResult(name,a,await engines.dispatch({...a,op:'flows.'+a.action},{session}));
  }
  if(name==='kb_parse'){
   if(!['source','requests','providers','jobs','job','result','submit','cancel','retry','land','test-connection','test-parse'].includes(a.action))throw error('FORBIDDEN','提供方程序、地址、凭据与外发策略只能由用户在设置页配置');
   if(a.sourcePath||a.attachmentId||a.sourceRef)throw error('FORBIDDEN','外部来源必须先由 DSH 验证当前会话权限');
   if(a.sourceRel&&hostAuthority!=='knowledge')throw error('FORBIDDEN','库内解析需要知识库会话授权');
   if(!['source','requests','providers','jobs','job','result'].includes(a.action))write(caller);if(a.sourceRel)await kernel.workbench.assertModelPublic(a.sourceRel);
   if(a.action==='source')return {ok:true,sourceRel:a.sourceRel,external:false};
   const authorizedSource=sourceStage?await sourceFromStage(sourceStage,caller.id):undefined;
   return engines.dispatch({...a,op:'parse.'+a.action},{session,knowledge:hostAuthority==='knowledge',authorizedSource});
  }
  if(name==='kb_import'){
   if(a.action!=='status')write(caller);return engines.dispatch({...a,op:'import.'+a.action},{session});
  }
  throw error('CAPABILITY_UNSUPPORTED');
 };
}
