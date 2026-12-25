import { priceCatalog } from './billing.ts'

// Read-only aggregate for /api/ops. Never list account-wide invoices, charges, balances or payouts.
type Config = Pick<Env, 'STRIPE_SECRET_KEY' | 'STRIPE_PRICE_SOLO' | 'STRIPE_PRICE_CONSULTANT' | 'STRIPE_PRICE_STUDIO'>
type Page<T> = { data: T[]; has_more: boolean; next_page?: string | null }
type Subscription = {
  id: string; livemode: boolean; customer: string; metadata?: { pinebrief_workspace?: string }
  items: Page<{ price: { id: string; currency: string; livemode: boolean; unit_amount: number } }>
}
type Invoice = {
  id: string; livemode: boolean; customer: string; currency: string; status: string
  amount_paid: number; status_transitions: { paid_at: number }
  parent?: { subscription_details?: { subscription: string; metadata?: { pinebrief_workspace?: string } } }
  lines: Page<{ pricing?: { price_details?: { price?: string } } }>
}
type InvoicePayment = {
  livemode: boolean; invoice: string; status: string; amount_paid: number; currency: string
  payment: { type: string; payment_intent?: {
    status: string; livemode: boolean; customer: string; currency: string; amount_received: number
    latest_charge?: {
      id: string; paid: boolean; captured: boolean; customer: string; livemode: boolean; currency: string
      amount_captured: number; amount_refunded: number
    }
  } }
}

const apiVersion = '2026-12-16.endive'
const workspace = /^[a-f0-9]{64}$/
const cents = (n: number) => Number.isSafeInteger(n) && n >= 0

export async function settlementReport(env: Config) {
  const now = Math.floor(Date.now() / 1000)
  const since = now - 30 * 86400
  const unknown = {
    currency: 'usd', since, asOf: now, stripeAvailableCents: null, bankPayoutCents: null,
    paidInvoices: null, grossPaidCents: null, refundedCents: null, afterRefundsCents: null,
  }
  const key = env.STRIPE_SECRET_KEY
  const prices = priceCatalog(env)
  if (!key || !/^(sk|rk)_live_[A-Za-z0-9]+$/.test(key) || !prices.size) {
    return { status: 'unconfigured', ...unknown }
  }

  // Bound work on the admin route. Expose only validated subtotals if a scan is incomplete.
  const signal = AbortSignal.timeout(6000)
  let requests = 0
  async function get<T>(path: string, params: Record<string,string>): Promise<Page<T>> {
    if (++requests > 32 || signal.aborted) throw new Error('Budget')
    const response = await fetch('https://api.stripe.com/v1/' + path + '?' + new URLSearchParams(params), {
      method: 'GET', headers: { Authorization: 'Bearer ' + key, 'Stripe-Version': apiVersion },
      redirect: 'manual', signal,
    })
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      throw new Error('Provider unavailable')
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let size = 0, body = ''
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if ((size += value.byteLength) > 2 * 1024 * 1024) {
        await reader.cancel()
        throw new Error('Oversized page')
      }
      body += decoder.decode(value, { stream: true })
    }
    const page: Page<T> = JSON.parse(body + decoder.decode())
    if (!Array.isArray(page?.data) || typeof page.has_more !== 'boolean') throw new Error('Invalid page')
    return page
  }

  const invoices = new Set<string>(), charges = new Set<string>(), subscriptions = new Set<string>()
  let gross = 0, refunds = 0, paid = 0
  let incomplete = false
  async function collect(invoice: Invoice, sub: Subscription) {
    const scope = invoice.parent?.subscription_details
    const paidAt = invoice.status_transitions?.paid_at
    if (!Number.isSafeInteger(paidAt)) return false
    if (paidAt < since || paidAt > now) return true
    if (!/^in_[A-Za-z0-9]+$/.test(invoice.id) || invoices.has(invoice.id) ||
        invoice.livemode !== true || invoice.status !== 'paid' || invoice.currency !== 'usd' ||
        scope?.subscription !== sub.id || scope.metadata?.pinebrief_workspace !== sub.metadata?.pinebrief_workspace ||
        invoice.customer !== sub.customer || !cents(invoice.amount_paid)) return false
    invoices.add(invoice.id)
    if (invoice.amount_paid === 0) return true
    if (invoice.lines?.has_more !== false || !invoice.lines.data?.length ||
        !invoice.lines.data.every(line => prices.has(line.pricing?.price_details?.price ?? ''))) return false

    // The product uses one automatically captured card payment per invoice. Do not infer cash
    // from an invoice manually marked paid, from shared charges, or from a payment redirect.
    const payments = await get<InvoicePayment>('invoice_payments', {
      invoice: invoice.id, status: 'paid', limit: '2', 'expand[]': 'data.payment.payment_intent.latest_charge',
    })
    if (payments.has_more || payments.data.length !== 1) return false
    const p = payments.data[0]
    const pi = p.payment?.payment_intent
    const ch = pi?.latest_charge
    const amount = invoice.amount_paid
    if (p.invoice !== invoice.id || p.livemode !== true || p.currency !== 'usd' || p.status !== 'paid' ||
        p.amount_paid !== amount || p.payment.type !== 'payment_intent' || pi?.status !== 'succeeded' ||
        pi.livemode !== true || pi.currency !== 'usd' || pi.customer !== sub.customer || pi.amount_received !== amount ||
        ch?.livemode !== true || ch.currency !== 'usd' || ch.customer !== sub.customer ||
        !/^ch_[A-Za-z0-9]+$/.test(ch.id) || charges.has(ch.id) || ch.paid !== true ||
        ch.captured !== true || ch.amount_captured !== amount || !cents(ch.amount_refunded) ||
        ch.amount_refunded > amount || !cents(gross + amount)) return false
    charges.add(ch.id)
    paid++
    gross += amount
    refunds += ch.amount_refunded
    return true
  }

  try {
    let page = ''
    do {
      const results = await get<Subscription>('subscriptions/search', {
        query: '-metadata["pinebrief_workspace"]:null', limit: '25', ...(page ? { page } : {}),
      })
      for (const sub of results.data) {
        const price = sub.items?.data?.[0]?.price
        if (sub.livemode !== true || !/^sub_[A-Za-z0-9]+$/.test(sub.id) || subscriptions.has(sub.id) ||
            !/^cus_[A-Za-z0-9]+$/.test(sub.customer) || !workspace.test(sub.metadata?.pinebrief_workspace ?? '') ||
            sub.items.has_more !== false || sub.items.data.length !== 1 || !price || price.livemode !== true ||
            price.currency !== 'usd' || !prices.has(price.id) || price.unit_amount !== prices.get(price.id)?.cents) {
          incomplete = true
          continue
        }
        subscriptions.add(sub.id)
        let after = ''
        do {
          // Filter by paid_at locally. Filtering by created would drop late payments.
          const list = await get<Invoice>('invoices', {
            subscription: sub.id, status: 'paid', limit: '25', ...(after ? { starting_after: after } : {}),
          })
          for (const invoice of list.data) if (!await collect(invoice, sub)) incomplete = true
          after = list.has_more ? list.data.at(-1)?.id ?? '' : ''
          if (list.has_more && !/^in_[A-Za-z0-9]+$/.test(after)) { incomplete = true; break }
        } while (after)
      }
      page = results.has_more ? results.next_page ?? '' : ''
      if (results.has_more && (!page || typeof page !== 'string')) incomplete = true
    } while (page && typeof page === 'string')
  } catch {
    if (!paid && requests <= 32) return { status: 'unavailable', ...unknown }
    incomplete = true
  }
  const amounts = {
    paidInvoices: paid, grossPaidCents: gross, refundedCents: refunds, afterRefundsCents: gross - refunds,
  }
  return incomplete
    ? { status: 'partial', ...unknown, verifiedSubset: amounts }
    : { status: 'ok', ...unknown, ...amounts }
}
