// Stripe is optional. A workspace's Durable Object is the only writer of its billing record.
declare global {
  interface Env {
    STRIPE_SECRET_KEY?: string
    STRIPE_WEBHOOK_SECRET?: string
    STRIPE_PRICE_SOLO?: string
    STRIPE_PRICE_CONSULTANT?: string
    STRIPE_PRICE_STUDIO?: string
  }
}

export type Plan = 'free' | 'solo' | 'consultant' | 'studio'
type Paid = Exclude<Plan, 'free'>
const cents = { solo: 1900, consultant: 9900, studio: 24900 }
const tiers = ['solo', 'consultant', 'studio'] as const
const LOCK = 'billing/lease'
const workspacePattern = /^[a-f0-9]{64}$/
const webhookKeyPattern = /^whsec_[A-Za-z0-9]+$/

type PriceConfig = Pick<Env, 'STRIPE_PRICE_SOLO' | 'STRIPE_PRICE_CONSULTANT' | 'STRIPE_PRICE_STUDIO'>
// An omitted price disables only that tier. Two tiers sharing a price cannot be
// reliably distinguished on a returned subscription and both stay disabled.
export function priceCatalog(env: PriceConfig) {
  const list = { solo: env.STRIPE_PRICE_SOLO, consultant: env.STRIPE_PRICE_CONSULTANT, studio: env.STRIPE_PRICE_STUDIO }
  const catalog = new Map<string, { tier: Paid; cents: number }>()
  for (const tier of tiers) {
    const id = list[tier]
    if (id && /^price_[A-Za-z0-9]+$/.test(id) && tiers.every(other => other === tier || list[other] !== id)) {
      catalog.set(id, { tier, cents: cents[tier] })
    }
  }
  return catalog
}

function credentialsConfigured(env: Env) {
  return /^(sk|rk)_(live|test)_[A-Za-z0-9]+$/.test(env.STRIPE_SECRET_KEY ?? '') &&
    webhookKeyPattern.test(env.STRIPE_WEBHOOK_SECRET ?? '')
}

export function liveBillingConfigured(env: Env): boolean {
  return credentialsConfigured(env) && env.STRIPE_SECRET_KEY?.includes('_live_') === true && priceCatalog(env).size > 0
}

type Account = { session: string; customer: string; subscription: string }
type State = {
  sequence: number
  pending?: { id: string; tier: Paid }
  account?: Account
  customer?: string
  cache?: { plan: Plan; until: number }
}
type Price = {
  id: string; livemode: boolean; active: boolean; currency: string; unit_amount: number
  billing_scheme: string; recurring: { interval: string; interval_count: number; usage_type: string }
}
type Session = {
  id: string; client_reference_id: string; mode: string; status: string; payment_status: string
  amount_subtotal: number; currency: string; customer: string; subscription: string; url: string; livemode: boolean
}
type Subscription = {
  id: string; status: string; customer: string; metadata: { pinebrief_workspace: string }; livemode: boolean
  items: { has_more: boolean; data: { quantity: number; price: Price; current_period_end: number }[] }
  pause_collection: unknown; latest_invoice: { status: string; customer: string } | null
}

function check(condition: unknown): asserts condition {
  if (!condition) throw new Error('Billing verification failed')
}
function hostedURL(url: string, host: 'checkout' | 'billing') {
  check(new URL(url).origin === 'https://' + host + '.stripe.com')
  return url
}

export class StripeRequestError extends Error {
  diagnostic:string
  invalidRequest:boolean
  constructor(status:number,data?:{code?:unknown,param?:unknown,type?:unknown},step='request'){
    super('Billing provider unavailable')
    // Allowlist only fixed categories. Never store or forward provider messages or order references.
    const fields=['integration_identifier','allowed_payment_method_types','line_items','payment_intent_data','expand','adaptive_pricing','metadata','mode']
    const kinds=['invalid_request_error','idempotency_error','api_error','authentication_error']
    const kind=kinds.find(k=>k===data?.type)??'provider'
    const field=fields.find(f=>typeof data?.param==='string'&&data.param.startsWith(f))??'unclassified'
    this.invalidRequest=status===400&&kind==='invalid_request_error'
    this.diagnostic=[step,status,kind,field].join('/')
  }
}
export async function stripeRequest<T>(env: Env, path: string, body?: Record<string, string>, idempotencyKey?: string): Promise<T> {
  const headers = new Headers({
    'Authorization': 'Bearer ' + env.STRIPE_SECRET_KEY,
    'Stripe-Version': '2026-12-16.endive',
  })
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey)
  const res = await fetch('https://api.stripe.com/v1/' + path, {
    method: body ? 'POST' : 'GET', headers, redirect: 'manual', signal: AbortSignal.timeout(7000),
    ...(body ? { body: new URLSearchParams(body) } : {}),
  })
  if (!res.ok) {
    const data=await res.json<{error?:{code?:unknown,param?:unknown,type?:unknown}}>().catch(()=>null)
    throw new StripeRequestError(res.status,data?.error,body?path.endsWith('/expire')?'expire':'create':'read')
  }
  return await res.json() as T
}

export class StripeLookupError extends Error {}

type LegacyInvoice = {
  subscription?: string
  customer?: string
  lines?: { has_more?: boolean; data?: { subscription?: string; price?: { id?: string } }[] }
}

// Older Stripe snapshots omit subscription metadata. Only look up an invoice
// belonging entirely to the configured prices on this shared merchant.
async function legacyWorkspace(invoice: LegacyInvoice, env: Env) {
  const id = invoice.subscription
  const lines = invoice.lines?.data
  if (!credentialsConfigured(env) || typeof id !== 'string' || !/^sub_[A-Za-z0-9]{1,250}$/.test(id) ||
      invoice.lines?.has_more || !Array.isArray(lines) || !lines.length) return null
  const catalog = priceCatalog(env)
  if (!lines.every(line => catalog.has(line?.price?.id ?? '') &&
      (!line.subscription || line.subscription === id))) return null
  let sub: Subscription
  try {
    sub = await stripeRequest<Subscription>(env, 'subscriptions/' + id)
  } catch {
    throw new StripeLookupError('Subscription lookup failed')
  }
  if (sub?.id !== id || sub.livemode !== env.STRIPE_SECRET_KEY?.includes('_live_') ||
      (invoice.customer && sub.customer !== invoice.customer) || sub.items?.has_more ||
      sub.items?.data?.length !== 1 || !catalog.has(sub.items.data[0]?.price?.id)) return null
  return sub.metadata?.pinebrief_workspace
}

// Verify the unparsed payload before reading any routing metadata. The event is
// only a hint to refresh from Stripe, never itself a source of entitlements.
export async function verifyStripeEvent(request: Request, env: Env):
    Promise<{ workspaceId: string; sessionId?: string; report?: boolean } | null> {
  const secret = env.STRIPE_WEBHOOK_SECRET
  check(request.method === 'POST' && secret && webhookKeyPattern.test(secret))
  const parts = (request.headers.get('Stripe-Signature') ?? '').split(',').map(s => s.trim())
  const time = parts.find(p => /^t=\d{10}$/.test(p))?.slice(2)
  const signatures = parts.filter(p => /^v1=[a-f0-9]{64}$/.test(p))
  check(time && Math.abs(Date.now() / 1000 - Number(time)) <= 300 && signatures.length && signatures.length <= 8)
  const reader = request.body?.getReader()
  check(reader)
  const encoder = new TextEncoder()
  const signed = new Uint8Array(256 * 1024)
  const prefix = encoder.encode(time + '.')
  signed.set(prefix)
  let size = prefix.length
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    if (size + value.byteLength > signed.byteLength) {
      await reader.cancel()
      throw new Error('Event too large')
    }
    signed.set(value, size)
    size += value.byteLength
  }
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const verified = await Promise.all(signatures.map(s => {
    const bytes = Uint8Array.from(s.slice(3).match(/../g)!, hex => parseInt(hex, 16))
    return crypto.subtle.verify('HMAC', key, bytes, signed.subarray(0, size))
  }))
  check(verified.some(Boolean))
  const event = JSON.parse(new TextDecoder().decode(signed.subarray(prefix.length, size)))
  check(event?.object === 'event' && event.livemode === env.STRIPE_SECRET_KEY?.includes('_live_'))
  const data = event.data?.object
  if (!data || typeof event.type !== 'string') return null
  const checkout = ['checkout.session.completed', 'checkout.session.expired'].includes(event.type)
  const subscription = /^customer\.subscription\.(created|updated|deleted|paused|resumed)$/.test(event.type)
  const invoice = ['invoice.paid', 'invoice.payment_failed'].includes(event.type)
  if (!checkout && !subscription && !invoice) return null
  if (checkout && data.mode === 'payment' && typeof data.metadata?.pinebrief_report === 'string' &&
      workspacePattern.test(data.metadata.pinebrief_report) && data.client_reference_id === data.metadata.pinebrief_report &&
      /^cs_live_[A-Za-z0-9]+$/.test(data.id)) {
    return { report: true, workspaceId: data.client_reference_id, sessionId: data.id }
  }
  const workspaceId = invoice
    ? data.parent?.subscription_details?.metadata?.pinebrief_workspace ??
      data.subscription_details?.metadata?.pinebrief_workspace ?? await legacyWorkspace(data, env)
    : data.metadata?.pinebrief_workspace
  if (typeof workspaceId !== 'string' || !workspacePattern.test(workspaceId)) return null
  if (!checkout) return { workspaceId }
  if (data.mode !== 'subscription' || data.client_reference_id !== workspaceId ||
      !/^cs_(test|live)_[A-Za-z0-9]+$/.test(data.id)) return null
  return { workspaceId, sessionId: data.id }
}

export class Billing {
  private readonly storage: DurableObjectStorage
  private readonly env: Env
  private readonly workspaceId: string

  constructor(storage: DurableObjectStorage, env: Env, workspaceId: string) {
    this.storage = storage
    this.env = env
    this.workspaceId = workspaceId
  }

  enabled(): boolean {
    return workspacePattern.test(this.workspaceId) && credentialsConfigured(this.env) && priceCatalog(this.env).size > 0
  }

  enabledFor(tier: Paid): boolean {
    return this.enabled() && this.priceId(tier) !== undefined
  }

  private get live() {
    return this.env.STRIPE_SECRET_KEY?.includes('_live_') === true
  }

  private get stateKey() {
    return this.live ? 'billing/v1/live' : 'billing/v1/test'
  }

  private validateOrigin(origin: string) {
    const url = new URL(origin)
    check(url.origin === origin && (url.protocol === 'https:' ||
      (!this.live && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))))
  }

  private async stripe<T>(path: string, body?: Record<string, string>, idempotencyKey?: string): Promise<T> {
    return stripeRequest<T>(this.env, path, body, idempotencyKey)
  }

  // Keep external I/O outside retriable storage transactions. A crashed invocation
  // loses its lease, and a delayed response cannot overwrite a newer result.
  private async update<T>(work: (state: State) => Promise<T>): Promise<T> {
    check(this.enabled())
    const id = crypto.randomUUID()
    const state = await this.storage.transaction(async tx => {
      const lease = await tx.get<{ until: number }>(LOCK)
      check(!lease || lease.until <= Date.now())
      await tx.put(LOCK, { id, until: Date.now() + 60000 })
      return await tx.get<State>(this.stateKey) ?? { sequence: 0 }
    })
    let success = false
    try {
      const result = await work(state)
      success = true
      return result
    } finally {
      await this.storage.transaction(async tx => {
        check((await tx.get<{ id: string }>(LOCK))?.id === id)
        if (success) await tx.put(this.stateKey, state)
        await tx.delete(LOCK)
      })
    }
  }

  private priceId(tier: Paid) {
    for (const [id, config] of priceCatalog(this.env)) if (config.tier === tier) return id
    return undefined
  }

  private verifyPrice(price: Price): Paid {
    const tier = priceCatalog(this.env).get(price.id)?.tier
    check(tier && price.livemode === this.live &&
      price.currency === 'usd' && price.unit_amount === cents[tier] && price.billing_scheme === 'per_unit' &&
      price.recurring?.interval === 'month' && price.recurring.interval_count === 1 &&
      price.recurring.usage_type === 'licensed')
    return tier
  }

  private async sync(state: State): Promise<Session | undefined> {
    const ref = this.workspaceId
    const pending = state.pending
    state.cache = { plan: 'free', until: Date.now() + 30_000 }
    if (pending) {
      const session = await this.stripe<Session>('checkout/sessions/' + pending.id)
      check(session.id === pending.id && session.livemode === this.live &&
        session.mode === 'subscription' && session.client_reference_id === ref)
      if (session.status === 'expired') {
        delete state.pending
        return
      }
      if (session.status === 'open') return session
      check(session.status === 'complete' && session.payment_status === 'paid' &&
        session.currency === 'usd' && session.amount_subtotal === cents[pending.tier] &&
        /^cus_[A-Za-z0-9]+$/.test(session.customer) && /^sub_[A-Za-z0-9]+$/.test(session.subscription) &&
        (!state.customer || session.customer === state.customer))
      state.account = { session: session.id, subscription: session.subscription, customer: session.customer }
    }
    const account = state.account
    if (!account) return
    const sub = await this.stripe<Subscription>('subscriptions/' + account.subscription + '?expand[]=latest_invoice')
    check(sub.id === account.subscription && sub.livemode === this.live &&
      sub.customer === account.customer && sub.metadata?.pinebrief_workspace === ref)
    const item = sub.items.data[0]
    check(item && !sub.items.has_more && sub.items.data.length === 1 && item.quantity === 1)
    const tier = this.verifyPrice(item.price)
    check(!pending || pending.tier === tier)
    delete state.pending
    state.customer = account.customer
    if (sub.status === 'canceled' || sub.status === 'incomplete_expired') {
      delete state.account
      return
    }
    const end = item.current_period_end * 1000
    if (sub.status === 'active' && !sub.pause_collection && end > Date.now() &&
        sub.latest_invoice?.status === 'paid' && sub.latest_invoice.customer === account.customer) {
      state.cache = { plan: tier, until: Math.min(end, Date.now() + 180_000) }
    }
  }

  async plan(): Promise<Plan> {
    if (!this.enabled()) return 'free'
    try {
      const state = await this.storage.get<State>(this.stateKey)
      if (!state?.account && !state?.pending) return 'free'
      if (state.cache && state.cache.until > Date.now() &&
          (state.cache.plan === 'free' || this.enabledFor(state.cache.plan))) return state.cache.plan
      return await this.update(async record => {
        await this.sync(record)
        return record.cache?.plan ?? 'free'
      })
    } catch {
      // Stale entitlements cannot survive a provider outage.
      return 'free'
    }
  }

  // A transient failure must not permanently stop a dormant subscriber's monitor.
  async needsRenewalCheck(): Promise<boolean> {
    const state = await this.storage.get<State>(this.enabled() ? this.stateKey : 'billing/v1/live')
    return Boolean(state?.account || state?.pending)
  }

  async checkout(tier: Paid, origin: string): Promise<string> {
    check(this.enabledFor(tier))
    this.validateOrigin(origin)
    return this.update(async state => {
      const open = await this.sync(state)
      if (state.account) return this.manage(state, origin)
      if (open && state.pending?.tier === tier) return hostedURL(open.url, 'checkout')
      const price = await this.stripe<Price>('prices/' + this.priceId(tier))
      check(price.active && this.verifyPrice(price) === tier)
      if (open) {
        const expired = await this.stripe<Session>('checkout/sessions/' + open.id + '/expire', {})
        check(expired.id === open.id && expired.status === 'expired')
      }
      // This is the one-way internal DO name. Never send a workspace recovery secret.
      const ref = this.workspaceId
      const session = await this.stripe<Session>('checkout/sessions', {
        integration_identifier: 'pinebrief_subscription_kfrtnpva',
        mode: 'subscription', client_reference_id: ref, 'subscription_data[metadata][pinebrief_workspace]': ref,
        'metadata[pinebrief_workspace]': ref,
        'line_items[0][price]': price.id, 'line_items[0][quantity]': '1',
        'allowed_payment_method_types[0]': 'card', 'adaptive_pricing[enabled]': 'false',
        success_url: origin + '/?checkout={CHECKOUT_SESSION_ID}', cancel_url: origin + '/radar/',
        ...(state.customer ? { customer: state.customer } : {}),
      }, 'subscribe-' + ref + '-' + (++state.sequence) + '-' + tier)
      check(/^cs_(test|live)_[A-Za-z0-9]+$/.test(session.id) && session.status === 'open' &&
        session.mode === 'subscription' && session.livemode === this.live && session.client_reference_id === ref)
      state.pending = { id: session.id, tier }
      delete state.cache
      return hostedURL(session.url, 'checkout')
    })
  }

  async confirm(sessionId: string): Promise<Plan> {
    const plan = await this.update(async state => {
      check(sessionId && (state.pending?.id === sessionId || state.account?.session === sessionId))
      const open = await this.sync(state)
      return !open && state.account?.session === sessionId ? state.cache?.plan : 'free'
    })
    // Commit an expired or suspended state before declining the callback.
    check(plan && plan !== 'free')
    return plan
  }

  async reconcile(sessionId?: string): Promise<void> {
    await this.update(async state => {
      if (!state.pending && !state.account) return
      if (sessionId && state.pending?.id !== sessionId && state.account?.session !== sessionId) return
      await this.sync(state)
    })
  }

  async hasPendingCheckout() {
    return this.enabled() && !!(await this.storage.get<State>(this.stateKey))?.pending
  }

  // Expire only this workspace's unpaid payment page. Never touch a subscription.
  async discardCheckout() {
    await this.update(async state => {
      if (!state.pending) return
      const open = await this.sync(state)
      if (!open) return
      check(open.status === 'open' && open.payment_status === 'unpaid')
      const expired = await this.stripe<Session>('checkout/sessions/' + open.id + '/expire', {})
      check(expired.id === open.id && expired.status === 'expired')
      delete state.pending
    })
  }

  private async manage(state: State, origin: string) {
    check(state.customer)
    const configuration = this.live ? this.env.STRIPE_PORTAL_CONFIGURATION : undefined
    if (this.live) check(configuration && /^bpc_[A-Za-z0-9]+$/.test(configuration))
    const portal = await this.stripe<{ url: string; customer: string }>('billing_portal/sessions', {
      customer: state.customer, return_url: origin + '/radar/',
      ...(configuration ? {configuration} : {}),
    })
    check(portal.customer === state.customer)
    delete state.cache
    return hostedURL(portal.url, 'billing')
  }

  async portal(origin: string): Promise<string> {
    this.validateOrigin(origin)
    return this.update(async state => {
      if (!state.customer) await this.sync(state)
      return this.manage(state, origin)
    })
  }
}
