import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { pathToFileURL } from 'node:url'
const host=process.argv[2]||'src/host/index.js'
const source=await readFile(host,'utf8')
const sections=[['  const parseToolDefs = () => {','  const flowToolDefs = () => {'],['  const flowToolDefs = () => {','  function toolDefs() {'],['  function toolDefs() {','  async function install(tools) {']]
const code=sections.map(([a,z])=>source.slice(source.indexOf(a),source.indexOf(z,source.indexOf(a)))).join('\n')
const definitions=vm.runInNewContext(code+'\ntoolDefs().concat(flowToolDefs(),parseToolDefs())',{})
const tools=definitions.map(({name,description,parameters})=>({name,bytes:Buffer.byteLength(JSON.stringify({name,description,parameters})),descriptionChars:description.length}))
const {knowledgePolicy:hint}=await import(new URL('./knowledge-policy.js',pathToFileURL(host)))
console.log(JSON.stringify({residentHintChars:[...hint].length,residentHintBytes:Buffer.byteLength(hint),unit:'UTF-8 bytes, not tokens',tools,totalToolBytes:tools.reduce((n,t)=>n+t.bytes,0)},null,2))
