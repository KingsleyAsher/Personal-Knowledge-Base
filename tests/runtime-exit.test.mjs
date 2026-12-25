import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises'
import {createCore} from '../packages/kb-core/index.js'
import {connectRuntime} from '../packages/kb-service/runtime.js'
import {connectService} from '../packages/kb-service/client.js'
import {native} from '../packages/kb-service/io.js'

const windowsOnly={skip:process.platform!=='win32',timeout:60000}
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function fixture(prefix){
  const parent=path.resolve('.test-runs');await mkdir(parent,{recursive:true})
  const root=await mkdtemp(path.join(parent,prefix)),library=path.join(root,'library');await mkdir(library)
  const core=createCore({stateDir:path.join(root,'embedded')});await core.bind(library,{confirmInit:true})
  await writeFile(path.join(library,'.desktop-preview.json'),JSON.stringify({schemaVersion:1,synthetic:true}))
  return {root,library,core}
}
async function stopped(python,pid,ms){const end=Date.now()+ms;while(Date.now()<end){if(await native(python,'birth',{pid})===null)return true;await pause(100)}return false}

test('the last host-adapter connection leaving stops the service without waiting for idleMs',windowsOnly,async()=>{
  const {root,library,core}=await fixture('exit-')
  const options={library,home:path.join(root,'services'),python:'python',kind:'dsh-adapter',candidateRoot:root}
  const runtime=await connectRuntime(options)
  let peer
  try{
    const dir=runtime.privateDir,{pipe,pid}=JSON.parse(await readFile(path.join(dir,'ready.json'),'utf8'))
    peer=await connectService({pipe,python:'python',credentialFile:path.join(dir,'bootstrap.dpapi.json'),kind:'dsh-adapter'})
    await runtime.close()
    await pause(1500)
    assert.notEqual(await native('python','birth',{pid}),null,'service must stay up while another client is connected')
    const started=Date.now()
    peer.close();peer=null
    assert.equal(await stopped('python',pid,5000),true,'service must exit promptly after its last host-adapter connection closes')
    assert.ok(Date.now()-started<5000)
    assert.equal(JSON.parse(await readFile(path.join(dir,'last-close.json'),'utf8')).clean,true)
  }finally{peer?.close();await runtime.close();core.dispose?.()}
})

test('runtime.close() releases the service when it is the only client',windowsOnly,async()=>{
  const {root,library,core}=await fixture('release-')
  const runtime=await connectRuntime({library,home:path.join(root,'services'),python:'python',kind:'dsh-adapter',candidateRoot:root})
  let pid
  try{
    const dir=runtime.privateDir;pid=JSON.parse(await readFile(path.join(dir,'ready.json'),'utf8')).pid
    const started=Date.now()
    await runtime.close()
    assert.equal(await stopped('python',pid,5000),true,'released service must exit promptly')
    assert.ok(Date.now()-started<5000)
    assert.equal(JSON.parse(await readFile(path.join(dir,'last-close.json'),'utf8')).clean,true)
  }finally{await runtime.close().catch(()=>{});core.dispose?.()}
})
