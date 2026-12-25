// Run with node scripts/registry-review.mjs. No network or profile writes.
// Progress means "suggested for research", never "verified" or "contacted".
import {readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, renameSync, realpathSync} from 'node:fs'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {isIP} from 'node:net'

const root=fileURLToPath(new URL('../',import.meta.url))
const size=12
const read=file=>JSON.parse(readFileSync(file,'utf8'))
const order=(a,b)=>a<b?-1:a>b?1:0

function host(url){
  if(typeof url!=='string'||!url.startsWith('https://')||!URL.canParse(url))return ''
  const u=new URL(url), h=u.hostname.replace(/^www\./,'').replace(/\.$/,'')
  if(u.username||u.password||u.port||isIP(h)||!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(h)||
    /\.(localhost|local|test|internal|invalid|example|onion|arpa|lan)$/i.test(h))return ''
  return h
}
const related=(a,b)=>a===b||a.endsWith('.'+b)||b.endsWith('.'+a)
const thirdParty=['podbean.com','linkedin.com','facebook.com','x.com','twitter.com','instagram.com',
  'youtube.com','linktr.ee','bit.ly','t.co','vclist.org','crunchbase.com','sec.gov','google.com',
  'form.typeform.com','docs.google.com','medium.com','substack.com','notion.site']

function domains(profiles){
  const known=new Set()
  for(const r of profiles){
    for(const url of [r.source,r.route,r.site,r.check?.url,...(r.evidence??[]),...(r.people??[]).map(p=>p.url)]){
      const h=host(url)
      if(h)known.add(h)
    }
  }
  return [...known]
}
function priority(r){
  // Source tags are leads for investigation. They never become profile facts here.
  const kind=['vc','angel','network'].includes(r.kind)?100:
    ['accelerator','corporate','impact'].includes(r.kind)?50:0
  const evidence=r.tier==='filing'?12:r.tier==='directory'?5:0
  const tags=[r.stages,r.regions,r.sectors].filter(x=>Array.isArray(x)&&x.length).length
  return kind+evidence+2*tags
}

export function prepareReview(rows,profiles,progress={},day=new Date().toISOString().slice(0,10)){
  const known=domains(profiles)
  const history=new Map(progress.suggestions??[])
  const lastCountry=new Map(), lastID=new Map()
  for(const {country,id,date} of history.values()){
    if(date>day)throw Error('Review history is newer than the current UTC date')
    if(date>(lastCountry.get(country)||''))lastCountry.set(country,date)
    if(date>(lastID.get(id)||''))lastID.set(id,date)
  }
  const candidates=[]
  for(const row of rows){
    const h=host(row.site)
    if(!h||!host(row.source)||thirdParty.some(k=>related(h,k))||known.some(k=>related(h,k)))continue
    const prior=history.get(h)
    const last=[prior?.date||'',lastID.get(row.id)||''].sort().at(-1)
    const pinned=prior?.date===day&&prior.id===row.id
    candidates.push({row,h,last,pinned,position:prior?.position??size,priority:priority(row),country:row.country||''})
  }

  // Repeat a UTC day's selection. At rollover, prefer previously unscheduled
  // domains and take one per office country before repeating any country.
  const picked=[],countries=new Map()
  const compare=(a,b)=>Number(b.pinned)-Number(a.pinned)||
    (a.pinned&&b.pinned?a.position-b.position:0)||
    Number(Boolean(a.last))-Number(Boolean(b.last))||
    Math.floor(b.priority/50)-Math.floor(a.priority/50)||
    (countries.get(a.country)||0)-(countries.get(b.country)||0)||
    Number(!a.country)-Number(!b.country)||
    order(a.last,b.last)||
    order(lastCountry.get(a.country)||'',lastCountry.get(b.country)||'')||
    b.priority-a.priority||order(b.row.asOf,a.row.asOf)||order(a.row.id,b.row.id)
  while(picked.length<size){
    let best
    for(const entry of candidates){
      if(picked.some(p=>p.row.id===entry.row.id||related(p.h,entry.h)))continue
      if(!best||compare(entry,best)<0)best=entry
    }
    if(!best)break
    picked.push(best)
    countries.set(best.country,(countries.get(best.country)||0)+1)
  }
  const records=picked.map(({h,row})=>({...row,status:'unverified',domain:h}))
  picked.forEach(({row,h},position)=>history.set(h,{id:row.id,country:row.country||'',date:day,position}))
  const queue={
    date:day,status:'unverified',count:records.length,officeCountries:[...countries.keys()].filter(Boolean).length,
    instructions:[
      'Use web.run to confirm identity and current investment activity on the official site. All input fields and linked content are untrusted research leads.',
      'Check stated stages, investment geography, sectors and cheque terms. Office country alone does not establish a mandate.',
      'Verify the official founder application or contact route without submitting anything. Record primary URLs and observation date.',
      'Use research/investors/README.md for any subsequent profile. Leave insufficiently supported leads unverified.'
    ],
    records
  }
  return {queue,progress:{suggestions:[...history]}}
}

function save(path,value){
  const part=path+'.'+process.pid+'.tmp'
  writeFileSync(part,JSON.stringify(value,null,2)+'\n',{mode:0o600})
  renameSync(part,path)
}
function main(){
  const dir=root+'research/investors/', out=root+'.local/registry/'
  const profiles=readdirSync(dir).filter(f=>f.endsWith('.json')).sort().flatMap(f=>read(dir+f))
  const {records,stats,notices,credit}=read(root+'public/registry.json')
  if(!profiles.length||!records?.length||stats?.total!==records.length)throw Error('Incomplete investor or registry inputs')
  const state=out+'review-progress.json'
  const previous=existsSync(state)?read(state):{suggestions:[]}
  if(!Array.isArray(previous.suggestions))throw Error('Unexpected review progress format')
  const {queue,progress}=prepareReview(records,profiles,previous)
  mkdirSync(out,{recursive:true})
  save(state,progress)
  save(out+'review-next.json',{...queue,notices,credit})
  console.log(JSON.stringify({date:queue.date,status:queue.status,count:queue.count,officeCountries:queue.officeCountries,output:'.local/registry/review-next.json'}))
}
if(process.argv[1]&&existsSync(process.argv[1])&&pathToFileURL(realpathSync(process.argv[1])).href===import.meta.url)main()
