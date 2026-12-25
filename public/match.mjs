import { territory, marketName } from './markets.mjs'

const clean = v => typeof v === 'string' ? v.trim() : ''
const normalize = v => clean(v).normalize('NFKD').toLowerCase()
  .replace(/\p{M}/gu, '').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

function searchable(record) {
  const areas = [...(record.markets ?? []), ...(record.countries ?? [])]
  return normalize([
    record.name, record.focus, record.focusZh,
    ...(record.people ?? []).map(person => person.name),
    ...areas.flatMap(area => [area, marketName(area), marketName(area, true)]),
    ...(record.stages ?? []), ...(record.sectors ?? []),
  ].join(' '))
}

function ticket(check, amount, currency) {
  if (!currency || currency !== check?.currency) return 'unknown'
  const low = check.min, high = check.max
  const hasLow = Number.isSafeInteger(low) && low > 0
  const hasHigh = Number.isSafeInteger(high) && high > 0
  if (hasLow && hasHigh && low > high) return 'unknown'
  if ((hasLow && amount < low) || (hasHigh && amount > high)) return check.indicative ? 'unknown' : 'outside'
  // A published ceiling alone cannot establish that a smaller check is offered.
  return hasLow && hasHigh ? 'match' : 'unknown'
}

// Points order evidence, never the chance of receiving an investment.
const weights = { exact: 5, region: 3, global: 1, stage: 2, sector: 2, general: 1, amount: 2 }

export function ranked(records, filters = {}) {
  const query = normalize(filters.q).split(' ').filter(Boolean)
  const rawMarket = clean(filters.market)
  const market = rawMarket.length === 2 ? rawMarket.toUpperCase() : rawMarket.toLowerCase()
  const stage = clean(filters.stage), sector = clean(filters.sector)
  const type = clean(filters.type), access = clean(filters.access)
  const amount = Number(filters.amount), currency = clean(filters.currency).toUpperCase()
  const rows = []
  for (const record of records) {
    if ((type && record.type !== type) || (access && record.access !== access)) continue
    if (query.length) {
      const terms = ' ' + searchable(record) + ' '
      // Keep two-letter country codes distinct from fragments of longer words.
      if (!query.every(q => /^[a-z]{1,2}$/.test(q) ? terms.includes(' ' + q + ' ') : terms.includes(q))) continue
    }
    const reasons = [], unknown = []
    const reach = territory(record, market)
    if (reach === 'outside') continue
    if (reach === 'subset') unknown.push('subset')
    else if (reach === 'unknown') unknown.push('market')
    else if (reach !== 'all') reasons.push(reach)
    if (stage) {
      if (!record.stages?.length) unknown.push('stage')
      else if (record.stages.includes(stage)) reasons.push('stage')
      else if(record.partialStage)unknown.push('stage')
      else continue
    }
    if (sector) {
      if (!record.sectors?.length) unknown.push('sector')
      else if (record.sectors.includes(sector)) reasons.push('sector')
      else if (record.sectors.includes('general')) reasons.push('general')
      else continue
    }
    if (Number.isFinite(amount) && amount > 0) {
      const size = ticket(record.check, amount, currency)
      if (size === 'outside') continue
      if (size === 'unknown') unknown.push('amount')
      else reasons.push('amount')
    }
    if (filters.strict === true && unknown.length) continue
    // One gap outweighs all positive points. Stable sorting preserves editorial ties.
    const score = reasons.reduce((sum, reason) => sum + weights[reason], 0) - 12 * unknown.length
    rows.push({ record, reasons, unknown, score })
  }
  return rows.sort((a, b) => b.score - a.score)
}
