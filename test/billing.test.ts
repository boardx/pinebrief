import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createHmac } from 'node:crypto'
import { Billing, verifyStripeEvent, liveBillingConfigured, StripeLookupError } from '../src/billing.ts'

const workspace = 'ab'.repeat(32)
const origin = 'https://example.org'
const config = {
  STRIPE_SECRET_KEY: 'sk_test_fake', STRIPE_WEBHOOK_SECRET: 'whsec_fake', STRIPE_PRICE_CONSULTANT: 'price_a', STRIPE_PRICE_STUDIO: 'price_b',
} as Env

function provider(t: TestContext) {
  const values = new Map<string, unknown>()
  const storage = {
    async get(key: string) { return structuredClone(values.get(key)) },
    async put(key: string, value: unknown) { values.set(key, structuredClone(value)) },
    async delete(key: string) { return values.delete(key) },
    async transaction(fn: (tx: unknown) => Promise<unknown>) { return fn(storage) },
  } as DurableObjectStorage
  const bill = new Billing(storage, config, workspace)
  const calls: Array<{ path: string; form: URLSearchParams; key: string | null }> = []
  const price = {
    id: 'price_a', livemode: false, active: true, currency: 'usd', unit_amount: 9900, billing_scheme: 'per_unit',
    recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
  }
  const session = {
    id: 'cs_test_first', client_reference_id: '', mode: 'subscription', livemode: false,
    status: 'open', payment_status: 'unpaid', amount_subtotal: 9900, currency: 'usd',
    customer: 'cus_me', subscription: 'sub_first', url: 'https://checkout.stripe.com/c/pay/session',
  }
  const item = { quantity: 1, price, current_period_end: Math.floor(Date.now() / 1000) + 86400 }
  const sub = {
    id: 'sub_first', status: 'active', customer: session.customer,
    metadata: { pinebrief_workspace: '' }, livemode: false, items: { has_more: false, data: [item] },
    pause_collection: null, latest_invoice: { status: 'paid', customer: session.customer },
  }
  const portal = { customer: session.customer, url: 'https://billing.stripe.com/portal' }
  let outage = false
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.ok(url.startsWith('https://api.stripe.com/v1/'))
    const headers = new Headers(init.headers)
    assert.equal(headers.get('Authorization'), 'Bearer sk_test_fake')
    assert.equal(headers.get('Stripe-Version'), '2026-12-16.endive')
    const path = url.slice('https://api.stripe.com/v1/'.length)
    const form = new URLSearchParams(String(init.body ?? ''))
    calls.push({ path, form, key: headers.get('Idempotency-Key') })
    if (outage) return new Response('provider outage', { status: 503 })
    switch (path) {
      case 'prices/price_solo': return Response.json(price)
      case 'prices/price_a': return Response.json(price)
      case 'prices/price_b': return Response.json({ ...price, id: 'price_b', unit_amount: 24900 })
      case 'checkout/sessions':
        assert.equal(init.method, 'POST')
        assert.equal(form.get('integration_identifier'), 'pinebrief_subscription_kfrtnpva')
        session.client_reference_id = form.get('client_reference_id')!
        sub.metadata.pinebrief_workspace = form.get('subscription_data[metadata][pinebrief_workspace]')!
        return Response.json(session)
      case 'checkout/sessions/cs_test_first': return Response.json(session)
      case 'checkout/sessions/cs_test_first/expire': return Response.json({ ...session, status: 'expired' })
      case 'subscriptions/sub_first':
        assert.equal(init.method, 'GET')
        assert.equal(init.body, undefined)
        return Response.json(sub)
      case 'subscriptions/sub_first?expand[]=latest_invoice': return Response.json(sub)
      case 'billing_portal/sessions': return Response.json(portal)
      default: throw new Error('Unexpected request ' + path)
    }
  })
  const paid = () => { session.payment_status = 'paid'; session.status = 'complete' }
  return { bill, storage, calls, price, session, item, sub, portal, paid, fail: () => { outage = true } }
}

test('missing or incomplete configuration never calls the provider', async t => {
  const { storage, calls } = provider(t)
  for (const cfg of [{}, { ...config, STRIPE_WEBHOOK_SECRET: '' }, { ...config, STRIPE_PRICE_STUDIO: 'price_a' }, { ...config, STRIPE_SECRET_KEY: 'pk_test_fake' }]) {
    const bill = new Billing(storage, cfg as Env, workspace)
    assert.equal(bill.enabled(), false)
    assert.equal(await bill.plan(), 'free')
    await assert.rejects(bill.checkout('studio', origin))
    await assert.rejects(bill.confirm('cs_test_any'))
    await assert.rejects(bill.portal(origin))
  }
  assert.equal(calls.length, 0)
})

test('Solo works alone, rejects unconfigured upgrades and verifies the $19 monthly price', async t => {
  const { storage, calls, session, paid, price } = provider(t)
  const solo = { ...config, STRIPE_PRICE_STUDIO: undefined, STRIPE_PRICE_CONSULTANT: undefined, STRIPE_PRICE_SOLO: 'price_solo' }
  const bill = new Billing(storage, solo, workspace)
  assert.equal(bill.enabled(), true)
  assert.equal(bill.enabledFor('solo'), true)
  assert.equal(bill.enabledFor('consultant'), false)
  assert.equal(bill.enabledFor('studio'), false)
  await assert.rejects(bill.checkout('studio', origin))
  assert.equal(calls.length, 0)
  price.id = 'price_solo'
  await assert.rejects(bill.checkout('solo', origin))
  assert.equal(calls.length, 1)
  price.unit_amount = 1900
  assert.equal(await bill.checkout('solo', origin), session.url)
  assert.equal(calls.at(-1)?.form.get('line_items[0][price]'), 'price_solo')
  paid()
  await assert.rejects(bill.confirm(session.id))
  session.amount_subtotal = 1900
  assert.equal(await bill.confirm(session.id), 'solo')
  assert.equal(await bill.plan(), 'solo')
  assert.equal(await new Billing(storage, config, workspace).plan(), 'free')
  assert.equal(liveBillingConfigured(solo), false)
  assert.equal(liveBillingConfigured({ ...solo, STRIPE_SECRET_KEY: 'rk_live_mock' }), true)
})

test('legacy pricing, all tiers and ambiguous price IDs use consistent gates', async t => {
  const { storage, bill, calls } = provider(t)
  assert.equal(bill.enabledFor('solo'), false)
  assert.equal(bill.enabledFor('studio'), true)
  assert.equal(bill.enabledFor('consultant'), true)
  await assert.rejects(bill.checkout('solo', origin))
  const all = new Billing(storage, { ...config, STRIPE_PRICE_SOLO:'price_solo' }, workspace)
  for (const tier of ['solo','consultant','studio'] as const) assert.equal(all.enabledFor(tier), true)
  const conflict = new Billing(storage, { ...config, STRIPE_PRICE_SOLO:'price_a' }, workspace)
  assert.equal(conflict.enabledFor('solo'), false)
  assert.equal(conflict.enabledFor('consultant'), false)
  assert.equal(conflict.enabledFor('studio'), true)
  assert.equal(calls.length, 0)
})

test('limits redirects and verifies the monthly USD price before opening Checkout', async t => {
  const { bill, price, calls, session } = provider(t)
  await assert.rejects(bill.checkout('consultant', 'https://example.org/?x='))
  await assert.rejects(bill.checkout('studio', 'http://example.org'))
  assert.equal(calls.length, 0)
  price.unit_amount = 9901
  await assert.rejects(bill.checkout('consultant', origin))
  assert.deepEqual(calls.map(c => c.path), ['prices/price_a'])
  price.unit_amount = 9900
  session.url = 'https://checkout.stripe.com.example.org/pay'
  await assert.rejects(bill.checkout('consultant', origin))
})

test('one pending session per workspace, with idempotency and scoped routing', async t => {
  const { bill, session, calls } = provider(t)
  assert.equal(await bill.checkout('consultant', origin), session.url)
  assert.equal(await bill.checkout('consultant', origin), session.url)
  const created = calls.filter(c => c.path === 'checkout/sessions')
  assert.equal(created.length, 1)
  const entry = created[0]!
  assert.ok(entry.key)
  assert.equal(entry.form.get('line_items[0][price]'), 'price_a')
  assert.equal(entry.form.get('success_url'), origin + '/?checkout={CHECKOUT_SESSION_ID}')
  assert.equal(entry.form.get('metadata[pinebrief_workspace]'), workspace)
  assert.equal(entry.form.get('client_reference_id'), entry.form.get('subscription_data[metadata][pinebrief_workspace]'))
  assert.equal(await bill.plan(), 'free')
  await assert.rejects(bill.confirm('cs_test_elsewhere'))
  await assert.rejects(bill.confirm(session.id))
  await bill.checkout('studio', origin)
  assert.ok(calls.some(c => c.path === 'checkout/sessions/cs_test_first/expire'))
  assert.equal(calls.at(-1)?.form.get('line_items[0][price]'), 'price_b')
})

test('abandoned success redirect is recovered by a later entitlement lookup; portal avoids duplicate subscriptions', async t => {
  const { bill, calls, session, paid, portal, storage } = provider(t)
  await bill.checkout('consultant', origin)
  paid()
  const resumed = new Billing(storage, config, workspace)
  assert.equal(await resumed.plan(), 'consultant')
  const count = calls.length
  assert.equal(await resumed.plan(), 'consultant')
  assert.equal(calls.length, count)
  assert.equal(await resumed.confirm(session.id), 'consultant')
  assert.equal(await resumed.checkout('studio', origin), portal.url)
  assert.equal(await resumed.portal(origin), portal.url)
  assert.equal(calls.at(-1)?.form.get('customer'), session.customer)
  assert.equal(calls.filter(c => c.path === 'checkout/sessions').length, 1)
})

test('rejects mismatched workspace, price, customer, unpaid, expired, and inactive subscriptions', async t => {
  const { bill, session, sub, item, paid } = provider(t)
  await bill.checkout('consultant', origin)
  paid()
  const verify = async <T, K extends keyof T>(obj: T, key: K, bad: T[K]) => {
    const old = obj[key]
    obj[key] = bad
    await assert.rejects(bill.confirm(session.id))
    obj[key] = old
  }
  await verify(session, 'payment_status', 'unpaid')
  await verify(session, 'client_reference_id', 'other')
  await verify(session, 'livemode', true)
  await verify(session, 'amount_subtotal', 0)
  await verify(sub.metadata, 'pinebrief_workspace', 'other')
  await verify(sub, 'customer', 'cus_other')
  await verify(sub, 'status', 'past_due')
  await verify(sub.latest_invoice, 'status', 'open')
  await verify(item, 'quantity', 2)
  await verify(item.price, 'id', 'price_other')
  await verify(item.price.recurring, 'interval', 'year')
  await verify(item, 'current_period_end', 1)
  assert.equal(await bill.confirm(session.id), 'consultant')
})

test('renewal, portal plan changes, suspension and cancellation are reconciled automatically', async t => {
  const { bill, sub, item, paid, session, calls } = provider(t)
  const now = Date.now()
  t.mock.timers.enable({ apis: ['Date'], now })
  await bill.checkout('consultant', origin)
  paid()
  item.current_period_end = Math.floor(now / 1000) + 5
  assert.equal(await bill.confirm(session.id), 'consultant')
  t.mock.timers.tick(6000)
  assert.equal(await bill.plan(), 'free')
  item.current_period_end += 86400
  t.mock.timers.tick(31000)
  assert.equal(await bill.plan(), 'consultant')
  item.price.id = 'price_b'
  item.price.unit_amount = 24900
  t.mock.timers.tick(181000)
  assert.equal(await bill.plan(), 'studio')
  sub.status = 'past_due'
  t.mock.timers.tick(181000)
  assert.equal(await bill.plan(), 'free')
  await bill.checkout('consultant', origin)
  assert.equal(calls.at(-1)?.path, 'billing_portal/sessions')
  sub.status = 'canceled'
  t.mock.timers.tick(31000)
  assert.equal(await bill.plan(), 'free')
})

test('a provider outage after the cache window fails closed', async t => {
  const { bill, session, paid, fail } = provider(t)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  assert.equal(await bill.needsRenewalCheck(), false)
  await bill.checkout('consultant', origin)
  assert.equal(await bill.needsRenewalCheck(), true)
  paid()
  assert.equal(await bill.confirm(session.id), 'consultant')
  fail()
  t.mock.timers.tick(181000)
  assert.equal(await bill.plan(), 'free')
  assert.equal(await bill.needsRenewalCheck(), true)
  await assert.rejects(bill.checkout('studio', origin))
})

function signedEvent(type: string, data: Record<string, unknown>, age = 0, tamper = false) {
  const raw = JSON.stringify({ object: 'event', type, livemode: false, data: { object: data } })
  const ts = Math.floor(Date.now() / 1000) - age
  const digest = createHmac('sha256', 'whsec_fake').update(ts + '.' + raw).digest('hex')
  return new Request(origin + '/api/stripe/webhook', {
    method: 'POST', body: tamper ? raw + ' ' : raw,
    headers: { 'Stripe-Signature': 't=' + ts + ',v1=' + '0'.repeat(64) + ',v1=' + digest },
  })
}

test('valid signatures route only tracked Checkout, subscription and invoice events; stale and tampered payloads fail', async () => {
  const metadata = { pinebrief_workspace: workspace }
  const session = { id: 'cs_test_first', mode: 'subscription', client_reference_id: workspace, metadata }
  const checkout = 'checkout.session.completed'
  assert.deepEqual(await verifyStripeEvent(signedEvent(checkout, session), config), { workspaceId: workspace, sessionId: session.id })
  assert.deepEqual(await verifyStripeEvent(signedEvent('customer.subscription.deleted', { metadata }), config), { workspaceId: workspace })
  assert.deepEqual(await verifyStripeEvent(signedEvent('invoice.paid', { parent: { subscription_details: { metadata } } }), config), { workspaceId: workspace })
  assert.equal(await verifyStripeEvent(signedEvent('other.event', session), config), null)
  assert.equal(await verifyStripeEvent(signedEvent(checkout, { ...session, client_reference_id: 'other' }), config), null)
  await assert.rejects(verifyStripeEvent(signedEvent(checkout, session, 301), config))
  await assert.rejects(verifyStripeEvent(signedEvent(checkout, session, -301), config))
  await assert.rejects(verifyStripeEvent(signedEvent(checkout, session, 0, true), config))
  await assert.rejects(verifyStripeEvent(signedEvent(checkout, { padding: 'x'.repeat(256 * 1024) }), config))
  await assert.rejects(verifyStripeEvent(signedEvent(checkout, session), { ...config, STRIPE_SECRET_KEY: 'sk_live_fake' }))
  await assert.rejects(verifyStripeEvent(new Request(origin), config))
})

test('invoice metadata in modern or older snapshots bypasses the legacy subscription lookup', async t => {
  const { calls } = provider(t)
  const metadata = { pinebrief_workspace: workspace }
  const invoice = { subscription: 'sub_first', lines: { data: [{ price: { id: 'price_a' } }] } }
  for (const fields of [{ parent: { subscription_details: { metadata } } }, { subscription_details: { metadata } }]) {
    const event = signedEvent('invoice.payment_failed', { ...invoice, ...fields })
    assert.deepEqual(await verifyStripeEvent(event, config), { workspaceId: workspace })
  }
  assert.equal(calls.length, 0)
})

test('2020 invoices can route via a verified subscription, but never grant access directly', async t => {
  const { sub, bill, calls, fail } = provider(t)
  sub.metadata.pinebrief_workspace = workspace
  const invoice = { subscription: 'sub_first', customer: 'cus_me', lines: { has_more: false,
    data: [{ subscription: 'sub_first', price: { id: 'price_a' } }] } }
  const verify = () => verifyStripeEvent(signedEvent('invoice.paid', invoice), config)
  assert.deepEqual(await verify(), { workspaceId: workspace })
  assert.deepEqual(calls.map(c => c.path), ['subscriptions/sub_first'])
  await bill.reconcile()
  assert.equal(await bill.plan(), 'free')
  sub.livemode = true
  assert.equal(await verify(), null)
  sub.livemode = false
  sub.customer = 'cus_elsewhere'
  assert.equal(await verify(), null)
  sub.customer = 'cus_me'
  sub.items.data[0]!.price.id = 'price_other'
  assert.equal(await verify(), null)
  fail()
  await assert.rejects(verify(), StripeLookupError)
})

test('unrelated, unsafe, incomplete or unauthenticated invoices never initiate a subscription lookup', async t => {
  const { calls } = provider(t)
  const line = { price: { id: 'price_a' } }
  const other = { price: { id: 'price_other' } }
  const invoice = { subscription: 'sub_first', lines: { data: [line] } }
  for (const patch of [
    { subscription: '' }, { subscription: 'sub_a/../other' }, { subscription: ['sub_first'] },
    { lines: undefined }, { lines: { data: [] } }, { lines: { data: [other] } },
    { lines: { data: [line, other] } }, { lines: { data: [line], has_more: true } },
    { lines: { data: [{ ...line, subscription: 'sub_other' }] } },
  ]) {
    assert.equal(await verifyStripeEvent(signedEvent('invoice.paid', { ...invoice, ...patch }), config), null)
  }
  await assert.rejects(verifyStripeEvent(signedEvent('invoice.paid', invoice, 0, true), config))
  await assert.rejects(verifyStripeEvent(signedEvent('invoice.payment_failed', invoice, 310), config))
  await assert.rejects(verifyStripeEvent(signedEvent('invoice.paid', invoice), { ...config, STRIPE_SECRET_KEY: 'rk_live_mock' }))
  assert.equal(calls.length, 0)
})

test('webhook reconciliation refreshes authoritative state, ignoring stale checkout IDs and duplicate delivery', async t => {
  const { bill, session, paid, calls, sub, storage } = provider(t)
  await bill.checkout('consultant', origin)
  paid()
  const n = calls.length
  await bill.reconcile('cs_test_old')
  assert.equal(calls.length, n)
  await bill.reconcile(session.id)
  await bill.reconcile(session.id)
  assert.equal(await bill.plan(), 'consultant')
  const live = new Billing(storage, { ...config, STRIPE_SECRET_KEY: 'sk_live_fake' }, workspace)
  assert.equal(await live.plan(), 'free')
  sub.status = 'canceled'
  await bill.reconcile()
  assert.equal(await bill.plan(), 'free')
  assert.equal(await bill.needsRenewalCheck(), false)
  await bill.reconcile(session.id)
  assert.equal(await bill.plan(), 'free')
  assert.equal(calls.filter(c => c.path === 'checkout/sessions').length, 1)
})

test('a repeated confirmation cannot keep cached access when Stripe has ended the subscription', async t => {
  const { bill, session, sub, paid } = provider(t)
  await bill.checkout('consultant', origin)
  paid()
  assert.equal(await bill.confirm(session.id), 'consultant')
  sub.status = 'canceled'
  await assert.rejects(bill.confirm(session.id))
  assert.equal(await bill.plan(), 'free')
  assert.equal(await bill.needsRenewalCheck(), false)
})

test('expire only the current workspace’s open, unpaid checkout', async t => {
  const {bill, calls, paid, session} = provider(t)
  assert.equal(await bill.hasPendingCheckout(), false)
  await bill.checkout('consultant', origin)
  assert.equal(await bill.hasPendingCheckout(), true)
  await bill.discardCheckout()
  assert.equal(await bill.hasPendingCheckout(), false)
  await bill.discardCheckout()
  assert.equal(calls.filter(c=>c.path.endsWith('/expire')).length,1)
  await bill.checkout('consultant',origin)
  paid()
  await bill.discardCheckout()
  assert.equal(await bill.plan(),'consultant')
  assert.equal(await bill.hasPendingCheckout(),false)
  assert.equal(calls.filter(c=>c.path.endsWith('/expire')).length,1)
  assert.equal(await bill.confirm(session.id),'consultant')
})

test('live portal requires an isolated configuration and ignores the shared default',async t=>{
  const {storage}=provider(t)
  const cfg={...config, STRIPE_SECRET_KEY:'rk_live_mock',STRIPE_PORTAL_CONFIGURATION:'bpc_isolated'} as Env
  await storage.put('billing/v1/live',{sequence:1, customer:'cus_me'})
  let calls=0
  t.mock.method(globalThis,'fetch',async (_url:string,init:RequestInit)=>{
    calls++
    const form=new URLSearchParams(String(init.body))
    assert.equal(form.get('configuration'),'bpc_isolated')
    return Response.json({customer:'cus_me',url:'https://billing.stripe.com/session'})
  })
  await assert.rejects(new Billing(storage,{...cfg,STRIPE_PORTAL_CONFIGURATION:''} as Env,workspace).portal(origin))
  assert.equal(await new Billing(storage,cfg,workspace).portal(origin),'https://billing.stripe.com/session')
  assert.equal(calls,1)
})
