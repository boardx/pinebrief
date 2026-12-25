import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHmac} from 'node:crypto'
import {founderReport} from '../src/founder-report.ts'
import {checkSession,orderAction,initializeOrders,reconcileOrders,selection} from '../src/report-sales.ts'
import {verifyStripeEvent} from '../src/billing.ts'

const ref='c'.repeat(64)
const env={STRIPE_SECRET_KEY:'rk_live_MockOnly',STRIPE_WEBHOOK_SECRET:'whsec_TestOnly'} as Env
const checkout={id:'cs_live_example',livemode:true,mode:'payment',client_reference_id:ref,metadata:{pinebrief_report:ref},
  status:'open',currency:'usd',amount_total:2900,amount_subtotal:2900,payment_status:'unpaid',url:'https://checkout.stripe.com/c/pay/example'}
const paid={...checkout,status:'complete',payment_status:'paid',payment_intent:{id:'pi_test',currency:'usd',amount_received:2900,
  status:'succeeded',livemode:true,latest_charge:{id:'ch_mock',payment_intent:'pi_test',paid:true,status:'succeeded',captured:true,
  currency:'usd',amount_captured:2900,livemode:true,disputed:false,refunded:false,amount_refunded:0}}}
function memory(){
  const sqlite=new DatabaseSync(':memory:')
  const db={exec(query:string,...args:any[]){
    const stmt=sqlite.prepare(query)
    const records=stmt.all(...args)
    return {toArray:()=>records,one:()=>{assert.equal(records.length,1);return records[0]}}
  }} as unknown as SqlStorage
  initializeOrders(db)
  return db
}
test('sample and bilingual customer downloads contain only selected profiles and no tracking code',()=>{
  assert.match(founderReport(['seedcamp'],true,true),/免费样本/)
  assert.match(founderReport(['seedcamp'],false,true),/FREE SAMPLE/)
  const doc=founderReport(['cocoon-capital'],true)
  assert.match(doc,/Cocoon Capital/)
  assert.doesNotMatch(doc,/<script|<iframe|<img|Seedcamp|免费样本|<form/i)
  assert.throws(()=>founderReport(['bad'],false))
  for(const no of [[],['seedcamp','seedcamp'],['sec-728'],Array(11).fill('seedcamp')])assert.equal(selection(no),false)
})
test('disputes and any refund block fulfillment, even after a paid checkout',()=>{
  for(const k of [{livemode:false},{amount_total:0},{currency:'eur'},{metadata:{}},{payment_intent:{}},{mode:'subscription'}]){
    assert.throws(()=>checkSession({...paid,...k} as any,ref,null))
  }
  assert.throws(()=>checkSession({...checkout,url:'https://example.org'},ref,null))
  assert.throws(()=>checkSession(paid,ref,'cs_live_other'))
  for(const patch of [{amount_refunded:1},{disputed:true},{refunded:true}]){
    const session=structuredClone(paid)
    Object.assign(session.payment_intent.latest_charge,patch)
    assert.equal(checkSession(session,ref,null),'reversed')
  }
})
test('verified webhook is a routing hint only',async()=>{
  const now=Math.floor(Date.now()/1000)
  const body=JSON.stringify({object:'event',livemode:true,type:'checkout.session.completed',data:{object:checkout}})
  const signature=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET!).update(now+'.'+body).digest('hex')
  const request=new Request('https://example.org',{method:'POST',body,headers:{'Stripe-Signature':'t='+now+',v1='+signature}})
  assert.deepEqual(await verifyStripeEvent(request,env),{report:true,sessionId:checkout.id,workspaceId:ref})
})
test('local SQLite and mock Stripe cover locked selections, retries, reversal and aggregate accounting',async t=>{
  const db=memory()
  let session:any=checkout,created=0
  t.mock.method(globalThis,'fetch',async(url:string,config:RequestInit)=>{
    assert.ok(url.startsWith('https://api.stripe.com/v1/checkout/sessions'))
    if(config.method==='POST'){
      created++
      const form=config.body as URLSearchParams
      assert.equal(form.get('line_items[0][price_data][unit_amount]'),'2900')
      assert.equal(form.get('mode'),'payment')
      assert.equal(form.get('allowed_payment_method_types[0]'),'card')
      assert.equal(form.get('payment_method_types[0]'),null)
      assert.equal(form.get('metadata[pinebrief_report]'),ref)
      assert.ok(!form.toString().includes('seedcamp'))
    }
    return Response.json(session)
  })
  const buy=()=>orderAction(db,env,ref,'create',['seedcamp'],true)
  assert.equal((await buy() as any).state,'open')
  await buy()
  assert.equal(created,1)
  assert.equal((await orderAction(db,env,ref,'create',['cocoon-capital']) as any).code,409)
  assert.equal((await orderAction(db,env,ref,'download') as any).code,402)
  assert.equal((await reconcileOrders(db,env)).confirmed,0)
  session=paid
  assert.equal((await orderAction(db,env,ref,'status',undefined,false,checkout.id) as any).state,'paid')
  const copy=await orderAction(db,env,ref,'download') as any
  assert.match(copy.html,/七天行动计划/)
  assert.deepEqual(copy,await orderAction(db,env,ref,'download'))
  const report=await reconcileOrders(db,env)
  assert.equal(report.confirmed,1);assert.equal(report.downloaded,1);assert.equal(report.verifiedGrossUSD,29)
  session=structuredClone(paid);session.payment_intent.latest_charge.disputed=true
  assert.equal((await orderAction(db,env,ref,'download') as any).code,402)
  assert.equal((await reconcileOrders(db,env)).verifiedGrossUSD,0)
})
test('abandoning an unpaid checkout expires only its own session',async t=>{
  const db=memory()
  let expired=false
  t.mock.method(globalThis,'fetch',async(url:string)=>{
    if(url.endsWith('/cs_live_example/expire'))expired=true
    return Response.json({...checkout,status:expired?'expired':'open'})
  })
  await orderAction(db,env,ref,'create',['seedcamp'])
  assert.equal((await orderAction(db,env,ref,'cancel') as any).state,'expired')
  assert.equal((await reconcileOrders(db,env)).confirmed,0)
})
test('an old rejected checkout closes under its original key without retrying a different payload',async t=>{
  const db=memory()
  const old=Date.parse('2026-12-25T03:24:00Z')
  t.mock.method(Date,'now',()=>old+60000)
  db.exec("INSERT INTO report_orders(id,ids,zh,created,state,checked) VALUES(?,?,?,?,'processing',0)",ref,'["seedcamp"]',1,old)
  let calls=0
  t.mock.method(globalThis,'fetch',async(_url:string,config:RequestInit)=>{
    calls++
    const body=config.body as URLSearchParams
    assert.equal(body.get('payment_method_types[0]'),'card')
    assert.equal(body.get('integration_identifier'),null)
    assert.equal((config.headers as Headers).get('Idempotency-Key'),'report-v1-'+ref)
    return Response.json({error:{type:'invalid_request_error',code:'parameter_unknown',message:'Private detail'}},{status:400})
  })
  const status=await reconcileOrders(db,env)
  assert.equal(status.confirmed,0);assert.equal(status.verifiedGrossUSD,0)
  assert.equal(status.pending,0);assert.equal(status.stale,0)
  assert.equal((await orderAction(db,env,ref,'status') as any).state,'expired')
  assert.equal(calls,1)
})
test('uncertain create results do not clear, recharge, or leak diagnostics',async t=>{
  const db=memory()
  t.mock.method(globalThis,'fetch',async()=>Response.json({error:{type:'idempotency_error',message:'Private detail'}},{status:400}))
  await assert.rejects(orderAction(db,env,ref,'create',['seedcamp']))
  const status=await reconcileOrders(db,env)
  assert.equal(status.verifiedGrossUSD,null)
  assert.equal(status.pending,1)
  assert.deepEqual(status.issues,['create/400/idempotency_error/unclassified'])
  assert.doesNotMatch(JSON.stringify(status),/Private detail|seedcamp/)
})
