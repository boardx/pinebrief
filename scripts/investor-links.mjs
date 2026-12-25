import {readFileSync, readdirSync, writeFileSync, mkdirSync, renameSync} from 'node:fs'
import {get} from 'node:https'
import {lookup} from 'node:dns'
import {BlockList, isIP} from 'node:net'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const directory=root+'research/investors/'
const out=root+'.local/ops/investor-links.json'
const now=new Date()
const batch=process.argv.includes('--batch') ? Math.floor(now.getTime()/86400000)%7 : null
const links=new Map()

// Country pages and team bios often repeat in several fields. Fragments do
// not change the HTTP resource. Keep the associated IDs and roles for review.
for(const file of readdirSync(directory).filter(f=>f.endsWith('.json')).sort()){
  for(const row of JSON.parse(readFileSync(directory+file,'utf8'))){
    function add(raw,role){
      const u=new URL(raw)
      u.hash=''
      if(!publicURL(u))throw Error('Unexpected URL for '+row.id+' '+role)
      if(!links.has(u.href))links.set(u.href,new Set())
      links.get(u.href).add(row.id+'/'+role)
    }
    add(row.source,'source')
    add(row.route,'route')
    for(const u of row.evidence??[])add(u,'evidence')
    if(row.check?.url)add(row.check.url,'check')
    for(const person of row.people??[])add(person.url,'person')
  }
}
function publicURL(u){
  return u.protocol==='https:' && !u.port && !u.username && !u.password &&
    /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) && !isIP(u.hostname) &&
    !/\.(localhost|internal|local|lan|test|invalid|example|onion|arpa)$/i.test(u.hostname)
}
const privateRanges=new BlockList()
for (const range of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']){
  const [ip,bits]=range.split('/')
  privateRanges.addSubnet(ip,Number(bits))
}
// Validate the resolved address used by the actual connection on each hop.
function resolvePublic(hostname, options, done){
  lookup(hostname,{...options,all:true},(err,all)=>{
    if(err)return done(err)
    const safe=all.filter(({address,family})=>family===4 ? !privateRanges.check(address) :
      /^[23][0-9a-f]{3}:/i.test(address)&& !/^200[12]:|^2001:db8:/i.test(address))
    if(!safe.length)return done(Object.assign(Error('Blocked address'),{code:'NONPUBLIC'}))
    if(options.all)return done(null,safe)
    done(null,safe[0].address,safe[0].family)
  })
}
// Only read the response headers. No cookies, authorization, proxy credentials,
// referrers, retries or automatic redirects. The timeout covers all hops.
function headers(url,signal){
  return new Promise((resolve,reject)=>{
    const req=get(url,{agent:false,lookup:resolvePublic,signal,headers:{
      'User-Agent':'Pinebrief-LinkCheck/1.0 (+https://pinebrief.boardx.us/)',
      Accept:'text/html,application/pdf,*/*;q=0.5'
    }},response=>{
      resolve({status:response.statusCode,location:response.headers.location})
      response.destroy()
    })
    req.once('error',reject)
  })
}
async function inspect(url){
  const signal=AbortSignal.timeout(9500)
  const visited=new Set()
  const result={url,refs:[...links.get(url)],status:null,redirects:0}
  let current=new URL(url)
  const finish=(state,reason)=>({...result,state,...(reason?{reason}:{})})
  try{
    for(;;){
      if(visited.has(current.href))return finish('redirect_loop')
      visited.add(current.href)
      result.status=null
      const {status,location}=await headers(current,signal)
      result.status=status
      if(status>=200&&status<300)return finish('ok')
      if(status===404)return finish('not_found')
      if(status===410)return finish('gone')
      if([401,403,451].includes(status))return finish('denied')
      if(status===429)return finish('rate_limited')
      if(status>=500)return finish('server_error')
      if(![301,302,303,307,308].includes(status))return finish('http_error')
      if(!location||!URL.canParse(location,current))return finish('bad_redirect')
      if(result.redirects>=4)return finish('redirect_limit')
      const next=new URL(location,current)
      next.hash=''
      if(!publicURL(next))return finish('blocked_redirect')
      if(/\/(login|sign-?in|oauth2?|authorize)(\/|$)/i.test(next.pathname))return finish('login')
      current=next
      result.redirects++
    }
  }catch(e){
    return finish(signal.aborted?'timeout':e.code==='NONPUBLIC'?'blocked_address':'network',e.code??'unknown')
  }
}
function bucket(url){
  let h=0
  for(const ch of url)h=(h*31+ch.charCodeAt(0))>>>0
  return h%7
}
const grouped=new Map()
for(const url of [...links.keys()].sort()){
  if(batch!==null&&bucket(url)!==batch)continue
  const host=new URL(url).hostname
  if(!grouped.has(host))grouped.set(host,[])
  grouped.get(host).push(url)
}
const results=[]
const jobs=[...grouped.values()]
await Promise.all(Array.from({length:5},async()=>{
  // Keep one request per original host in flight at most.
  for(let group; (group=jobs.shift());){
    for(const url of group)results.push(await inspect(url))
  }
}))
results.sort((a,b)=>a.url.localeCompare(b.url))
const counts={}
for(const r of results)counts[r.state]=(counts[r.state]??0)+1
const summary={at:now.toISOString(),batch,total:links.size,checked:results.length,counts}
mkdirSync(root+'.local/ops',{recursive:true})
const temp=out+'.'+process.pid+'.tmp'
writeFileSync(temp,JSON.stringify({...summary,results},null,2)+'\n',{mode:0o600})
renameSync(temp,out)
console.log(JSON.stringify(summary))
for(const r of results)if(r.state==='not_found'||r.state==='gone')console.log(r.status,r.url)
if((counts.network??0)+(counts.timeout??0)===results.length&&results.length>0)process.exitCode=1
