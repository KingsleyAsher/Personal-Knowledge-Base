import path from 'node:path'
import { mkdir, readFile, open, readdir, rm, stat, statfs, copyFile, rename, lstat, rmdir } from 'node:fs/promises'
import { watch } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { createRankingPool } from './retrieval-pool.js'
import { atomicJson, readJson, locked, fail, safePath } from './workbench-state.js'
import { createParseCredentials } from './parse-credentials.js'
import { initialRetrievalConfig, validateConfig, endpoint, createRetrievalAPI } from './retrieval-api.js'
import { hash, bytes, byteSlice, structureDocument, embeddingText, expandRange, evidenceRange, CHUNK_VERSION } from './retrieval-chunks.js'
import { createByteCache } from './retrieval-cache.js'
import { atomicJsonStream } from './storage-io.js'
import {AsyncLocalStorage} from 'node:async_hooks'

export function matchesSearchPath(file, { path: target, prefix, direct }) {
  return (!target || file === target) && (!prefix || file === prefix || file.startsWith(prefix.replace(/\/$/, '') + '/')) &&
    (!direct || prefix === undefined || path.posix.dirname(file) === (prefix || '.'))
}

const modelKey = config => hash(JSON.stringify([config.endpoint, config.model, config.dimensions || null, config.queryTemplate, config.documentTemplate, config.chunkTarget, config.chunkOverlap, config.generation, CHUNK_VERSION])).slice(0,32)
const emptyManifest = () => ({ format: 1, dimension: 0, nextSlot: 0, vectors: {} })
export function retrievalErrorMessage(error) {
  const code=typeof error?.code==='string'?error.code:'';
  return code==='ENOSPC'?'磁盘空间不足，已暂停；释放空间后继续':code.startsWith('API_')&&typeof error?.message==='string'?error.message:'索引处理未完成，原文已保留；请重试';
}
const safeMessage = retrievalErrorMessage
export function retrievalDisclosure(trace, enabled = true) {
  if(!enabled||!trace)return null
  const runs=trace.runs||[trace],structured=runs.some(r=>r.requestedMode)
  let steps=trace.steps||[]
  if(structured){
    const models=[...new Set(runs.filter(r=>r.semantic).map(r=>r.embeddingModel))]
    steps=[]
    steps.push(...new Set(runs.map(r=>r.association).filter(Boolean)))
    if(runs.some(r=>r.fulltext))steps.push('全文检索（精确匹配 + BM25）')
    if(models.length)steps.push('向量检索（'+models.join('、')+'）')
    if(runs.some(r=>r.crossRounds&&r.semantic))steps.push('一轮交叉补充与 RRF 融合')
    if(runs.some(r=>r.reranked))steps.push('重排序')
    if(runs.some(r=>r.requestedMode!=='members'))steps.push('去重、版本校验与上下文扩展')
    if(trace.readOriginal)steps.push('按需读取原文')
  }
  const warnings=[...new Set(runs.map(r=>r.warning).filter(Boolean))]
  const footer='**本次知识库检索过程**：'+steps.join(' → ')+(runs.length>1?'（'+runs.length+' 次查询，合并说明）':'')+(warnings.length?'。说明：'+warnings.join('；'):'')+'。'
  return {footer,instruction:'在回答末尾附此说明；多次查询合并，不重复列流程。'}
}
async function treeBytes(dir, parts) {
  let total = 0
  for (const row of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const file = path.join(dir,row.name)
    if (row.isDirectory()) total += await treeBytes(file,parts)
    else if (row.isFile()) {
      const n=await stat(file).then(s=>s.size).catch(e=>{if(e.code==='ENOENT')return 0;throw e});total+=n
      if(parts){const key=row.name.endsWith('.tmp')?'temporary':row.name.endsWith('.bin')?'vectors':row.name==='catalog.json'||row.name==='manifest.json'?'metadata':'other';parts[key]+=n}
    }
  }
  return total
}

export function createRetrieval({ stateDir, binding, loadDocuments, visible, versionOf, verifyDocument = async () => true, notify = () => {}, credentials = createParseCredentials(path.join(stateDir,'retrieval')), fetcher, now = Date.now, openVector = open, maxConcurrentQueries = 4, resources, getProfile=()=> 'plugin', getProfiles=()=>['plugin'] }) {
  const scope=new AsyncLocalStorage(),baseBinding=binding,baseVersion=versionOf,due=new Map();let lastProfile;
  const decorate=async b=>{const profile=scope.getStore()??getProfile(),base=b.retrievalBaseKey??b.key;if(!['plugin','desktop'].includes(profile))throw fail('BAD_PROFILE','未知检索配置来源');if(lastProfile!==profile){lastProfile=profile;invalidateComputations()}const key=profile==='plugin'?base:hash(base+'\0'+profile).slice(0,24);let shared=false;if(profile==='desktop'){const [p,d]=await Promise.all([readJson(path.join(stateDir,'retrieval',base,'config.json'),null),readJson(path.join(stateDir,'retrieval',key,'config.json'),null)]);shared=!!(p&&d&&modelKey(validateConfig(p).embedding)===modelKey(validateConfig(d).embedding)&&p.allowPrivateCloud===d.allowPrivateCloud)}return {...b,retrievalBaseKey:base,retrievalProfile:profile,retrievalShared:shared,key}};
  binding=async expected=>decorate(await baseBinding(expected));
  versionOf=b=>baseVersion({...b,key:b.retrievalBaseKey??b.key});
  if(!Number.isInteger(maxConcurrentQueries)||maxConcurrentQueries<1||maxConcurrentQueries>16)throw fail('BAD_QUERY_LIMIT','并发检索预算须为1–16')
  const root = path.join(stateDir,'retrieval'), api = createRetrievalAPI({ credentials, fetcher })
  let stopped = false, running = null, watcher = null, watched = '', dirty = true, lastScan = 0, activeQueries = 0, job = { state: 'idle' }
  const cache = createByteCache({maxBytes:128*1024*1024,sizeOf:d=>bytes(d.text)*2+d.rankingChunks.reduce((n,r)=>n+bytes(r.text)*2+512,0)+d.sections.length*512}), pendingVectors=new Map(), statusSnapshots=new Map(), traces=new Map()
  let ranking = createRankingPool(), policyPurging = false
  const queries = new Set()
  const manifests=createByteCache({maxBytes:64*1024*1024,maxEntries:4,sizeOf:v=>v.fileBytes*4+1024})
  const manifestMetrics={loads:0,hits:0}
  let rankingCatalog = null, sourceTimer = null, automaticPending = null, sourceBuildTimer=null, firstSourceAt=null, profilePending=false;const changedSources=new Set();let unknownSource=false
  function invalidateComputations() { rankingCatalog=null;ranking.invalidate() }
  // Provider settings and encrypted credentials live outside the installed package.
  // Indexes belong to the library, never to the system-drive plugin state.
  const legacyDirectory = b => path.join(root,b.key)
  const directory = b => path.join(b.root,'索引层',...(b.retrievalProfile==='desktop'&&!b.retrievalShared?['独立配置','desktop']:[]))
  const configFile = b => path.join(legacyDirectory(b),'config.json')
  const providerFile = b => path.join(root,b.retrievalProfile==='desktop'?'desktop-saved-providers.json':'saved-providers.json')
  const providerKey = (type,c) => hash(type+'\0'+c.endpoint)
  const configuration = async b => {
    const c=await readJson(configFile(b), { revision: 0, ...initialRetrievalConfig() })
    const saved=await readJson(providerFile(b),{})
    for(const type of ['embedding','rerank']) {
      if(!c[type].credentialRef && saved[providerKey(type,c[type])]) c[type].credentialRef=saved[providerKey(type,c[type])]
    }
    if(['embedding','rerank'].some(type=>c[type].credentialRef&&!saved[providerKey(type,c[type])])) {
      await locked(providerFile(b),async()=>{
        const latest=await readJson(providerFile(b),{})
        for(const type of ['embedding','rerank'])if(c[type].credentialRef&&!latest[providerKey(type,c[type])])latest[providerKey(type,c[type])]=c[type].credentialRef
        await atomicJson(providerFile(b),latest)
      })
    }
    return c
  }
  const storageReady=new Map()
  async function ensureStorage(b) {
    // Revalidate the library path even after migration, rejecting junctions.
    await safePath(b.root,path.relative(b.root,directory(b)).replaceAll('\\','/'),{missing:true})
    if(storageReady.has(b.key))return storageReady.get(b.key)
    const pending=locked(path.join(legacyDirectory(b),'build.lock'),async()=>{
      const target=await safePath(b.root,path.relative(b.root,directory(b)).replaceAll('\\','/'),{missing:true})
      await mkdir(target,{recursive:true})
      if(b.retrievalProfile==='desktop')return
      const copyVerified=async(from,to)=>{
        let destination;try{destination=await lstat(to)}catch(e){if(e.code!=='ENOENT')throw e}
        if(destination?.isSymbolicLink())throw fail('LINK_DENIED','索引目标包含目录链接，迁移已停止')
        const info=await lstat(from)
        if(info.isSymbolicLink())throw fail('LINK_DENIED','旧索引包含目录链接，迁移已停止')
        if(info.isDirectory()) {
          await mkdir(to,{recursive:true})
          for(const row of await readdir(from))await copyVerified(path.join(from,row),path.join(to,row))
        } else if(info.isFile()) {
          const source=await readFile(from)
          let existing;try{existing=await readFile(to)}catch(e){if(e.code!=='ENOENT')throw e}
          if(existing && !existing.equals(source))throw fail('INDEX_MIGRATION_CONFLICT','新旧索引内容冲突，已保留两处文件')
          if(!existing){const temp=to+'.migration.tmp';await copyFile(from,temp);if(!(await readFile(temp)).equals(source))throw fail('INDEX_MIGRATION_VERIFY','索引迁移校验失败');await rename(temp,to)}
        }
      }
      // Copy and verify first; retain legacy data until every selected item is safe.
      const migrate=async source=>{
        const rows=(await readdir(source,{withFileTypes:true}).catch(e=>{if(e.code==='ENOENT')return [];throw e})).filter(r=>/^[a-f0-9]{32}$/.test(r.name)||['active.json','progress.json'].includes(r.name))
        for(const row of rows)await copyVerified(path.join(source,row.name),path.join(target,row.name))
        for(const row of rows)await rm(path.join(source,row.name),{recursive:true,force:true})
      }
      await migrate(legacyDirectory(b))
      const nested=await safePath(b.root,'索引层/向量检索',{missing:true})
      if(await stat(nested).then(()=>true).catch(e=>{if(e.code==='ENOENT')return false;throw e})) {
        await locked(path.join(nested,'build.lock'),()=>migrate(nested))
        await rmdir(nested).catch(e=>{if(!['ENOTEMPTY','ENOENT'].includes(e.code))throw e})
      }
    })
    storageReady.set(b.key,pending)
    try{await pending}catch(e){storageReady.delete(b.key);throw e}
  }
  const activeOf = async b => {const active=await readJson(path.join(directory(b),'active.json'),null).catch(e=>{if(e.code==='STATE_CORRUPT')return null;throw e});return active&&active.embedding&&active.key===modelKey(active.embedding)&&(active.format==null||active.format===1)&&(active.chunkVersion==null||active.chunkVersion===CHUNK_VERSION)?active:null}
  const manifestOf = async (b, c, {mutable=false}={}) => {
    await ensureStorage(b)
    const dir = await safePath(b.root,path.relative(b.root,path.join(directory(b),modelKey(c))).replaceAll('\\','/'),{missing:true})
    try {
      const file=path.join(dir,'manifest.json')
      const stamp=async()=>{try{const s=await stat(file,{bigint:true});return{version:[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':'),bytes:Number(s.size)}}catch(e){if(e.code==='ENOENT')return{version:'missing',bytes:0};throw e}}
      const before=await stamp(),cached=manifests.get(file)
      if(cached?.version===before.version){manifestMetrics.hits++;return{dir,manifest:mutable?structuredClone(cached.manifest):cached.manifest,revision:cached.revision}}
      const manifest = await readJson(file,emptyManifest())
      manifestMetrics.loads++
      if (manifest.format!==1 || !Number.isSafeInteger(manifest.dimension) || manifest.dimension<0 || !Number.isSafeInteger(manifest.nextSlot) || manifest.nextSlot<0 || !manifest.vectors || typeof manifest.vectors!=='object' || Array.isArray(manifest.vectors) || Object.values(manifest.vectors).some(x=>!Number.isSafeInteger(x)||x<0||x>=manifest.nextSlot)) throw fail('STATE_CORRUPT','向量清单无效')
      const revision=hash(JSON.stringify(manifest)),after=await stamp()
      if(before.version===after.version)manifests.set(file,{version:after.version,fileBytes:after.bytes,manifest,revision})
      // Builders own their maps; uncommitted additions never mutate the shared
      // read snapshot retained for searches.
      return {dir,manifest:mutable?structuredClone(manifest):manifest,revision}
    }catch(e){if(e.code==='STATE_CORRUPT')return {dir,manifest:{...emptyManifest(),corrupt:true}};throw e}
  }
  async function collectOld(b) {
    if(activeQueries)return 0
    const config=await configuration(b),active=await activeOf(b),keep=new Set([active?.key,modelKey(config.embedding)])
    let removed=0
    for(const row of await readdir(directory(b),{withFileTypes:true}).catch(()=>[]))if(row.isDirectory()&&/^[a-f0-9]{32}$/.test(row.name)&&!keep.has(row.name)){await rm(path.join(directory(b),row.name),{recursive:true,force:true});removed++}
    return removed
  }
  async function documents(b, force = false, embeddingConfig = null, selection = null) {
    const cfg = embeddingConfig || (await configuration(b)).embedding, {manifest} = await manifestOf(b,cfg)
    const target = manifest.effectiveTarget || cfg.chunkTarget || 2400, overlap = Math.min(cfg.chunkOverlap ?? 240, Math.floor(target/3)), chunkSignature = target + ':' + overlap
    const loadStarted=performance.now(),loaded = await loadDocuments(b,force,selection), out = []
    const loadDocumentsMs=performance.now()-loadStarted,chunkStarted=performance.now()
    let chunkCacheHits=0,chunkCacheMisses=0,prepared=0
    const alive = new Set()
    for (const d of loaded.documents) {
      if (++prepared % 50 === 0) await resources?.checkpoint()
      const key = b.key + '\0' + d.path; alive.add(key)
      let entry = cache.get(key)
      let weight = cache.cost(key)
      if (!entry || entry.revision !== d.revision || entry.title !== d.title || entry.chunkSignature !== chunkSignature) {
        chunkCacheMisses++
        entry = { ...d, ...structureDocument(d.text,d.title,{target,overlap}), chunkSignature }
        entry.rankingChunks=entry.chunks.map(c=>({c,text:d.text.slice(c.start,c.end),vectorHash:hash(embeddingText(d.text,c))}))
        weight=undefined
      }
      else {entry = { ...entry, ...d };chunkCacheHits++}
      cache.set(key,entry,weight); out.push(entry)
    }
    if(!loaded.partial)for (const key of cache.keys()) if (!alive.has(key)) cache.delete(key)
    return { ...loaded, documents: out,documentMetrics:{loadDocumentsMs,chunkingMs:performance.now()-chunkStarted,chunkCacheHits,chunkCacheMisses,chunkCache:cache.stats()} }
  }
  async function assertCurrent(b, configRevision, signal, buildConfig) {
    if (signal?.aborted || stopped) throw fail('CANCELED','任务已暂停')
    const current = await binding(b.st.kbId)
    if (current.key !== b.key || current.retrievalShared!==b.retrievalShared || versionOf(current) !== versionOf(b)) throw fail('SETTINGS_CHANGED','知识库设置已改变')
    if (configRevision != null) {
      const latest=await configuration(current)
      // A reranker-only change invalidates searches, not an in-flight embedding build.
      if (latest.revision!==configRevision && !(buildConfig && latest.enabled===buildConfig.enabled &&
          latest.allowPrivateCloud===buildConfig.allowPrivateCloud && JSON.stringify(latest.embedding)===JSON.stringify(buildConfig.embedding))) {
        throw fail('SETTINGS_CHANGED','检索配置已改变')
      }
    }
    return current
  }
  async function checkpoint(b) { statusSnapshots.delete(b.key);await atomicJson(path.join(directory(b),'progress.json'),job); notify({ type:'retrieval', kbId:b.st.kbId, state:job.state }) }
  async function build(b, config, signal, depth=0, verifyContent=false) {
    const checkBuild=()=>assertCurrent(b,config.revision,signal,config)
    job = { state:'scanning', startedAt:now(), completed:0, pending:0, failed:0, errors:[] }; await checkpoint(b)
    // Refresh file metadata, including ctime, while reusing verified unchanged source text.
    // Changed sources still get new content hashes; unchanged chunk vectors retain their keys.
    const catalog = await (resources ? resources.background(() => documents(b,verifyContent?true:'changed',config.embedding), signal) : documents(b,verifyContent?true:'changed',config.embedding))
    const eligible = catalog.documents.filter(d => !d.private || config.allowPrivateCloud)
    const { dir, manifest } = await manifestOf(b,config.embedding,{mutable:true})
    if(manifest.corrupt)throw fail('INDEX_CORRUPT','向量索引损坏，请使用重建操作')
    await mkdir(dir,{recursive:true})
    const pending = new Map()
    let totalChunks=0,reusedChunks=0
    for (const d of eligible) for (const {c,vectorHash:h} of d.rankingChunks) {
      totalChunks++
      if (manifest.vectors[h] == null) pending.set(h,{d,c})
      else reusedChunks++
    }
    job = { ...job, state:'building', documents:catalog.documents.length, chunks:totalChunks, total:pending.size, pending:pending.size, reused:reusedChunks,
      estimatedVectorBytes:totalChunks * (manifest.dimension || config.embedding.dimensions || 1024) * 4, readErrors:catalog.errors, nameOnly:catalog.nameOnly }
    await checkpoint(b)
    const items = [...pending]
    for (let index = 0; index < items.length;) {
      await resources?.background(async () => {}, signal)
      await checkBuild()
      // Materialize API input only for the active batch, not for every pending
      // chunk in the library. The source and hashes remain unchanged.
      const batch = items.slice(index,index+config.embedding.batchSize).map(([h,{d,c}])=>[h,embeddingText(d.text,c)])
      let vectors
      for (let attempt=0;;attempt++) {
        try { vectors = await api.embed(config.embedding,batch.map(x => x[1]),'document',{ signal, dimension:manifest.dimension || undefined }); break }
        catch (e) {
          if(e.code==='API_TOO_LONG' && depth<5 && (manifest.effectiveTarget||config.embedding.chunkTarget||2400)>128) {
            manifest.effectiveTarget=Math.max(128,Math.floor((manifest.effectiveTarget||config.embedding.chunkTarget||2400)/2))
            await atomicJsonStream(path.join(dir,'manifest.json'),manifest);cache.clear();return build(b,config,signal,depth+1,verifyContent)
          }
          if (['API_LIMIT','API_TEMPORARY','API_TIMEOUT','API_NETWORK'].includes(e.code) && attempt < 3 && !signal.aborted) {
            job.state='retrying'; job.retryAt=now()+(e.retryAfter || 1000*2**attempt); await checkpoint(b)
            await new Promise(resolve => { const t=setTimeout(done,e.retryAfter || 1000*2**attempt); function done(){clearTimeout(t); signal.removeEventListener('abort',done); resolve()}; signal.addEventListener('abort',done,{once:true}) }); await checkBuild(); continue
          }
          // An explicitly oversized request is split, never truncated. Ordinary
          // 400 errors remain errors, rather than silently altering source text.
          throw e
        }
      }
      await checkBuild()
      const dimension = vectors[0]?.length || manifest.dimension
      if (manifest.dimension && dimension !== manifest.dimension) throw fail('API_VECTOR','模型向量维度发生变化，请重建')
      const additions = [], checksums = {}, shards = new Map()
      for (let i=0;i<batch.length;i++) {
        const slot=manifest.nextSlot+i, shard=Math.floor(slot/4096), buf=Buffer.alloc(dimension*4)
        vectors[i].forEach((n,j)=>buf.writeFloatLE(n,j*4))
        if(!shards.has(shard))shards.set(shard,[])
        shards.get(shard).push({slot,buf});checksums[slot]=hash(buf);additions.push([batch[i][0],slot])
      }
      let shardSyncs=0
      const persistBatch = async () => {
      for(const [shard,rows] of shards) {
        const file=path.join(dir,'vectors-'+shard+'.bin')
        let fh
        try { fh = await openVector(file,'r+') } catch(e) { if(e.code!=='ENOENT') throw e; fh=await openVector(file,'w+') }
        try {
          for(const {slot,buf} of rows) {
            if(signal.aborted||stopped)throw fail('CANCELED','任务已暂停')
            let written=0; while(written<buf.length) { const r=await fh.write(buf,written,buf.length-written,(slot%4096)*dimension*4+written); if(!r.bytesWritten) throw fail('IO_ERROR','向量写入未完成'); written+=r.bytesWritten }
          }
          await fh.sync();shardSyncs++
        } finally { await fh.close() }
      }
      await checkBuild()
      const committed={...manifest,dimension,nextSlot:manifest.nextSlot+batch.length,checksums:{...manifest.checksums,...checksums},vectors:{...manifest.vectors,...Object.fromEntries(additions)}}
      await atomicJsonStream(path.join(dir,'manifest.json'),committed, { beforePublish: () => checkBuild() })
      Object.assign(manifest,committed);rankingCatalog=null
      }
      if (resources) await resources.background(persistBatch, signal)
      else await persistBatch()
      job.shardSyncs=(job.shardSyncs||0)+shardSyncs
      index+=batch.length; job.completed=index; job.pending=items.length-index; job.state='building'; await checkpoint(b)
    }
    await checkBuild()
    const publish = async () => {
    await atomicJsonStream(path.join(dir,'catalog.json'),{ format:1, documents:eligible.map(d=>({path:d.path,revision:d.revision,sections:d.sections,chunks:d.chunks})) }, { beforePublish: () => checkBuild() })
    await atomicJsonStream(path.join(directory(b),'active.json'),{ key:modelKey(config.embedding), embedding:config.embedding, dimension:manifest.dimension,format:1,chunkVersion:CHUNK_VERSION, at:now() }, { beforePublish: () => checkBuild() })
    }
    if (resources) await resources.background(publish, signal)
    else await publish()
    job.state=catalog.errors.length?'partial':'synced'; job.finishedAt=now(); job.failed=catalog.errors.length; await checkpoint(b)
    // Keep the previous generation available for rollback; explicit clean reclaims it.
    return job
  }
  async function start(b, force=false) {
    if (policyPurging || stopped) return { state: 'waiting' }
    await ensureStorage(b)
    if (running) { dirty=true; return { ...job, running:true } }
    const config=await configuration(b)
    if (!config.enabled) return { state:'disabled' }
    const progress=await readJson(path.join(directory(b),'progress.json'),{})
    if(running){dirty=true;return {...job,running:true}}
    if (progress.state==='paused' && !force) {
      if (!['ENOSPC', 'EACCES', 'EPERM', 'EBUSY'].includes(progress.code)) return progress
      if (now() - lastScan < 300000) return progress
      if (progress.code === 'ENOSPC') {
        const space = await statfs(b.root).catch(() => null)
        if (!space || space.bavail * space.bsize < 1024 * 1024) return progress
      }
    }
    const controller=new AbortController(); dirty=false; lastScan=now()
    // The new job is queued before its asynchronous build acquires the lock.
    // Do not expose the previous generation's completed state in this gap.
    job={state:'waiting',completed:0,total:0,reused:0}
    const promise=locked(path.join(directory(b),'build.lock'),()=>build(b,config,controller.signal,0,force)).catch(async e=>{
      job={...job,state:stopped?'waiting':['CANCELED','SETTINGS_CHANGED','API_AUTH','ENOSPC'].includes(e.code)?'paused':'failed',error:safeMessage(e),code:e.code||'INDEX_ERROR'}
      await checkpoint(b).catch(()=>{}); return job
    }).finally(()=>{running=null;if((dirty||profilePending)&&!stopped){profilePending=false;clearTimeout(sourceBuildTimer);sourceBuildTimer=setTimeout(()=>void automatic().catch(()=>{}),750);sourceBuildTimer.unref?.()}})
    running={key:b.key,baseKey:b.retrievalBaseKey??b.key,controller,promise}; void promise; return { ...job,running:true }
  }
  async function automaticPass() {
    if(stopped) return
    let b; try {b=await binding()} catch { running?.controller.abort(); watcher?.close(); watcher=null; watched='';clearTimeout(sourceTimer);invalidateComputations();return }
    const watchKey=b.retrievalBaseKey??b.key
    if(watched!==watchKey || !watcher) {
      if(watched!==watchKey){if(running && running.baseKey!==watchKey)running.controller.abort();cache.clear();statusSnapshots.clear();invalidateComputations()}
      watcher?.close(); clearTimeout(sourceTimer); watched=watchKey; dirty=true
      try {watcher=(resources?.watch || watch)(b.root,{recursive:true},(_event,file)=>{
        if(stopped||watched!==watchKey)return
        const rel=path.relative(stateDir,path.resolve(b.root,String(file||'')))
        if(rel===''||!rel.startsWith('..')&&!path.isAbsolute(rel))return
        if(!/(^|[\\/])(?:\.kb|\.kbmeta|\.kb-state|\.git|node_modules|索引层)([\\/]|$)/.test(String(file||''))) {
          firstSourceAt??=now();const source=String(file||'').replaceAll('\\','/');if(source)changedSources.add(source);else unknownSource=true;if(changedSources.size>1024){unknownSource=true;changedSources.clear()}
          dirty=true;due.clear();statusSnapshots.clear();rankingCatalog=null
          clearTimeout(sourceTimer);sourceTimer=setTimeout(()=>{sourceTimer=null;firstSourceAt=null;if(!stopped&&watched===watchKey){const paths=unknownSource?undefined:[...changedSources];changedSources.clear();unknownSource=false;notify({type:'snapshot-dirty',kbId:b.st.kbId,paths});void automatic().catch(()=>{})}},Math.max(0,Math.min(750,5000-(now()-firstSourceAt))));sourceTimer.unref?.()
        }
      }); watcher.unref?.(); const currentWatcher=watcher;watcher.on('error',()=>{if(watcher!==currentWatcher)return;currentWatcher.close();watcher=null;dirty=true;notify({type:'snapshot-dirty',kbId:b.st.kbId})})}catch{watcher=null}
    }
    const config=await configuration(b)
    if(dirty)due.clear()
    if(config.enabled && (!due.has(b.key)||now()-due.get(b.key)>300000)){if(running&&running.key!==b.key)profilePending=true;else {if(!running)await start(b);due.set(b.key,now())}}
  }
  function automatic() {
    if(automaticPending)return automaticPending
    automaticPending=(async()=>{for(const profile of getProfiles())await scope.run(profile,automaticPass)})().finally(()=>{automaticPending=null})
    return automaticPending
  }
  async function stageConfig(b,args) {
    const old=await configuration(b)
    if(args.expectedRevision!=null && args.expectedRevision!==old.revision) throw fail('CONFLICT','检索设置已改变，请刷新')
    const keyOnly=args.op==='retrieval.save-key', rerankOnly=args.op==='retrieval.save-rerank'
    if(keyOnly){
      if(args.expectedRevision!==old.revision || args.endpoint!==old.embedding.endpoint || (args.profile && args.profile!==b.retrievalProfile)) throw fail('CONFLICT','向量配置已改变，请刷新后重新输入密钥')
      if(typeof args.embeddingApiKey!=='string'||!args.embeddingApiKey.trim()||args.embeddingApiKey.length>8192) throw fail('API_CONFIG','请填写有效的向量 API Key')
    }
    // Key rotation targets the committed endpoint only. Never apply other
    // form edits, implicitly enable cloud access or test the reranker here.
    const config=keyOnly||rerankOnly?structuredClone(old):validateConfig(args.config || old)
    if(rerankOnly){
      if(args.expectedRevision!==old.revision || args.profile!==b.retrievalProfile) throw fail('CONFLICT','重排序配置已改变，请刷新后重试')
      if(!args.rerank || typeof args.rerank.enabled!=='boolean' || typeof args.rerankApiKey!=='string' || args.rerankApiKey.length>8192) throw fail('API_CONFIG','重排序设置或密钥无效')
      const {enabled,model,endpoint:address}=args.rerank
      const target=endpoint(String(address??'').trim())
      config.rerank=validateConfig({rerank:{enabled,model,endpoint:target,timeoutMs:old.rerank.timeoutMs}}).rerank
    }
    // Never trust a stale form/profile reference after key rotation, or
    // carry a previously selected provider's key over to a new endpoint.
    const types=keyOnly?['embedding']:rerankOnly?['rerank']:['embedding','rerank']
    if(!keyOnly){
      const saved=await readJson(providerFile(b),{})
      for(const type of types) {
        config[type].credentialRef=(config[type].endpoint===old[type]?.endpoint
          ? old[type].credentialRef : saved[providerKey(type,config[type])]) || ''
      }
    }
    const temporary={}
    for(const type of types) {
      const value=String(args[type+'ApiKey']??'').trim()
      if(value){temporary[type]=value;config[type].credentialRef='temporary-'+type}
    }
    const testAPI=createRetrievalAPI({fetcher,credentials:{read:ref=>ref?.startsWith('temporary-')?{apiKey:temporary[ref.slice(10)]}:credentials.read(ref)}})
    if(!rerankOnly&&args.op!=='retrieval.import'&&(config.enabled || args.op==='retrieval.test')) {
      const [v]=await testAPI.embed(config.embedding,['Knowledge retrieval connection test.'],'query',{timeoutMs:6000})
      if(config.embedding.dimensions && config.embedding.dimensions!==v.length) throw fail('API_VECTOR','服务返回维度与配置不符')
      config.detectedDimension=v.length
    }
    if(!keyOnly&&args.op!=='retrieval.import'&&config.rerank.enabled) await testAPI.rerank(config.rerank,'test',['test','unrelated'],{timeoutMs:4000})
    if(args.op==='retrieval.test') return {tested:true,dimension:config.detectedDimension}
    await assertCurrent(b,null)
    return locked(configFile(b),async()=>{
      if((await configuration(b)).revision!==old.revision) throw fail('CONFLICT','检索设置已改变，请刷新')
      const previous=await readJson(path.join(directory(b),'progress.json'),{})
      const keepPaused=keyOnly && previous.state==='paused' && previous.code!=='API_AUTH'
      for(const type of ['embedding','rerank']) if(temporary[type]) {
        const ref=await credentials.save({apiKey:temporary[type]})
        if(!ref || (await credentials.read(ref)).apiKey!==temporary[type]) throw fail('CREDENTIAL_SAVE','无法确认密钥已加密保存，请重试')
        config[type].credentialRef=ref
      }
      if(!rerankOnly&&running?.key===b.key){running.controller.abort();await running.promise}
      await locked(providerFile(b),async()=>{
        const saved=await readJson(providerFile(b),{})
        for(const type of types)if(config[type].credentialRef)saved[providerKey(type,config[type])]=config[type].credentialRef
        await atomicJson(providerFile(b),saved)
      })
      if(rerankOnly){
        config.revision=old.revision+1
        await atomicJson(configFile(b),config);statusSnapshots.clear()
        const keySaved=!!temporary.rerank
        const note=(keySaved?'重排序 API Key 已加密保存。':'重排序设置已保存。')+(config.rerank.enabled?'重排序已启用，连接测试通过。':'重排序未启用，未测试连接。')
        return {saved:true,keySaved,revision:config.revision,rerank:config.rerank,note}
      }
      const id=modelKey(config.embedding)
      const profiles=(old.profiles||[]).map(p=>p.embedding.endpoint===config.embedding.endpoint
        ? {...p,embedding:{...p.embedding,credentialRef:config.embedding.credentialRef}} : p)
      config.profiles=keyOnly?profiles:[...profiles.filter(p=>p.id!==id),{id,embedding:config.embedding}]
      config.revision=old.revision+1; await atomicJson(configFile(b),config);b=await decorate(b)
      invalidateComputations();statusSnapshots.clear()
      if(!keepPaused){
        await atomicJson(path.join(directory(b),'progress.json'),{state:config.enabled?'waiting':'disabled'})
        dirty=true; if(config.enabled) await start(b,!keyOnly)
      }
      return {saved:true,revision:config.revision,automatic:config.enabled&&!keepPaused,...(keyOnly?{keySaved:true,note:config.enabled?'向量 API Key 已验证并加密保存。'+(keepPaused?'索引仍处于暂停状态。':''):'向量 API Key 已加密保存。向量检索仍未启用，未测试连接。'}:{})}
    })
  }
  async function status(b,lightweight=false) {
    await ensureStorage(b)
    const config=await configuration(b), progress=structuredClone(running?.key===b.key?job:await readJson(path.join(directory(b),'progress.json'),{state:config.enabled?'waiting':'disabled'}))
    const cached=statusSnapshots.get(b.key)
    if(lightweight&&cached&&cached.revision===config.revision&&cached.value.progress.state===progress.state&&cached.value.progress.finishedAt===progress.finishedAt&&now()-cached.at<15000)return {...structuredClone(cached.value),config,progress,estimateUpdatedAt:cached.at}
    const data=await documents(b), chunks=data.documents.reduce((n,d)=>n+d.chunks.length,0), active=await activeOf(b)
    const components={vectors:0,metadata:0,temporary:0,other:0}, target=await manifestOf(b,config.embedding), actual=await treeBytes(directory(b),components)
    let available=null; try {const disk=await statfs(directory(b)); available=disk.bavail*disk.bsize}catch{}
    const wanted=new Set(data.documents.filter(d=>!d.private||config.allowPrivateCloud).flatMap(d=>d.rankingChunks.map(r=>r.vectorHash)))
    const stored=Object.keys(target.manifest.vectors).filter(h=>wanted.has(h)).length
    const value={config,profile:b.retrievalProfile,credentialStatus:{embedding:await credentials.configured?.(config.embedding.credentialRef)||false,rerank:await credentials.configured?.(config.rerank.credentialRef)||false},progress,estimate:{storagePath:directory(b),documents:data.documents.length,textBytes:data.documents.reduce((n,d)=>n+bytes(d.text),0),chunks,uniqueVectorInputs:wanted.size,
      vectorBytes:wanted.size*(target.manifest.dimension||config.detectedDimension||1024)*4,actualBytes:actual,metadataEstimateBytes:bytes(JSON.stringify(data.documents.map(d=>({path:d.path,sections:d.sections,chunks:d.chunks})))),
      completedVectors:stored,pendingVectors:wanted.size-stored,reclaimableVectorBytes:Math.max(0,Object.keys(target.manifest.vectors).length-stored)*(target.manifest.dimension||1024)*4,
      components:{...components,lexical:0,textCache:data.existingTextCacheBytes||0},availableBytes:available,nameOnly:data.nameOnly,readErrors:data.errors,coverage:data.coverage,activeModel:active?.embedding.model||null,staging:active?.key!==modelKey(config.embedding)}}
    statusSnapshots.set(b.key,{revision:config.revision,at:now(),value:structuredClone(value)})
    return {...value,estimateUpdatedAt:now()}
  }
  async function queryVector(b,config,embedding,query) {
    const key=hash(JSON.stringify([b.key,versionOf(b),config.revision,modelKey(embedding),embedding.credentialRef,query]))
    const old=pendingVectors.get(key)
    if(old)return {...await old,requestMerged:true}
    const pending=api.embed(embedding,[query],'query',{timeoutMs:6000}).then(v=>({vector:Array.from(v[0])})).catch(e=>({warning:safeMessage(e)}))
    pendingVectors.set(key,pending)
    try{return await pending}finally{if(pendingVectors.get(key)===pending)pendingVectors.delete(key)}
  }
  async function search(b,args={},association=null) {
    const searchStarted=performance.now(),timings={}
    const signal=args.signal instanceof AbortSignal?args.signal:undefined
    if(signal?.aborted)throw fail('CANCELED','检索已取消')
    const query=String(args.query??args.q??'').trim(); if(!query) return {items:[],total:0,coverageNote:'请输入检索词'}
    const mode=args.retrievalMode||'hybrid'; if(!['hybrid','fulltext','semantic','exact'].includes(mode))throw fail('BAD_SEARCH_MODE','检索方式无效')
    const config=await configuration(b), active=await activeOf(b)
    let embedding=config.embedding
    if(active&&active.key!==modelKey(embedding)){
      embedding=active.embedding.endpoint===embedding.endpoint
        ? {...active.embedding,credentialRef:embedding.credentialRef} : active.embedding
    }
    const canVector=config.enabled && ['hybrid','semantic'].includes(mode)
    const vectorStarted=performance.now()
    const vectorPromise=(canVector && (!association || association.paths.size)?queryVector(b,config,embedding,query):Promise.resolve({})).then(result=>{timings.queryVectorMs=canVector?performance.now()-vectorStarted:0;return result})
    const loadStarted=performance.now()
    const data=await documents(b,args.fresh===true,embedding,{paths:association?.paths,question:args.question===true,includePrivate:args.includePrivate===true,path:args.path,prefix:args.prefix,direct:args.direct}), current=await binding(b.st.kbId)
    timings.documentLoadMs=performance.now()-loadStarted
    Object.assign(timings,data.documentMetrics)
    if(versionOf(current)!==versionOf(b))throw fail('SETTINGS_CHANGED','检索设置已改变')
    const inScope=d=>(!association || association.paths.has(d.path)) && visible(current,d.path,args.question===true,args.includePrivate===true) &&
      [d.path,...(d.referencePaths||[])].some(p=>matchesSearchPath(p,args)) && (!args.layer||args.layer===d.layer) &&
      (!args.extension||args.extension===d.extension) && (!args.kind||args.kind===d.kind) && (!args.tag||d.tags?.includes(args.tag)) &&
      (!args.after||d.mtimeMs>=Date.parse(args.after)) && (!args.before||d.mtimeMs<Date.parse(args.before)+86400000)
    const sourceDocs=data.documents.filter(inScope)
    const {dir,manifest,revision:manifestRevision}=await manifestOf(b,embedding), catalogStarted=performance.now()
    const scope=hash(JSON.stringify([b.key,b.root,versionOf(b),config.revision,modelKey(embedding),CHUNK_VERSION,args.question===true,args.includePrivate===true,config.allowPrivateCloud]))
    const signature=hash(JSON.stringify([scope,manifestRevision,sourceDocs.map(d=>[d.path,d.revision,d.chunkSignature,d.title,d.tags,d.private])]))
    let catalog=rankingCatalog?.revision===signature?rankingCatalog:null
    if(!catalog) {
      const rows=[],references=[];let size=0
      for(const d of sourceDocs)for(const {c,text,vectorHash} of d.rankingChunks) {
        const id=rows.length,slot=d.private&&!config.allowPrivateCloud?null:manifest.vectors[vectorHash],checksum=manifest.checksums?.[slot]
        const key=hash(JSON.stringify([d.path,d.revision,d.title,d.tags,d.chunkSignature,c.start,c.end,slot,checksum]))
        rows.push({id,key,path:d.path,title:d.title,tags:d.tags,section:c.section,text,slot,checksum});references.push({d,c})
        size+=bytes(text)+bytes(d.title||'')+bytes(d.path)+256
      }
      catalog={revision:signature,scope,records:rows,refs:references,allowedIds:rows.map(r=>r.id),bytes:size}
      rankingCatalog=size<=128*1024*1024?catalog:null
    }
    const currentDocs=new Map(sourceDocs.map(d=>[d.path,d]))
    const refs=catalog.refs.map(({d,c})=>({d:currentDocs.get(d.path)||d,c})),records=[]
    const nextId=()=>refs.length
    // Full-document exact matching remains independent of segmentation: even a
    // phrase longer than the overlap must survive a chunk boundary.
    const needles=[query,...[...query.matchAll(/["“]([^"”]+)["”]/gu)].map(m=>m[1])].map(text=>({text,lower:text.toLowerCase()}))
    for(const d of sourceDocs) {
      const lowerText=d.text.toLowerCase()
      for(const {text:needle,lower} of needles) {
        const at=lowerText.indexOf(lower)
        if(at<0||d.chunks.some(c=>c.start<=at&&c.end>=at+needle.length))continue
        const base=d.chunks.find(c=>c.start<=at&&c.end>at)||d.chunks[0]
        if(!base)continue
        const c={...base,start:at,end:at+needle.length},id=nextId()
        records.push({id,path:d.path,title:d.title,tags:d.tags,section:c.section,text:d.text.slice(c.start,c.end)});refs.push({d,c})
      }
    }
    // Name-only binary sources are still discoverable; never embed bytes.
    if(!args.question)for(const d of data.names||[]) if(inScope(d)) {
      const id=nextId(); records.push({id,path:d.path,title:d.title,text:d.path,section:0});refs.push({d,c:null})
    }
    timings.catalogMs=performance.now()-catalogStarted
    const vectors=await vectorPromise; let warning=vectors.warning||''
    if(vectors.vector && vectors.vector.length!==manifest.dimension) {delete vectors.vector;warning='向量索引尚未就绪或维度已改变，已使用全文'}
    const result=await ranking.run({diverse:!args.path,catalog:{revision:catalog.revision,scope:catalog.scope,records:catalog.records,bytes:catalog.bytes},allowedIds:catalog.allowedIds,records,query,vector:vectors.vector,vectorDir:dir,dimension:manifest.dimension,mode,useCache:args.useCache!==false},signal)
    timings.queueWaitMs=result.transport.queueWaitMs
    if(result.vectorErrors.length)warning='部分向量分片缺失或损坏，全文结果仍可用，请重建'
    let ranked=result.ranked, reranked=false
    const rerankStarted=performance.now()
    if(config.rerank.enabled && ranked.length && ['hybrid','semantic'].includes(mode)) {
      try {
        await assertCurrent(b,config.revision)
        const top=ranked.filter(r=>config.allowPrivateCloud||!refs[r.id].d.private).slice(0,40), snippets=top.map(r=>{const {d,c}=refs[r.id];return c?c.inputPrefix+'\n'+d.text.slice(c.start,c.end):d.title})
        if(!top.length)throw fail('RERANK_PRIVATE','候选未获云端处理授权')
        const scores=await api.rerank(config.rerank,query,snippets,{timeoutMs:4000}), indices=new Set(scores.map(r=>r.index))
        const sorted=[...scores].sort((a,z)=>Number(top[z.index].exact)-Number(top[a.index].exact)||z.relevance_score-a.relevance_score)
        const topIds=new Set(top.map(r=>r.id))
        ranked=[...sorted.map(r=>({...top[r.index],rerankScore:r.relevance_score})),...top.filter((_,i)=>!indices.has(i)),...ranked.filter(r=>!topIds.has(r.id))].sort((a,z)=>Number(z.exact)-Number(a.exact)); reranked=true
      }catch(e){warning=[warning,'重排序未完成，使用融合结果'].filter(Boolean).join('；')}
    }
    timings.rerankMs=performance.now()-rerankStarted
    const verifyStarted=performance.now()
    const items=[], perDoc=new Map(), limit=Math.max(1,Math.min(500,Math.trunc(Number(args.limit)||20))), offset=Math.max(0,Math.trunc(Number(args.offset)||0))
    let remaining=48*1024
    const verified=new Map()
    // Ordinary lists have one result per path. Keep all hits for a selected
    // document together so ranges still merge, but don't open off-page files.
    // For questions, prefer one hit per document within each exactness tier.
    let total=ranked.length, nextOffset=offset
    let candidates=ranked
    if(args.question && !args.path) {
      const seen=new Set(), first=[], rest=[]
      for(const hit of ranked){
        const file=refs[hit.id].d.path
        ;(seen.has(file)?rest:first).push(hit)
        seen.add(file)
      }
      candidates=first.concat(rest).sort((a,b)=>Number(b.exact)-Number(a.exact))
    } else if(!args.question) {
      const groups=new Map()
      for(const r of ranked) {
        const {d}=refs[r.id]
        if(!groups.has(d.path))groups.set(d.path,{d,hits:[]})
        groups.get(d.path).hits.push(r)
      }
      const ordered=[...groups.values()]
      if(args.sort==='name')ordered.sort((a,z)=>a.d.path.localeCompare(z.d.path))
      if(args.sort==='modified')ordered.sort((a,z)=>z.d.mtimeMs-a.d.mtimeMs||a.d.path.localeCompare(z.d.path))
      total=ordered.length
      candidates=[]
      let accepted=0
      while(nextOffset<total && accepted<limit) {
        if(signal?.aborted)throw fail('CANCELED','检索已取消')
        const batch=ordered.slice(nextOffset,nextOffset+Math.min(8,limit-accepted))
        nextOffset+=batch.length
        const valid=await Promise.all(batch.map(({d,hits})=>!refs[hits[0].id].c || verifyDocument(b,d.path,d.revision).catch(()=>false)))
        for(const [i,{d,hits}] of batch.entries()) {
          verified.set(d.path,valid[i]); candidates.push(...hits)
          if(valid[i])accepted++
        }
      }
    }
    for(const r of candidates) {
      const {d,c}=refs[r.id]
      if(!args.path && (perDoc.get(d.path)||0)>=2)continue
      if(c&&!verified.has(d.path))verified.set(d.path,verifyDocument(b,d.path,d.revision).catch(()=>false))
      if(c && !(await verified.get(d.path))) {dirty=true;cache.delete(b.key+'\0'+d.path);warning='部分来源已改变，请重新检索；未返回旧片段';continue}
      const range=c?(args.question?evidenceRange(d,c,query,Math.min(12*1024,remaining)):expandRange(d.text,c)):{start:0,end:0,line:null,text:'',headings:[],more:false}
      if(!range)continue
      const existing=items.find(x=>x.path===d.path && x.revision===d.revision && range.start<=x.end && range.end>=x.start)
      if(existing) {
        const start=Math.min(existing.start,range.start),end=Math.max(existing.end,range.end),union=d.text.slice(start,end),delta=bytes(union)-bytes(existing.text||'')
        if(bytes(union)<=12*1024 && (!args.question||delta<=remaining)) {
          if(args.question)remaining-=delta
          existing.start=start;existing.end=end;existing.text=union;existing.line=1+(d.text.slice(0,start).match(/\n/g)||[]).length
          existing.endLine=1+(d.text.slice(0,end).match(/\n/g)||[]).length;existing.ranges.push({start:range.start,end:range.end,line:range.line});existing.channels=[...new Set([...existing.channels,...r.channels])];continue
        }
        if(existing.start<=c.start&&existing.end>=c.end){existing.channels=[...new Set([...existing.channels,...r.channels])];continue}
      }
      if(!args.question) {
        const document=items.find(x=>x.path===d.path)
        if(document){document.ranges.push({start:range.start,end:range.end,line:range.line});document.channels=[...new Set([...document.channels,...r.channels])];perDoc.set(d.path,(perDoc.get(d.path)||0)+1);continue}
      }
      if(args.question && (!c||remaining<=0))continue
      if(args.question)remaining-=bytes(range.text)
      perDoc.set(d.path,(perDoc.get(d.path)||0)+1)
      items.push({...d,text:undefined,chunks:undefined,sections:undefined,rankingChunks:undefined,...range,snippet:range.text?byteSlice(d.text.slice(Math.max(range.start,c.start-80),range.end),600):'仅名称可检索',score:r.score,channels:r.channels,reranked,contentTruncated:range.more,chunk:c,ranges:[{start:range.start,end:range.end,line:range.line}]})
      if(args.question && items.length>=offset+limit)break
    }
    const files=[...new Set(items.filter(i=>i.chunk).map(i=>i.path))]
    for(let i=0;i<files.length;i+=8) {
      const valid=await Promise.all(files.slice(i,i+8).map(file=>verifyDocument(b,file,currentDocs.get(file).revision)))
      if(valid.includes(false))throw fail('FILE_CHANGED','来源在检索期间改变，请重新检索')
    }
    const finalBinding=await assertCurrent(b,config.revision,signal)
    if(association && finalBinding.fileCatalog?.revision!==b.fileCatalog?.revision)throw fail('SETTINGS_CHANGED','分类已改变，请重新检索')
    timings.verifyAndResultsMs=performance.now()-verifyStarted;timings.totalMs=performance.now()-searchStarted
    const covered=catalog.records.filter(r=>r.slot!=null).length,chunkCount=catalog.records.length+records.length
    const semanticUsed=Boolean(vectors.vector&&result.semantic>0)
    const steps=[mode==='exact'?'全文精确匹配':`全文检索（${sourceDocs.length} 份可读资料，子串匹配 + BM25，词面候选 ${result.lexical}）`]
    if(semanticUsed)steps.push(`向量检索（${embedding.model}，语义候选 ${result.semantic}）`)
    else if(canVector)steps.push(`向量未参与召回（${covered===0?'当前范围没有可用向量索引':warning?'服务或索引异常':'未获得可用查询向量'}），使用全文结果`)
    if(result.crossRounds&&semanticUsed)steps.push(`一轮交叉补充（向量→章节内全文 ${result.crossFulltext||0} 条，全文→文档内向量 ${result.crossSemantic||0} 条）`)
    if(mode==='hybrid'&&semanticUsed)steps.push('RRF 排名融合')
    steps.push('按文档与原文范围去重')
    if(reranked)steps.push(`API 重排序（${config.rerank.model}）`)
    steps.push('原文版本校验及章节、相邻上下文扩展')
    if(association)steps.unshift(association.step)
    const retrievalTrace={association:association?.step,requestedMode:mode,embeddingModel:semanticUsed?embedding.model:null,fulltext:true,semantic:semanticUsed,crossRounds:result.crossRounds,reranked,steps,warning,timings,transport:result.transport,scan:data.scanMetrics}
    const history=traces.get(b.key)||[];history.push({at:now(),...retrievalTrace,cache:result.cache});traces.set(b.key,history.slice(-10))
    return {cache:{...result.cache,queryRequestMerged:Boolean(vectors.requestMerged),manifest:{...manifestMetrics,...manifests.stats()}},retrievalTrace,retrievalDisclosure:retrievalDisclosure(retrievalTrace,b.preferences?.showRetrievalProcess!==false),items:args.question?items.slice(offset,offset+limit):items,total,offset,limit,...(args.question?{}:{nextOffset,totalIsCandidateCount:true}),mode:canVector&&!vectors.vector?'fulltext':mode,crossRounds:result.crossRounds,warning,
      coverageNote:`${association ? association.step+'内 '+association.paths.size+' 份原件；' : ''}全文覆盖 ${sourceDocs.length} 份资料、${chunkCount} 个片段；其中 ${covered} 个片段已向量化；仅名称 ${data.nameOnly} 份；读取失败 ${data.errors.length} 份。${warning}`,
      coverage:{documents:sourceDocs.length,chunks:chunkCount,vectors:covered,nameOnly:data.nameOnly,errors:data.errors.length},more:args.question?ranked.length>items.length:nextOffset<total}
  }
  async function reconcile(b) {
    await ensureStorage(b)
    let config=await configuration(b)
    const raw=await readJson(path.join(directory(b),'active.json'),null).catch(e=>{if(e.code==='STATE_CORRUPT')return null;throw e})
    let compatible=true,from=null
    if(raw){
      const validKey=/^[a-f0-9]{32}$/.test(raw.key||'')
      const old=validKey?await readJson(await safePath(b.root,path.relative(b.root,path.join(directory(b),raw.key,'manifest.json')).replaceAll('\\','/'),{missing:true}),null).catch(()=>({})):{}
      compatible=Boolean(validKey&&raw.embedding&&raw.key===modelKey(raw.embedding)&&(old?.format===1||(!old&&raw.dimension===0))&&(raw.chunkVersion==null||raw.chunkVersion===CHUNK_VERSION)&&(raw.format==null||raw.format===1))
      if(!compatible)from=raw.key
    }
    const target=await manifestOf(b,config.embedding)
    if(target.manifest.corrupt){from=modelKey(config.embedding);compatible=false}
    // A compatible manifest alone is not enough: missing/truncated vector
    // shards must not be counted as reusable inputs after an update.
    if(config.enabled && !target.manifest.corrupt && target.manifest.nextSlot>0){
      const {nextSlot,dimension}=target.manifest
      for(let slot=0;slot<nextSlot;slot+=4096){
        const file=path.join(target.dir,'vectors-'+(slot/4096)+'.bin')
        const info=await lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e;return null})
        if(!dimension || !info?.isFile() || info.size<Math.min(4096,nextSlot-slot)*dimension*4){from=modelKey(config.embedding);compatible=false;break}
      }
    }
    if(config.enabled && from&&config.upgradeFrom!==from){
      if(running?.key===b.key){running.controller.abort();await running.promise}
      await locked(configFile(b),async()=>{
        const next=await configuration(b)
        if(next.revision!==config.revision)throw fail('CONFLICT','检索设置已改变，请重试升级')
        next.embedding.generation=hash('upgrade:'+from+':'+now()).slice(0,16);next.upgradeFrom=from;next.revision++
        const previous=await readJson(path.join(directory(b),'progress.json'),{})
        await atomicJson(configFile(b),next);await atomicJson(path.join(directory(b),'progress.json'),previous.state==='paused'?{state:'paused',code:previous.code}:{state:'waiting'});config=next
      })
    }
    const active=await activeOf(b),requiresBuild=config.enabled&&(!active||active.key!==modelKey(config.embedding))
    if(requiresBuild && running?.key!==b.key)await start(b)
    const progress=running?.key===b.key?job:await readJson(path.join(directory(b),'progress.json'),{})
    return {format:1,chunkVersion:CHUNK_VERSION,modelFingerprint:modelKey(config.embedding),activeGeneration:active?.key||null,compatible,requiresBuild,state:requiresBuild?(progress.state||'waiting'):config.enabled?'current':'disabled',storagePath:directory(b),fallback:compatible&&active?'compatible-active-index':'current-source-fulltext'}
  }
  const timer=setInterval(()=>void automatic().catch(()=>{}),30000);timer.unref?.()
  return {
    async purgePolicy(b,scoped=false) {
      if(!scoped){policyPurging=true;try{for(const profile of getProfiles())await scope.run(profile,()=>this.purgePolicy(b,true))}finally{policyPurging=false}return}
      b=await decorate(b)
      try {
        const previous = await readJson(path.join(directory(b),'progress.json'), {})
        if (running?.key === b.key) { running.controller.abort(); await running.promise }
        for (const q of queries) q.abort()
        ranking.dispose(); ranking = createRankingPool()
        // Older manifests do not record every vector's source. Reclaim every
        // generation rather than leave untraceable excluded vectors on disk.
        await ensureStorage(b)
        await locked(path.join(directory(b), 'build.lock'), async () => {
          const rows = await readdir(directory(b), { withFileTypes: true })
          for (const row of rows) if (/^[a-f0-9]{32}$/.test(row.name) || ['active.json','progress.json'].includes(row.name)) {
            const target = await safePath(b.root,path.relative(b.root,path.join(directory(b),row.name)).replaceAll('\\','/'))
            await rm(target, { recursive: row.isDirectory(), force: true })
          }
        })
        const config = await configuration(b)
        await atomicJson(path.join(directory(b), 'progress.json'), { state: previous.state === 'paused' ? 'paused' : config.enabled ? 'waiting' : 'disabled', ...(previous.state === 'paused' ? { code: previous.code } : {}) })
        cache.clear(); manifests.clear(); statusSnapshots.clear(); traces.clear(); pendingVectors.clear(); invalidateComputations(); dirty = true
      } finally { due.clear() }
    },
    async expand(b,args){
      b=await decorate(b)
      if(!visible(b,args.path))throw fail('PRIVATE_HIDDEN','资料不可见')
      const data=await documents(b,false,null,{path:args.path}), d=data.documents.find(x=>x.path===args.path)
      if(!d)throw fail('NOT_FOUND','来源不存在或不是可读取文本')
      if(args.revision!==d.revision || !(await verifyDocument(b,d.path,d.revision)))throw fail('FILE_CHANGED','来源已改变，请重新检索')
      const at=Math.max(0,Number(args.start)||0),c=d.chunks.find(x=>x.end>at)||d.chunks.at(-1)
      if(!c)return {path:d.path,text:'',more:false}
      const range=expandRange(d.text,c);await assertCurrent(b,null)
      return {path:d.path,title:d.title,revision:d.revision,...range,nextStart:range.end<d.text.length?range.end:null,previousStart:range.start>0?Math.max(0,range.start-2000):null}
    },
    async reconcile(b) {
      const profiles=getProfiles()
      if(profiles.length===1)return reconcile(await decorate(b))
      // Check both independent stores, but never rebuild a shared store twice.
      const reports={},seen=new Set()
      for(const profile of profiles)await scope.run(profile,async()=>{
        const current=await decorate(b), dir=directory(current)
        if(seen.has(dir) || !(await configuration(current)).enabled)return
        seen.add(dir);reports[profile]=await reconcile(current)
      })
      const rows=Object.values(reports)
      const primary=rows.find(r=>r.requiresBuild&&['failed','paused'].includes(r.state))??rows.find(r=>r.requiresBuild)??rows[0]
      return {...(primary??{format:1,chunkVersion:CHUNK_VERSION,requiresBuild:false,state:'disabled'}),profiles:reports}
    },
    async search(b,args,association=null){
      b=await decorate(b)
      if(stopped)throw fail('CANCELED','检索已关闭')
      if(policyPurging)throw fail('SETTINGS_CHANGED','索引排除策略正在更新，请稍后重试')
      // Admit before catalog loading or API calls, not after each caller has
      // already materialized a large request and reached the ranking queue.
      if(activeQueries>=maxConcurrentQueries)throw fail('SEARCH_BUSY','并发检索已达工作预算，请稍后重试')
      const controller = new AbortController(); queries.add(controller)
      const input = { ...args, signal: args.signal ? AbortSignal.any([args.signal, controller.signal]) : controller.signal }
      activeQueries++;try{return await (resources ? resources.foreground(() => search(b,input,association)) : search(b,input,association))}finally{activeQueries--;queries.delete(controller)}
    },automatic,
    async dispatch(b,args,caller) {
      b=await decorate(b)
      if(caller)throw fail('ADMIN_ONLY','检索服务配置与任务管理仅可在设置页操作')
      await ensureStorage(b)
      if(args.op==='retrieval.trace')return {traces:traces.get(b.key)||[]}
      if(args.op==='retrieval.get')return status(b,args.lightweight===true)
      if(['retrieval.save','retrieval.save-key','retrieval.save-rerank','retrieval.test','retrieval.import'].includes(args.op))return stageConfig(b,args)
      if(args.op==='retrieval.pause'){if(running?.key===b.key){running.controller.abort();await running.promise}const paused={...await readJson(path.join(directory(b),'progress.json'),{}),state:'paused',code:undefined};await atomicJson(path.join(directory(b),'progress.json'),paused);return {paused:true}}
      if(args.op==='retrieval.resume'||args.op==='retrieval.retry') {await atomicJson(path.join(directory(b),'progress.json'),{state:'waiting'});return start(b,true)}
      if(args.op==='retrieval.rebuild') {
        if(!(await configuration(b)).enabled)throw fail('API_CONFIG','请先启用向量检索')
        if(running?.key===b.key){running.controller.abort();await running.promise}
        // Preserve the old active generation until the replacement is ready.
        const config=await configuration(b);config.embedding.generation=hash(String(now())).slice(0,16);config.revision++
        await atomicJson(configFile(b),config);return start(b,true)
      }
      if(args.op==='retrieval.clean') {
        if(running||activeQueries)throw fail('TASK_RUNNING','构建或检索进行中，请稍后清理')
        const removed=await collectOld(b)
        return {removedGenerations:removed,note:'活动索引内废弃向量可通过重建后再次清理回收'}
      }
      throw fail('BAD_OPERATION','未知检索操作')
    },
    invalidate({preserveSources=false}={}){dirty=true;due.clear();if(!preserveSources)cache.clear();manifests.clear();statusSnapshots.clear();traces.clear();invalidateComputations()},
    dispose(){stopped=true;clearInterval(timer);clearTimeout(sourceTimer);clearTimeout(sourceBuildTimer);watcher?.close();running?.controller.abort();ranking.dispose();rankingCatalog=null;cache.clear();manifests.clear();pendingVectors.clear();statusSnapshots.clear();traces.clear()},
  }
}
