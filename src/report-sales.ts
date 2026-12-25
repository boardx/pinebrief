import {stripeRequest,StripeRequestError} from './billing.ts'
import {investorIds} from './investors.ts'
import {founderReport} from './founder-report.ts'

const total=2900
const base='https://pinebrief.boardx.us/report/'
type State='processing'|'paid'|'expired'|'open'|'reversed'
type Row={id:string,ids:string,zh:number,created:number,sid:string|null,state:State,checked:number,copy:string|null}
type Session={
  id:string,livemode:boolean,client_reference_id:string,mode:string,metadata:{pinebrief_report:string},
  currency:string,amount_total:number,amount_subtotal:number,status:string,payment_status:string,url?:string,
  payment_intent?:{id:string,livemode:boolean,currency:string,status:string,amount_received:number,
    latest_charge?:{id:string,payment_intent:string,status:string,livemode:boolean,paid:boolean,captured:boolean,
      amount_captured:number,currency:string,amount_refunded:number,disputed:boolean,refunded:boolean}}
}
export type OrderAction='create'|'status'|'download'|'cancel'
export type Result={error:string,code:number}|{html:string}|{state:State,ids:string[],zh:boolean,url?:string}
const fail=(error:string,code=400)=>({error,code})
export function selection(ids:unknown):ids is string[]{
  return Array.isArray(ids)&&ids.length>=1&&ids.length<=10&&new Set(ids).size===ids.length&&ids.every(id=>investorIds.includes(id))
}
export function checkSession(s:Session,id:string,sid:string|null):State{
  if(s.livemode!==true||s.client_reference_id!==id||s.metadata?.pinebrief_report!==id||s.mode!=='payment'||
    s.currency!=='usd'||s.amount_subtotal!==total||s.amount_total!==total||
    !/^cs_live_[A-Za-z0-9]+$/.test(s.id)||(sid&&s.id!==sid))throw Error('Invalid report checkout')
  if(s.status==='expired'&&s.payment_status==='unpaid')return 'expired'
  if(s.status==='open'&&s.payment_status==='unpaid'&&s.url&&new URL(s.url).origin==='https://checkout.stripe.com')return 'open'
  if(s.status==='open')throw Error('Unexpected host or open payment state')
  if(s.status!=='complete'||s.payment_status!=='paid')return 'processing'
  const p=s.payment_intent,c=p?.latest_charge
  if(!p||!/^pi_[a-zA-Z0-9]+$/.test(p.id)||p.status!=='succeeded'||!p.livemode||p.currency!=='usd'||p.amount_received!==total||
    !c||!/^ch_[a-zA-Z0-9]+$/.test(c.id)||c.payment_intent!==p.id||c.status!=='succeeded'||!c.livemode||!c.paid||!c.captured||
    c.amount_captured!==total||c.currency!=='usd'||typeof c.disputed!=='boolean'||typeof c.refunded!=='boolean'||!Number.isInteger(c.amount_refunded))
    throw Error('Unverified report payment')
  return c.amount_refunded!==0||c.refunded||c.disputed?'reversed':'paid'
}
export function initializeOrders(db:SqlStorage){
  db.exec("CREATE TABLE IF NOT EXISTS report_orders(id TEXT PRIMARY KEY,ids TEXT,zh INTEGER,created INTEGER,sid TEXT UNIQUE,state TEXT,checked INTEGER,copy TEXT,downloads INTEGER DEFAULT 0)")
  db.exec("CREATE INDEX IF NOT EXISTS orders_due ON report_orders(state,checked)")
}
function getRow(db:SqlStorage,id:string){
  return db.exec<Row>("SELECT * FROM report_orders WHERE id=?",id).toArray()[0]
}
function paymentPage(env:Env,row:Row){
  // Stripe binds each key to its original payload. A pre-migration retry must
  // recover the existing result without switching keys or opening a second checkout.
  const legacy=row.created<Date.parse('2026-12-25T03:26:00Z')
  const back=base+'?lang='+(row.zh?'zh':'en')+'&report='
  return stripeRequest<Session>(env,'checkout/sessions',{
    ...(legacy?{}:{integration_identifier:'pinebrief_founder_report'}),mode:'payment',client_reference_id:row.id,'metadata[pinebrief_report]':row.id,
    'payment_intent_data[metadata][pinebrief_report]':row.id,
    [legacy?'payment_method_types[0]':'allowed_payment_method_types[0]']:'card','adaptive_pricing[enabled]':'false',
    success_url:back+'paid',cancel_url:back+'cancel',
    'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(total),
    'line_items[0][price_data][product_data][name]':'Pinebrief · Fundraising preparation report',
    'line_items[0][price_data][product_data][description]':'One digital report for your selected profiles. One payment, no subscription.',
    'line_items[0][quantity]':'1'
  },'report-v1-'+row.id)
}
export async function orderAction(db:SqlStorage,env:Env,id:string,action:OrderAction,ids?:string[],zh=false,webhook?:string):Promise<Result>{
  if(!/^[a-f0-9]{64}$/.test(id))return fail('Invalid order')
  if(action==='create'){
    if(!selection(ids))return fail('Select 1–10 distinct profiles.')
    db.exec("INSERT OR IGNORE INTO report_orders(id,ids,zh,created,state,checked) VALUES(?,?,?,?,'processing',0)",id,JSON.stringify(ids),+zh,Date.now())
  }
  const row=getRow(db,id)
  if(!row)return fail('Order not found',404)
  if(action==='create'&&(JSON.stringify(ids)!==row.ids||+zh!==row.zh))return fail('Different selection already saved for this order.',409)
  if(webhook&&row.sid&&webhook!==row.sid)return fail('Order mismatch',409)
  const selected:string[]=JSON.parse(row.ids)
  const info={ids:selected,zh:!!row.zh}
  if(row.state==='expired'&&(!webhook||row.sid))return {state:row.state,...info}
  let sid=row.sid||webhook
  let session:Session
  if(!sid){
    // Retry only within Stripe's idempotency window. Never issue a second chargeable session for the same key.
    if(Date.now()-row.created>23*3600000){
      db.exec("UPDATE report_orders SET state='expired',checked=? WHERE id=? AND sid IS NULL",Date.now(),id)
      return {state:'expired',...info}
    }
    try{
      session=await paymentPage(env,row)
    }catch(e){
      // Only an explicit rejection of the original create request is final.
      // Timeouts and key conflicts stay recoverable and must never trigger a new key.
      if(e instanceof StripeRequestError && e.invalidRequest){
        db.exec("UPDATE report_orders SET state='expired',checked=? WHERE id=? AND sid IS NULL",Date.now(),id)
        if(getRow(db,id).state==='expired')return {state:'expired',...info}
      }
      throw e
    }
    checkSession(session,id,null)
    sid=session.id
    db.exec("UPDATE report_orders SET sid=? WHERE id=? AND sid IS NULL",sid,id)
  }
  if(!/^cs_live_[A-Za-z0-9]+$/.test(sid))throw Error('Invalid order reference')
  const read=()=>stripeRequest<Session>(env,'checkout/sessions/'+sid+'?expand%5B%5D=payment_intent.latest_charge')
  session=await read()
  let state=checkSession(session,id,sid)
  if(action==='cancel'&&state==='open'){
    await stripeRequest(env,'checkout/sessions/'+sid+'/expire',{},'expire-report-'+id)
    session=await read()
    state=checkSession(session,id,sid)
  }
  // Re-read inside a single synchronous writer section after all external calls.
  const current=getRow(db,id)
  if(current.sid&&current.sid!==sid)throw Error('Conflicting checkout')
  if(current.state!==row.state && current.state!==state)return fail('Refresh order status',409)
  const html=state==='paid'?(current.copy??founderReport(selected,!!row.zh)):null
  db.exec('UPDATE report_orders SET sid=?,state=?,checked=?,copy=COALESCE(copy,?) WHERE id=?',sid,state,Date.now(),html,id)
  if(action==='download'){
    if(!html)return fail('Payment not confirmed',402)
    db.exec("UPDATE report_orders SET downloads=downloads+1 WHERE id=?",id)
    return {html}
  }
  return {state,...info,...(state==='open'?{url:session.url}:{})}
}
export async function reconcileOrders(db:SqlStorage,env:Env){
  const due=db.exec<{id:string}>("SELECT id FROM report_orders WHERE state!='expired' AND checked<? ORDER BY checked LIMIT 12",Date.now()-60000).toArray()
  let failures=0
  const issues=new Set<string>()
  for(let i=0;i<due.length;i+=4){
    const batch=await Promise.allSettled(due.slice(i,i+4).map(r=>orderAction(db,env,r.id,'status')))
    for(const r of batch)if(r.status==='rejected'){
      issues.add(r.reason instanceof StripeRequestError?r.reason.diagnostic:'order_verification')
    }
    failures+=batch.filter(r=>r.status==='rejected'||'error' in r.value).length
  }
  const counts=db.exec<{pending:number,confirmed:number,downloaded:number,reversed:number,stale:number}>(
    "SELECT count(*) FILTER(WHERE state IN ('open','processing')) pending,count(*) FILTER(WHERE state='paid' AND copy IS NOT NULL) confirmed,count(*) FILTER(WHERE state='paid' AND downloads>0) downloaded,count(*) FILTER(WHERE state='reversed') reversed,count(*) FILTER(WHERE state!='expired' AND checked<?) stale FROM report_orders",Date.now()-3600000*6).one()
  // No Stripe identifiers, recovery codes or selections leave the admin endpoint.
  return {...counts,failures,issues:[...issues],verifiedGrossUSD:counts.stale||failures?null:counts.confirmed*total/100}
}
