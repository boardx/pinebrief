import {gzipSync} from 'node:zlib'
import {readdirSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {isIP} from 'node:net'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'

const sources='research/registry/'
const fields=['id','name','country','kind','authority','ref','source','asOf','basis','site']
const tags=['regions','stages','sectors']
const kinds=new Set('vc pe private angel network corporate impact accelerator debt family'.split(' '))
const today=new Date().toISOString().slice(0,10)
const norm=s=>s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').replace(/&/g,' and ').replace(/[^\p{Letter}\p{Number}]+/gu,' ').trim()
const brand=n=>norm(n).replace(/(?: (?:l l c|l l p|s a|s l|l p|limited|ltd|plc|incorporated|inc|corp|company|co|pte|llc|llp|lp|gmbh|bv|sarl|sas|ag|ab|sa|pvt|pty|b v|kg|srl|spa))+$/g,'').replaceAll(' ','')
const countBy=(list,get)=>Object.fromEntries([...new Set(list.map(get))].sort().map(k=>[k,list.filter(r=>get(r)===k).length]))
function domain(s){
  const u=new URL(s)
  assert(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[a-z0-9.-]+\.[a-z]+$/i.test(u.hostname)&&!isIP(u.hostname)&&!u.hostname.endsWith('.local'),s)
  return u.hostname.replace(/^www\./,'')
}
function check(r){
  assert(Object.keys(r).every(k=>fields.includes(k)||tags.includes(k)),r.id)
  for(const k of fields)assert(typeof r[k]==='string'&&(r[k].trim()||['country','site'].includes(k))&&!/[\u0000-\u001f\u007f]/.test(r[k]),r.id+' '+k)
  assert(/^[a-z0-9-]+$/.test(r.id)&&/^(?:[A-Z]{2})?$/.test(r.country)&&kinds.has(r.kind),r.id)
  assert(/^\d{4}-\d\d-\d\d$/.test(r.asOf)&&r.asOf<=today&&new Date(r.asOf).toISOString().slice(0,10)===r.asOf,r.id)
  domain(r.source)
  if(r.site)domain(r.site)
  for(const k of tags)if(k in r)assert(Array.isArray(r[k])&&r[k].every(v=>typeof v==='string'&&v.length<100))
}
export function evidence(authority){
  if(['Companies House','Taiwan MOEA'].includes(authority))return 'classification'
  if(/^(SEC IAPD|Japan FSA|AMF France|CNMV|ESMA Registers|OJK Indonesia|business.gov.au )/.test(authority))return 'filing'
  return 'directory'
}
export function assemble(inputs){
  const records=[],omitted=[],ids=new Set(),refs=new Set(),names=new Map(),short=new Map(),sites=new Map()
  for(const r of inputs){
    check(r)
    const ref=r.authority+'/'+r.ref
    assert(!ids.has(r.id)&&!refs.has(ref),'duplicate primary key '+r.id)
    refs.add(ref);ids.add(r.id)
    const exact=norm(r.name).replaceAll(' ','')
    const base=brand(r.name),host=r.site&&domain(r.site)
    // Keep separate legal entities in one register even if their names or homepages coincide.
    // Suppress possible cross-source aliases instead of attributing one firm's evidence to another.
    const candidates=[...names.get(exact)||[],...base.length>=4&&short.get(base)||[]]
    let dupe=candidates.find(p=>p.authority!==r.authority&&(!p.country||!r.country||r.country===p.country||r.authority==='VC List'||norm(p.name)===norm(r.name)))
    if(!dupe&&r.authority==='VC List'&&host){
      dupe=sites.get(host)||[...sites].find(([h])=>h.endsWith('.'+host)||host.endsWith('.'+h))?.[1]
    }
    if(dupe){omitted.push({id:r.id,possibleAlias:dupe.id});continue}
    names.set(exact,[...names.get(exact)||[],r])
    short.set(base,[...short.get(base)||[],r])
    if(host)sites.set(host,r)
    records.push({...r,tier:evidence(r.authority)})
  }
  const stats={total:records.length,offices:new Set(records.map(r=>r.country).filter(Boolean)).size,unknown:records.filter(r=>!r.country).length,
    sites:records.filter(r=>r.site).length,excluded:omitted.length,tiers:countBy(records,r=>r.tier),kinds:countBy(records,r=>r.kind),sources:countBy(records,r=>r.authority)}
  return {records,stats,omitted}
}
export function build(){
  const files=readdirSync(sources).filter(f=>f.endsWith('.json')).sort()
  const order=['sec.json','eu.json','uk.json',...files.filter(f=>!['sec.json','eu.json','uk.json','vclist.json'].includes(f)),'vclist.json']
  const input=order.flatMap(f=>JSON.parse(readFileSync(sources+f,'utf8')))
  const {records,stats,omitted}=assemble(input)
  assert(stats.tiers.filing+stats.tiers.classification>=10000,'Investigate source coverage change before updating the published snapshot')
  const credit='Adapted, filtered and deduplicated from VC List https://vclist.org/data/ under https://creativecommons.org/licenses/by/4.0/'
  const notices='Source and licence notices https://pinebrief.boardx.us/network-sources/ · Public originals free from regulators · No endorsement'
  const json=JSON.stringify({stats,notices,credit,records})
  writeFileSync('public/registry.json',json)
  writeFileSync('public/registry.bin',gzipSync(json,{level:9}))
  writeFileSync('public/registry-meta.json',JSON.stringify(stats))
  mkdirSync('.local/registry',{recursive:true})
  writeFileSync('.local/registry/possible-aliases.json',JSON.stringify(omitted,null,2))
  const columns=['tier',...fields,...tags,'attribution']
  const csvCell=x=>'"'+String(x??'').replace(/^(\s*[=+\-@＝＋－＠])/u,"'$1").replaceAll('"','""')+'"'
  const csv=records.map(r=>columns.map(k=>csvCell(k==='attribution'?r.authority==='VC List'?credit:notices:Array.isArray(r[k])?r[k].join(' | '):r[k])).join(','))
  writeFileSync('.local/global-investors.csv','\uFEFF'+[columns.join(','),...csv].join('\r\n')+'\r\n')
  console.log(stats)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)build()
