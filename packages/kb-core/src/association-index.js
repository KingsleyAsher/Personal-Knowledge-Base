// A posting is a path in the current, permission-scoped snapshot, never a chunk.
// Keep the broad taxonomy separate from the actual catalog (no metadata writes).
const subjects = new Map([
  ['数学', ['数学分析', '高等代数', '集合与实变函数', '数学分析课笔记', '高等代数笔记', '线性代数', '微积分', '实变函数', '概率论', '数理统计']]
])
const norm = value => String(value ?? '').normalize('NFKC').trim().toLowerCase()
const category = value => norm(value).replaceAll('\\', '/').split('/').map(x => x.trim()).filter(Boolean).join('/')
const subject = value => norm(value).replace(/专业$/, '')
const labels = { tag:'标签', category:'分类', subject:'学科' }
const fields = new Map([['标签','tag'],['分类','category'],['学科','subject'],['专业','subject'],['关联','relatedTo']])
const weak = new Set(['待分类','未分类','任务成品','其他','学习与课程','知识笔记','其他笔记','原件归档'])
const key = (type, value) => type + ':' + (type === 'category' ? category(value) : type === 'subject' ? subject(value) : norm(value))

// Only explicit leading operators and unambiguous list requests change routing.
export function parseScope(args) {
  let query = String(args.query ?? args.q ?? '').trim(), relatedTo = args.relatedTo || ''
  const filters = Object.keys(labels).filter(k => args[k]).map(k => [k, String(args[k])])
  const natural = query.match(/^(?:请)?(?:列出|查找|查看|显示|找出)(?:所有|全部)?([^\s:：]{1,32})专业(?:下|内)?的?(?:所有|全部)?(?:资料|文件)[。？?]?$/u)
  const list = query.match(/^(?:请)?(?:列出|查找|查看|显示|找出)(?:所有|全部)?(标签|分类)(?:为|是)?[“「]?([^\s:：”」]+?)[”」]?(?:下|内)?的(?:所有|全部)?(?:资料|文件)[。？?]?$/u)
  if (natural) { filters.push(['subject',natural[1]]); query = '' }
  else if (list) { filters.push([fields.get(list[1]),list[2]]); query = '' }
  else if (query.endsWith('专业') && subjects.has(subject(query))) { filters.push(['subject',query]); query = '' }
  while (query) {
    const m = query.match(/^(标签|分类|学科|专业|关联)\s*[:：]\s*(?:"([^"]+)"|“([^”]+)”|([^\s"“]+))(?:\s+|$)/u)
    if (!m) {
      // An unfinished quoted path in live search must never become a cloud query.
      if (/^(标签|分类|学科|专业|关联)\s*[:：]/u.test(query)) return {invalid:true}
      break
    }
    const type = fields.get(m[1]), value = m[2] ?? m[3] ?? m[4]
    if (type === 'relatedTo') {
      if (m[4]) { relatedTo = query.slice(query.indexOf(m[4], m[1].length)); query = ''; break }
      relatedTo = value
    } else filters.push([type, value])
    query = query.slice(m[0].length)
  }
  return filters.length || relatedTo ? {filters, relatedTo, query} : null
}

function memberships(file) {
  const parts = category(file.category).split('/').filter(Boolean)
  const entries = new Map()
  const add = (type, value) => { if (norm(value)) entries.set(key(type,value), [type,value]) }
  for (let i = 1; i <= parts.length; i++) add('category', parts.slice(0,i).join('/'))
  for (const tag of file.tags || []) {
    add('tag', tag)
    const named = norm(tag).match(/^(?:学科|专业):(.+)$/)
    if (named || norm(tag).endsWith('专业') || subjects.has(norm(tag))) add('subject', named?.[1] ?? tag)
  }
  for (const part of parts) if (part.endsWith('专业') || subjects.has(part)) add('subject',part)
  for (const [name, courses] of subjects) if (parts.some(p => courses.includes(p))) add('subject', name)
  return entries
}

export function buildAssociations(files) {
  const docs = new Map(), groups = new Map()
  for (const file of files) {
    docs.set(file.path, file)
    for (const group of memberships(file).keys()) {
      if (!groups.has(group)) groups.set(group, new Set())
      groups.get(group).add(file.path)
    }
  }
  function members(type, value) {
    if (type === 'category') value = category(value)
    if (type === 'category' && !value.includes('/') && !groups.has(key(type,value))) {
      // Accept a course name without its full parent path when not a root.
      const matches = new Set()
      for (const [k,paths] of groups) if (k.startsWith('category:') && k.endsWith('/'+value)) {
        for (const p of paths) matches.add(p)
      }
      return matches
    }
    if (type !== 'subject') return groups.get(key(type,value)) ?? new Set()
    const name = subject(value), union = new Set(groups.get(key(type,name)))
    for (const k of [key('tag',name), key('category',name), key('category',name+'专业'), key('category','学习与课程/'+name)]) {
      for (const p of groups.get(k) || []) union.add(p)
    }
    return union
  }
  function select({filters,relatedTo}, edges = []) {
    const sets = filters.map(([type,value]) => members(type,value)).sort((a,b) => a.size-b.size)
    const within = p => sets.every(s => s.has(p))
    if (!relatedTo) {
      const reason = filters.map(([type,value]) => labels[type]+'：'+value).join(' · ')
      return [...(sets[0] ?? docs.keys())].filter(within).map(p => ({file:docs.get(p), reason, score:1}))
    }
    const seed = docs.get(relatedTo), hits = new Map()
    if (!seed) return []
    function add(p, why, weight, direct = false) {
      if (p === relatedTo || !docs.has(p) || !within(p)) return
      const hit = hits.get(p) ?? {file:docs.get(p), reasons:new Set(), score:0, direct:false}
      if (!hit.reasons.has(why)) { hit.reasons.add(why); hit.score += weight }
      hit.direct ||= direct
      hits.set(p,hit)
    }
    for (const {from,to,type} of edges) {
      if (from !== relatedTo && to !== relatedTo) continue
      const outgoing = from === relatedTo
      const why = type === 'manual' ? '手动关联' : type === 'reference' ? (outgoing ? '引用了该文件' : '被该文件引用') : type === 'source' ? (outgoing ? '来源文件' : '以此为来源') : null
      if (why) add(outgoing ? to : from, why, 10, true)
    }
    for (const [type,value] of [...memberships(seed).values()].reverse()) {
      if (weak.has(norm(value))) continue
      const group = members(type,value)
      const weight = (type === 'subject' ? 0.25 : 1) / Math.log2(1+group.size)
      for (const p of group) add(p, '同'+labels[type]+'：'+value, weight)
    }
    return [...hits.values()].sort((a,b) => Number(b.direct)-Number(a.direct) || b.score-a.score || a.file.path.localeCompare(b.file.path))
      .map(({file,reasons,score}) => ({file,reason:[...reasons].slice(0,4).join(' · '),score}))
  }
  return {select, has:path => docs.has(path)}
}
