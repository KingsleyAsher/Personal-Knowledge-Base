import path from 'node:path'
import {createSafeUpdate} from './safe-update.js'
import {createUpdateChecker,createUpdateDownloader,startAutomaticChecks} from '../../src/host/updates.js'

// Downloading and staging can take minutes on slow mirrors. Run that work as a
// host-owned job so HTTP or browser request timeouts cannot cut the client off
// after the server already prepared an update.
export function createUpdatePreparation(prepare) {
  let job = null
  function start(expectedVersion) {
    if (job && job.expectedVersion !== expectedVersion) {
      if (job.state === 'running') return { busy: true }
      job = null
    }
    if (job && job.state !== 'failed') return { job }
    const next = { expectedVersion, state: 'running' }
    next.promise = (async () => {
      try { return { ok: true, pending: false, ...await prepare(expectedVersion) } }
      catch (error) { return { ok: false, pending: false, code: error?.code || 'UPDATE_PREPARE_FAILED', error: String(error?.message || error) } }
    })()
    next.promise.then(result => { next.state = result.ok ? 'ready' : 'failed'; next.result = result })
    job = next
    return { job: next }
  }
  return {
    async prepare(expectedVersion, { async: asyncMode = false } = {}) {
      const started = start(expectedVersion)
      if (started.busy) return { ok: false, code: 'STATE_BUSY', error: '另一个更新下载正在进行，请稍后重试' }
      const current = started.job
      if (asyncMode) return current.state === 'ready' ? current.result : { ok: true, pending: true, expectedVersion: current.expectedVersion }
      return await current.promise
    },
    prepareStatus(expectedVersion) {
      if (!job) return { ok: false, code: 'UPDATE_PREPARE_IDLE', error: '更新准备状态已失效，请重新检查更新' }
      if (expectedVersion && job.expectedVersion !== expectedVersion) return { ok: false, code: 'UPDATE_PREPARE_CHANGED', error: '准备状态已变化，请重新检查更新' }
      if (job.result) return job.result
      return { ok: true, pending: true, expectedVersion: job.expectedVersion }
    },
  }
}

// Update only the Host package; library identity and engine storage stay untouched.
export function createHostUpdates({ctx,build,profileDir,fetch,packageRoot=path.resolve(import.meta.dirname,'../..'),quiesce,resume,withUpdateLock}) {
  const checker=createUpdateChecker({currentVersion:build.version,...(fetch?{fetch}:{})})
  const profile=ctx.get('profileContext')
  const directory=profile?.dir || profileDir
  const downloader=createUpdateDownloader({checker,cacheDir:directory?path.join(directory,'.kb-plugin-updates'):null,...(fetch?{fetch}:{})})
  const hmr=ctx.get('hmr')
  const activate=typeof hmr?.runExclusive==='function'&&typeof hmr?.reconcileProfile==='function'
    ? ()=>hmr.runExclusive(()=>hmr.reconcileProfile())
    : undefined
  const safe=directory?createSafeUpdate({profileDir:directory,packageRoot,quiesce,resume,withUpdateLock,activate,activeBuild:build}):null
  const supported=()=>Boolean(directory && typeof ctx.get('pluginManager')?.installBundle==='function')
  ctx.effect(()=>startAutomaticChecks(checker),'kb-service: automatic update checks')
  const preparation=createUpdatePreparation(async expectedVersion=>safe.prepare(await downloader.prepare({expectedVersion})))
  return {
    async check(body={}) {return {...await checker.check({force:body.force===true}),installSupported:supported()}},
    install:body=>safe.install(body),
    status:()=>safe.status(),
    async prepare(body={}) {
      if(!supported())return {ok:false,code:'CAPABILITY_UNSUPPORTED',error:'当前宿主不支持插件安装，请手动安装已校验的正式发布包。'}
      return preparation.prepare(body.expectedVersion,{async:body.async===true})
    },
    prepareStatus(body={}) {return preparation.prepareStatus(body.expectedVersion)},
  }
}
