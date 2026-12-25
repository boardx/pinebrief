import { guidePaths, founderGuide } from './founder-guides.ts'
import { founderReport } from './founder-report.ts'
import { selection } from './report-sales.ts'
import { investorDirectory, investorIds, grantEntry, profilePage, founderEvents } from './investors.ts'
import { radar } from './radar.ts'
import { desk } from './desk.ts'
import { liveBillingConfigured, priceCatalog, StripeLookupError, verifyStripeEvent } from './billing.ts'
import { criteria, brief, isId, sourceKey } from './logic.ts'
import { settlementReport } from './settlement.ts'
import { kickoff, consume } from './pipeline.ts'
import { compare } from './compare.ts'
import { clientDraft,notifyIssue } from './delivery.ts'
export { IndexWorkflow } from './pipeline.ts'
import { grantPage, rss, calendar, sitemap, topicPage, topics } from './pages.ts'
export { Radar } from './radar.ts'
export { Desk } from './desk.ts'

declare global {interface Env {OPS_KEY?:string}}

function json(data:unknown,status=200){
  return Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex','Referrer-Policy':'no-referrer'}})
}
const error=(message:string,status=400)=>json({error:message},status)
const key=/^[a-f0-9]{64}$/
async function hash(v:string){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
}
async function body(request:Request):Promise<Record<string,unknown>|null>{
  if(!request.headers.get('content-type')?.startsWith('application/json')||!request.body)return null
  const reader=request.body.getReader()
  const buf=new Uint8Array(8192)
  let n=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    if(n+value.length>buf.length){await reader.cancel();return null}
    buf.set(value,n); n+=value.length
  }
  try{
    const obj=JSON.parse(new TextDecoder().decode(buf.subarray(0,n)))
    return obj && typeof obj==='object' && !Array.isArray(obj) ? obj : null
  }catch{return null}
}

async function handle(req:Request,env:Env,ctx:ExecutionContext){
  const url=new URL(req.url), path=url.pathname, origin=url.origin
  if(path==='/api/stripe/webhook'){
    let event
    try{event=await verifyStripeEvent(req,env)}catch(e){
      return e instanceof StripeLookupError ? error('Retry subscription lookup.',503) : error('Invalid signature.')
    }
    if(event?.report){
      const result=await (await radar(env)).order(event.workspaceId,'status',undefined,false,event.sessionId)
      if('error' in result && result.code!==404)return error('Retry order verification.',503)
    }else if(event){
      await (await desk(env,event.workspaceId)).reconcile(event.sessionId)
      ctx.waitUntil(radar(env).then(agent=>agent.count('stripe_verified_event')))
    }
    return json({received:true})
  }
  if(path==='/' && ['GET','HEAD'].includes(req.method)){
    const target=grantEntry(url)?'/radar/':'/'
    return env.ASSETS.fetch(new Request(new URL(target,origin),req))
  }
  if(path==='/registry.json' && ['GET','HEAD'].includes(req.method)){
    const asset=await env.ASSETS.fetch(new URL('/registry.bin',origin))
    if(!asset.ok||!asset.body)return error('Directory temporarily unavailable',503)
    const headers=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=300',
      'Vary':'Accept-Encoding','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'})
    if(/\bgzip\b/.test(req.headers.get('Accept-Encoding')||'')){
      headers.set('Content-Encoding','gzip')
      return new Response(req.method==='HEAD'?null:asset.body,{headers,encodeBody:'manual'})
    }
    return new Response(req.method==='HEAD'?null:asset.body.pipeThrough(new DecompressionStream('gzip')),{headers})
  }
  if(path==='/api/investors' && req.method==='GET')return investorDirectory()
  if(req.method==='GET' && (path==='/reports/sample'||guidePaths.includes(path))){
    const sample=path==='/reports/sample'
    const html=sample?founderReport(['seedcamp','cocoon-capital'],url.searchParams.get('lang')==='zh',true):founderGuide(path)
    if(!html)return error('Page unavailable',404)
    return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public,max-age=300',
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"}})
  }
  const investor=path.match(/^\/investors\/([a-z0-9-]{1,80})$/)
  if(investor && req.method==='GET')return profilePage(investor[1],url.searchParams.get('lang')==='zh')
  const get=req.method==='GET'
  if(!get && req.method!=='POST')return error('Unsupported method',405)
  if(!get && req.headers.has('origin') && req.headers.get('origin')!==origin)return error('Invalid origin',403)
  const token=req.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
  if(path==='/api/ops' && get){
    if(!env.OPS_KEY||!token||env.OPS_KEY.length!==token.length||!crypto.subtle.timingSafeEqual(new TextEncoder().encode(token),new TextEncoder().encode(env.OPS_KEY))) return error('Unauthorized',401)
    const agent=await radar(env)
    return json({status:await agent.status(),metrics:await agent.stats(),payments:liveBillingConfigured(env),indexed:await agent.vectorCount(),settlement:await settlementReport(env),founderSales:await agent.reportStats()})
  }
  const ip=req.headers.get('CF-Connecting-IP')||'dev'
  if(!(await env.LIMIT.limit({key:ip})).success)return error('Too many requests. Try again in a minute.',429)
  if(!get && path==='/api/founder-order'){
    if(req.headers.get('origin')!==origin)return error('Same-origin request required',403)
    if(!token)return error('Recovery code required',401)
    const input=await body(req)
    const action=input?.action
    if(!input||(action!=='create'&&action!=='download'&&action!=='status'&&action!=='cancel'))return error('Invalid action')
    if(action==='create'&&(!selection(input.ids)||typeof input.zh!=='boolean'))return error('Select 1–10 distinct profiles.')
    if(['create','cancel'].includes(action)&&!(await env.MUTATE.limit({key:ip})).success)return error('Please wait a minute and try again.',429)
    if(!liveBillingConfigured(env))return error('Checkout unavailable',503)
    const result=await (await radar(env)).order(await hash('report-v1/'+token),action,action==='create'?input.ids as string[]:undefined,input.zh===true)
    if('error' in result)return error(result.error,result.code)
    if('html' in result)return new Response(result.html,{headers:{'Content-Type':'text/html; charset=utf-8',
      'Content-Disposition':'attachment; filename="pinebrief-report.html"','Cache-Control':'private, no-store',
      'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex','Referrer-Policy':'no-referrer'}})
    return json(result)
  }
  if(!get && path==='/api/founder-event'){
    if(req.headers.get('origin')!==origin)return error('Same-origin request required',403)
    const action=(await body(req))?.action
    if(typeof action!=='string'||!founderEvents.has(action))return error('Invalid event')
    ctx.waitUntil(radar(env).then(agent=>agent.count('founder_'+action)))
    return new Response(null,{status:204})
  }
  if(get && path==='/robots.txt')return new Response('User-agent: *\nDisallow: /api/\nDisallow: /feeds/\nSitemap: '+origin+'/sitemap.xml\n')
  const link=path.match(/^\/feeds\/([a-f0-9]{64})\/([a-f0-9-]{36})\.(rss|ics)$/)
  if(link && get){
    const stream=await (await desk(env,link[1])).feed(link[2])
    if(!stream)return error('Feed unavailable',404)
    return link[3]==='ics'?calendar(stream.items,stream.name):rss(origin,stream.items,stream.name)
  }
  if(path==='/api/workspace' && !get){
    if(!token || !key.test(token))return error('Workspace key missing',401)
    const input=await body(req)
    if(!input)return error('Invalid request.')
    if(['checkout','discard_checkout','portal','confirm','create','edit'].includes(String(input.action)) && !(await env.MUTATE.limit({key:ip})).success)
      return error('Please wait a minute before changing another monitor or plan.',429)
    const account=await desk(env,await hash(token))
    const result=await account.action(input,origin)
    return json(result,'error' in result?400:200)
  }
  const agent=await radar(env)
  const source=sourceKey(url.searchParams.get('utm_source'))
  const canonical=url.hostname.endsWith('.workers.dev')?'https://pinebrief.boardx.us':origin
  if(get && path==='/compare/great-lakes'){
    const {syncedAt,stale}=await agent.status()
    const items=await Promise.all([agent.get('363737'),agent.get('363753')])
    ctx.waitUntil(agent.count('compare_'+source))
    const solo=liveBillingConfigured(env) && [...priceCatalog(env).values()].some(p=>p.tier==='solo')
    return compare(canonical,items.filter(g=>g!==null),syncedAt,stale,source,solo)
  }
  const draft=path.match(/^\/briefs\/([1-9]\d{0,11})\.eml$/)
  if(get && draft){
    const g=await agent.get(draft[1],true)
    if(!g)return error('Grant unavailable',404)
    ctx.waitUntil(agent.count('draft_download'))
    return clientDraft(g)
  }
  if(get && path==='/api/health')return json(await agent.status())
  if(get && path==='/api/init'){
    if(!url.searchParams.has('refresh'))ctx.waitUntil(agent.count('app_open'))
    return json({status:await agent.status(),...await agent.facets(),topics})
  }
  if(get && path==='/sitemap.xml'){
    const slugs:string[]=[]
    if(!(await agent.status()).stale){
      for(const [slug,category] of Object.entries(topics)){
        if((await agent.search(criteria({category}),1,undefined,1)).total>=5)slugs.push(slug)
      }
    }
    const ready=slugs.includes('natural-resources') && (await Promise.all([agent.get('363737'),agent.get('363753')]))
      .every(g=>g && g.floor && g.ceiling && g.close>=new Date().toISOString().slice(0,10))
    return sitemap(canonical,await agent.ids(),slugs,ready,investorIds,['/network/','/network-sources/','/report/',...guidePaths])
  }
  const topic=path.match(/^\/funding\/([a-z-]+)$/)?.[1]
  if(get && topic && Object.hasOwn(topics,topic)){
    const {items}=await agent.search(criteria({category:topics[topic],sort:'deadline'}),1,undefined,50)
    const {syncedAt,stale}=await agent.status()
    ctx.waitUntil(agent.count('topic_'+topic))
    return topicPage(canonical,topic,items,syncedAt,stale)
  }
  const grant=path.match(/^\/grants\/([1-9]\d{0,11})$/)
  if(grant && get){
    const data=await agent.get(grant[1])
    if(!data)return error('Opportunity no longer listed.',404)
    ctx.waitUntil(agent.count('public_page'))
    return grantPage(canonical,data)
  }
  if(!get && path==='/api/search'){
    const data=await body(req)
    if(!data)return error('Invalid search')
    const ids=Array.isArray(data.ids)?data.ids.filter(isId).slice(0,150):undefined
    const page=Number.isSafeInteger(data.page)?Math.min(600,Math.max(1,Number(data.page))):1
    return json(await agent.search(criteria(data),page,ids))
  }
  const match=path.match(/^\/api\/(grants|insight)\/([1-9]\d{0,11})$/)
  if(match){
    if(match[1]==='insight' && !get && req.headers.get('content-type')==='application/json')return json({note:await agent.insight(match[2])})
    if(match[1]==='grants' && get){
      const item=await agent.get(match[2],true)
      if(!item)return error('This grant has left the current directory.',404)
      if(url.searchParams.get('purpose')!=='campaign')ctx.waitUntil(agent.count('brief_open'))
      return json({...item,brief:brief(item)})
    }
  }
  return error('Not found',404)
}
export default {
  async fetch(req,env,ctx){
    try{return await handle(req,env,ctx)}
    catch(e){
      console.error({event:'request_failed',kind:e instanceof Error?e.name:'unknown'})
      return error('Temporarily unavailable. Please retry.',503)
    }
  },
  async scheduled(_event,env){
    const agent=await radar(env)
    if(liveBillingConfigured(env))await agent.reportStats().catch(()=>console.warn({event:'order_check_failed'}))
    await agent.sync(true)
    const status=await agent.status()
    await notifyIssue(env,status)
    if(!status.stale && !status.failures)await kickoff(env)
  },
  queue:consume
} satisfies ExportedHandler<Env>
