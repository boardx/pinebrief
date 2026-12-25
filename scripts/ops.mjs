import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {prepare} from './campaign.mjs'
import {founderHealth} from './founder-health.mjs'
import {socialHealth} from './social-health.mjs'

const origin='https://pinebrief.boardx.us'
const key=existsSync('.local/runtime.json')?JSON.parse(readFileSync('.local/runtime.json','utf8')).OPS_KEY:undefined
async function get(path,secret=false){
  const host=secret?'https://pinebrief-grants.boardx.workers.dev':origin
  const res=await fetch(host+path,{headers:secret?{Authorization:'Bearer '+key}:{},redirect:'error',signal:AbortSignal.timeout(18000)})
  if(!res.ok)throw new Error('HTTP '+res.status+' for '+path)
  return res
}
async function probe(){
  const result=key?await (await get('/api/ops',true)).json():{status:await (await get('/api/health')).json()}
  const {status,metrics=[],payments}=result
  const issues=[]
  // The initial import fills details in bounded batches. Give it two hours.
  const warming=Date.now()<Date.parse('2026-12-24T05:02:47Z')&&status.details<0.8*status.total
  const sitemap=await (await get('/sitemap.xml')).text()
  const pages=(sitemap.match(/<loc>/g)||[]).length
  const topics=(sitemap.match(/\/funding\//g)||[]).length
  if(!status.ok || !status.total || status.source!=='live' || status.stale || status.failures>1)issues.push('check source synchronization')
  if(!status.ai || status.aiErrorsToday>=5)issues.push('AI degraded')
  if(status.detailFailures>=6 || (!warming && status.total>0 && status.details/status.total<0.80))issues.push('detail backlog')
  if(!sitemap.includes('/grants/'))issues.push('sitemap missing opportunities')
  const founders=await founderHealth(origin)
  issues.push(...founders.issues)
  if(!key)issues.push('ops key unavailable')
  if(key && status.details>0 && result.indexed<0.8*status.details)issues.push('vector indexing backlog')
  if(key && payments!==true)issues.push('production checkout configuration unavailable')
  if(payments && result.settlement?.status!=='ok')issues.push('Stripe reconciliation incomplete')
  if(!result.founderSales||result.founderSales.failures||result.founderSales.stale)issues.push('founder payment reconciliation incomplete')
  const socialDraft=await prepare(origin,status)
  const social=await socialHealth()
  if(!social.ok)issues.push('brand account: '+social.error)
  if(socialDraft!=='paused'&&!sitemap.includes('/compare/great-lakes'))issues.push('comparison missing from sitemap')
  const today=new Date().toISOString().slice(0,10)
  const from=new Date(Date.now()-7*86400000).toISOString().slice(0,10)
  // Brand traffic started after the launch checks. Keep a separate window
  // including today, without counting setup traffic in the weekly baseline.
  const start=[new Date(Date.now()-6*86400000).toISOString().slice(0,10),'2026-12-24'].sort().at(-1)
  const stages=['compare','activated','monitor_limit','first_checkout','first_entitlement']
  social.funnel=Array.isArray(result.metrics)?{
    fromUTC:start,throughUTC:today,includesPartialDay:true,
    ...Object.fromEntries(stages.map(stage=>[stage,metrics.filter(m=>
      m.kind===stage+'_fediverse' && m.day>=start && m.day<=today).reduce((sum,m)=>sum+m.n,0)]))
  }:null
  const events={}
  for(const {day,kind,n} of metrics){
    if(day>'2026-12-24'&&day>=from&&day<today)events[kind]=(events[kind]||0)+n
  }
  const report={at:new Date().toISOString(),founders,status,initialIndexing:warming,indexed:result.indexed,socialDraft,social,founderSales:result.founderSales,settlement:result.settlement,checkoutConfigured:payments??null,issues,pages,topics,fromUTC:from,untilUTCExclusive:today,events}
  mkdirSync('.local/ops',{recursive:true})
  writeFileSync('.local/ops/'+today+'.json',JSON.stringify({...report,metrics},null,2),{mode:0o600})
  console.log(JSON.stringify(report,null,2))
  if(issues.length)process.exitCode=1
}
for(let attempt=0;attempt<3;attempt++){
  try{await probe();break}
  catch(e){
    if(attempt===2){console.error(e.message);process.exitCode=1;break}
    await delay(2500*(1+attempt))
  }
}
