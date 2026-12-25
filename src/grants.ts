/** Public, unauthenticated endpoints documented at https://grants.gov/api/api-guide */
export type Grant = {
  id: string
  number: string
  title: string
  agency: string
  code: string
  open: string
  close: string
  url: string
  summary: string
  floor: number | null
  ceiling: number | null
  eligibility: string[]
  categories: string[]
  costShare: boolean | null
}

type Fields = Record<string, unknown>

function fields(value: unknown): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid Grants.gov record')
  }
  return value as Fields
}

async function post(endpoint: 'search2' | 'fetchOpportunity', params: Fields): Promise<Fields> {
  const response = await fetch('https://api.grants.gov/v1/api/' + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(30_000),
    redirect: 'manual',
  })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error(`Grants.gov ${endpoint} returned HTTP ${response.status}`)
  }

  // Limit decompressed bytes even if Content-Length is missing or inaccurate.
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let json = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > 2 * 1024 * 1024) {
      await reader.cancel()
      throw new Error('Oversized Grants.gov response')
    }
    json += decoder.decode(value, { stream: true })
  }
  let payload: Fields
  try {
    payload = fields(JSON.parse(json + decoder.decode()))
  } catch {
    // JSON.parse errors can contain parts of a response, including a service token.
    throw new Error('Invalid Grants.gov response')
  }
  if (payload.errorcode !== 0) throw new Error(`Grants.gov ${endpoint} failed`)
  const data = fields(payload.data)
  for (const key of ['errorMsgs', 'errorMessages']) {
    if (Array.isArray(data[key]) && data[key].length) {
      throw new Error(`Grants.gov ${endpoint} reported errors`)
    }
  }
  return data
}

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…', bull: '•', shy: '',
}

function plain(value: unknown): string {
  if (typeof value !== 'string') return ''
  if (!/[<&]/.test(value)) return value.replace(/\s+/g, ' ').trim()
  return value
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?(?:p|br|li|h[1-6]|div|tr|td|ul|ol|hr)\b[^>]*>/gi, ' ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(#\d{1,7}|#x[\da-f]{1,6}|[a-z]{2,10});/gi, (full, name: string) => {
      if (!name.startsWith('#')) return Object.hasOwn(entities, name) ? (entities[name] ?? full) : full
      const n = name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : ' '
    })
    .replace(/\s+/g, ' ')
    .trim()
}

// These are the source's calendar dates, not midnight instants to shift between zones.
function date(value: unknown): string {
  if (typeof value !== 'string') return ''
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value)
  if (!match) return ''
  const iso = `${match[3]}-${match[1]}-${match[2]}`
  const stamp = Date.parse(iso)
  return Number.isFinite(stamp) && new Date(stamp).toISOString().startsWith(iso) ? iso : ''
}

function listing(hit: Fields): Grant {
  const id = String(hit.id)
  const title = plain(hit.title)
  const number = plain(hit.number)
  if (!/^[1-9]\d{0,11}$/.test(id) || !title || !number || hit.oppStatus !== 'posted') {
    throw new Error('Invalid Grants.gov listing')
  }
  return {
    id, number, title,
    agency: plain(hit.agency) || plain(hit.agencyName),
    code: plain(hit.agencyCode),
    open: date(hit.openDate),
    close: date(hit.closeDate),
    url: 'https://www.grants.gov/search-results-detail/' + id,
    summary: '', floor: null, ceiling: null, eligibility: [], categories: [], costShare: null,
  }
}

/** Callers must keep the previous directory on failure. Never publish a partial page. */
export async function listPosted(): Promise<Grant[]> {
  const items: Grant[] = []
  const seen = new Set<string>()
  let count: number | undefined
  for (let page = 0; page < 8; page++) {
    const data = await post('search2', {
      rows: 1000, startRecordNum: items.length, oppStatuses: 'posted', sortBy: 'openDate|desc',
    })
    const { hitCount, oppHits, startRecord } = data
    if (typeof hitCount !== 'number' || !Number.isSafeInteger(hitCount) || hitCount < 1 ||
        (count !== undefined && count !== hitCount) || startRecord !== items.length ||
        !Array.isArray(oppHits) || !oppHits.length || items.length + oppHits.length > hitCount) {
      throw new Error('Incomplete or changed Grants.gov page')
    }
    count = hitCount
    for (const hit of oppHits) {
      const item = listing(fields(hit))
      if (seen.has(item.id)) throw new Error('Duplicate Grants.gov listing')
      seen.add(item.id)
      items.push(item)
    }
    if (items.length === count) return items
  }
  throw new Error('Grants.gov pagination limit exceeded')
}

function dollars(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).trim()
  if (!/^\$?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)) return null
  const amount = Number(text.replace(/[$,]/g, ''))
  return amount > 0 && amount <= Number.MAX_SAFE_INTEGER ? amount : null
}

function labels(values: unknown): string[] {
  if (!Array.isArray(values)) return []
  return [...new Set(values.map(v => plain(fields(v).description)).filter(Boolean))]
}

export async function fetchDetail(item: Grant): Promise<Grant> {
  const data = await post('fetchOpportunity', { opportunityId: Number(item.id) })
  const details = fields(data.synopsis)
  if (String(data.id) !== item.id ||
      (details.opportunityId != null && String(details.opportunityId) !== item.id)) {
    throw new Error('Mismatched Grants.gov opportunity')
  }
  const summary = plain(details.synopsisDesc)
  return {
    ...item,
    summary: summary.length > 2500 ? summary.slice(0, 2499).trimEnd() + '…' : summary,
    floor: dollars(details.awardFloor),
    ceiling: dollars(details.awardCeiling),
    eligibility: labels(details.applicantTypes),
    categories: labels(details.fundingActivityCategories),
    costShare: typeof details.costSharing === 'boolean' ? details.costSharing : null,
  }
}
