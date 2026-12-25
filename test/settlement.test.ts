import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { settlementReport } from '../src/settlement.ts'

const now = 1800000000
const key = 'rk_' + 'live_' + 'mock'
const cfg = {
  STRIPE_SECRET_KEY:key, STRIPE_PRICE_SOLO:'price_one',
  STRIPE_PRICE_CONSULTANT:'price_two', STRIPE_PRICE_STUDIO:'price_three',
}
const workspace = '8a'.repeat(32)
const page = <T>(...data:T[]) => ({ data, has_more:false })
function fixture(id='demo', amount=1900, refunded=500, sku='price_one') {
  const common = {customer:'cus_demo',livemode:true,currency:'usd'}
  const sub = {
    ...common,id:'sub_'+id,metadata:{pinebrief_workspace:workspace},
    items:page({price:{id:sku,unit_amount:amount,livemode:true,currency:'usd'}}),
  }
  const invoice = {
    ...common,id:'in_'+id,customer_email:'hidden@example.test',status:'paid',amount_paid:amount,
    created:now-86400*45,status_transitions:{paid_at:now-3600},
    parent:{subscription_details:{subscription:sub.id,metadata:{pinebrief_workspace:workspace}}},
    lines:page({pricing:{price_details:{price:sku}}}),
  }
  const charge = {
    ...common,id:'ch_'+id,paid:true,captured:true,amount_captured:amount,amount_refunded:refunded,
  }
  const payment = {
    ...common,invoice:invoice.id,status:'paid',amount_paid:amount,
    payment:{type:'payment_intent',payment_intent:{...common,status:'succeeded',amount_received:amount,latest_charge:charge}},
  }
  return {sub,invoice,charge,payment}
}
function setup(t:TestContext) {
  const {sub,invoice,payment,charge}=fixture()
  const replies: unknown[] = [page(sub),page(invoice),page(payment)]
  const calls: URL[]=[]
  const violation:string[]=[]
  t.mock.timers.enable({apis:['Date'],now:now*1000})
  t.mock.method(globalThis,'fetch',async (raw:string,options:RequestInit)=>{
    const url=new URL(raw)
    calls.push(url)
    const h=new Headers(options.headers)
    if (h.get('Authorization') !== 'Bearer '+key || options.method!=='GET' ||
        options.redirect!=='manual' || url.origin!=='https://api.stripe.com' ||
        !['/v1/subscriptions/search','/v1/invoices','/v1/invoice_payments'].includes(url.pathname))
      violation.push('invalid request')
    if(url.pathname==='/v1/subscriptions/search' && url.searchParams.get('query')!=='-metadata["pinebrief_workspace"]:null')violation.push('scope')
    if(url.pathname==='/v1/invoices' && !url.searchParams.has('subscription'))violation.push('missing subscription')
    if(url.pathname==='/v1/invoice_payments' && !url.searchParams.has('invoice'))violation.push('missing invoice')
    const result=replies.shift()
    if(result instanceof Error)throw result
    return result instanceof Response?result:Response.json(result)
  })
  t.after(()=>assert.deepEqual(violation,[]))
  return {calls,replies,sub,invoice,payment,charge}
}

test('no live project configuration means unknown amounts and zero network calls',async t=>{
  const {calls}=setup(t)
  for(const env of [{}, {STRIPE_SECRET_KEY:key}, {...cfg,STRIPE_SECRET_KEY:'sk_test_fake'},
    {...cfg, STRIPE_PRICE_STUDIO:undefined, STRIPE_PRICE_SOLO:'price_two'}]){
    const report=await settlementReport(env)
    assert.equal(report.status,'unconfigured')
    assert.equal(report.paidInvoices,null)
    assert.equal(report.grossPaidCents,null)
  }
  assert.equal(calls.length,0)
})

test('a late paid Solo invoice is counted once with its charge refund and no identifying fields',async t=>{
  const {calls}=setup(t)
  const report=await settlementReport(cfg)
  assert.deepEqual(report,{
    status:'ok',currency:'usd',since:now-30*86400,asOf:now,paidInvoices:1,grossPaidCents:1900,
    refundedCents:500,afterRefundsCents:1400,stripeAvailableCents:null,bankPayoutCents:null,
  })
  assert.equal(calls.length,3)
  assert.equal(calls[1].searchParams.get('status'),'paid')
  assert.equal(calls[1].searchParams.get('subscription'),'sub_demo')
  assert.equal(calls[2].searchParams.get('invoice'),'in_demo')
  assert.equal(calls[2].searchParams.get('expand[]'),'data.payment.payment_intent.latest_charge')
})

test('ignore expired payment windows and zero-due invoices without querying charges',async t=>{
  const {replies,invoice,calls}=setup(t)
  invoice.status_transitions.paid_at=now-30*86400-1
  replies[1]=page(invoice,{...invoice,status_transitions:{paid_at:now},amount_paid:0})
  const report=await settlementReport(cfg)
  assert.equal(report.status,'ok')
  assert.equal(report.paidInvoices,0)
  assert.equal(report.grossPaidCents,0)
  assert.equal(calls.length,2)
})

test('unknown workspace or SKU never permits invoice reads, mixed lines never permit charge reads',async t=>{
  const {replies,calls,sub,invoice}=setup(t)
  replies[0]=page({...sub,id:'sub_other',metadata:{pinebrief_workspace:'foreign'}},
    fixture('other',9900,0,'price_foreign').sub,sub)
  invoice.lines.data.push({pricing:{price_details:{price:'price_other'}}})
  const report=await settlementReport(cfg)
  assert.equal(report.status,'partial')
  assert.equal(report.grossPaidCents,null)
  assert.equal(calls.length,2)
  assert.equal(calls[1].searchParams.get('subscription'),sub.id)
})

test('invoice metadata must match the scoped subscription',async t=>{
  const {invoice,calls}=setup(t)
  invoice.parent.subscription_details.metadata.pinebrief_workspace='ab'.repeat(32)
  assert.equal((await settlementReport(cfg)).status,'partial')
  assert.equal(calls.length,2)
})

test('search and invoice page cursors are followed, including annual history and full refunds',async t=>{
  const {replies,calls,sub,invoice}=setup(t)
  const other=fixture('second',9900,9900,'price_two')
  const third=fixture('third',24900,0,'price_three')
  replies[0]={...page(sub),has_more:true,next_page:'next'}
  replies[1]={...page(invoice),has_more:true}
  replies.push(page(),page(other.sub,third.sub),page(other.invoice),page(other.payment),page(third.invoice),page(third.payment))
  const report=await settlementReport(cfg)
  assert.equal(report.status,'ok')
  assert.equal(report.paidInvoices,3)
  assert.equal(report.afterRefundsCents,26300)
  assert.equal(calls[3].searchParams.get('starting_after'),'in_demo')
  assert.equal(calls[4].searchParams.get('page'),'next')
})

test('a paid status unsupported by a single confirmed charge never becomes verified revenue',async t=>{
  const {replies,sub,invoice,payment}=setup(t)
  for(const payments of [page(),page(payment,payment),{...page(payment),has_more:true},
    page({...payment,livemode:false}),page({...payment,amount_paid:300}),page({...payment,payment:{type:'payment_record'}})]){
    replies.splice(0,replies.length,page(sub),page(invoice),payments)
    const report=await settlementReport(cfg)
    assert.equal(report.status,'partial')
    assert.equal(report.grossPaidCents,null)
  }
})

test('unavailable or invalid results never disclose payloads or present zero as observed',async t=>{
  const {replies}=setup(t)
  for(const issue of [new Error('secret'),new Response('secret',{status:403}),new Response('secret',{status:302}),{error:'secret'}]){
    replies.splice(0,replies.length,issue)
    const report=await settlementReport(cfg)
    assert.equal(report.status,'unavailable')
    assert.equal(report.paidInvoices,null)
    assert.ok(!JSON.stringify(report).includes('secret'))
  }
})

test('an interrupted report carries an explicit subtotal without treating it as the project total',async t=>{
  const {replies,sub}=setup(t)
  replies[0]={...page(sub),has_more:true,next_page:'more'}
  replies.push(new Response('secret',{status:429}))
  const report=await settlementReport(cfg)
  assert.equal(report.status,'partial')
  assert.equal(report.refundedCents,null)
  assert.equal(report.afterRefundsCents,null)
  assert.ok('verifiedSubset' in report)
  assert.equal(report.verifiedSubset.afterRefundsCents,1400)
})
