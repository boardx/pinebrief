import { fetchDetail, listPosted, type Grant } from './grants.ts'

type Brief = { notices: Grant[], ids: string[], text: string, link: string }
const origin = 'https://pinebrief.boardx.us'
const campaign = 'utm_source=fediverse&utm_medium=social&utm_campaign=first10'
const day = 86_400_000
const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0 })

// Free text from the source is only used for screening. Never interpolate it into posts.
const agencies = new Map<string, [string, number]>([
  ['USDA-FS', ['USDA Forest Service', 0]],
  ['DOI-FWS', ['U.S. Fish and Wildlife Service', 0]],
  ['DOC-DOCNOAAERA', ['NOAA', 0]],
  ['DOI-USGS1', ['U.S. Geological Survey', 0]],
  ['EPA', ['EPA', 0]],
  ['ED', ['U.S. Department of Education', 1]],
  ['DOL-ETA', ['U.S. Department of Labor', 1]],
  ['HHS-HRSA', ['Health Resources and Services Administration', 2]],
  ['HHS-NIH11', ['National Institutes of Health', 2]],
  ['PAMS-SC', ['DOE Office of Science', 3]],
  ['NSF', ['National Science Foundation', 3]],
])
const topics = new Map([
  ['Natural Resources', 'natural resources'], ['Environment', 'the environment'],
  ['Education', 'education'], ['Health', 'health'], ['Employment, Labor and Training', 'workforce training'],
  ['Science and Technology and other Research and Development', 'science and technology research'],
])
const programs: [RegExp, string][] = [
  [/\bNOAA B-WET\b/i, 'watershed education through NOAA B-WET'],
  [/\bHealthy Tomorrows Partnership for Children\b/i, 'the Healthy Tomorrows Partnership for Children'],
  [/\bMaternal Health \(AIM\) Technical Assistance Center\b/i, 'the AIM maternal health technical assistance center'],
  [/\bHome Visiting Research\b/i, 'home visiting research'],
  [/\bStrengthening Community Colleges\b/i, 'community college training'],
  [/\bEarly Career Research Program\b/i, 'early career research'],
]

function restricted(s: string) {
  const words = s.normalize('NFKC').replace(/[^a-z0-9]+/gi, ' ')
  return /\b(?:invited|invitation|by invite|directed|earmark\w*|non ?competitive|without competition|limited competition|limited eligibility|limited to|restricted|sole source|single source|continuation|renewal|affiliated partner|notice of intent|designated recipients?|pre ?selected|selected applicants?|existing (?:recipients?|grantees?)|current (?:recipients?|grantees?)|only)\b/i.test(words)
}

function nonprofit(g: Grant) {
  return g.eligibility.some(label => /^Nonprofits having a 501\(c\)\(3\) status with the IRS\b/i.test(label))
}

function eligible(g: Grant) {
  // Skip truncated summaries, unclear applicant classes and imprecise or reversed awards.
  return !!g.summary && !g.summary.endsWith('…') && !restricted([g.summary, ...g.eligibility].join(' ')) &&
    (nonprofit(g) || g.eligibility.some(label => /^(?:Unrestricted\b|(?:Private|Public and State controlled) institutions of higher education$)/i.test(label))) &&
    g.ceiling !== null && g.ceiling > 0 && Number.isSafeInteger(g.ceiling) &&
    (g.floor === null || (Number.isSafeInteger(g.floor) && g.floor > 0 && g.floor <= g.ceiling))
}

function awards(g: Grant) {
  const cap = usd.format(g.ceiling!)
  if (g.floor === null) return 'up to ' + cap
  return g.floor === g.ceiling ? cap : usd.format(g.floor) + '–' + cap
}

function comparison(forest: Grant, weeds: Grant): Brief | null {
  if (![forest, weeds].every(g => eligible(g) && g.floor && g.costShare === false && nonprofit(g) &&
    g.categories.includes('Natural Resources'))) return null
  const text = 'Two USDA Forest Service grants in the Great Lakes Basin close on ' + date.format(Date.parse(forest.close)) +
    '. Forest restoration offers ' + awards(forest) + ' and cooperative weed management offers ' + awards(weeds) +
    '. Neither lists required cost sharing. Verify eligibility, including the weed program’s partnership requirements, in the notices.'
  return text.length < 345 ? { notices:[forest,weeds], ids: [forest.id, weeds.id], text, link: origin + '/compare/great-lakes?' + campaign } : null
}

function single(g: Grant): Brief | null {
  const agency = agencies.get(g.code)?.[0]
  const topic = programs.find(([pattern]) => pattern.test(g.title))?.[1] ??
    g.categories.map(category => topics.get(category)).find(Boolean)
  if (!agency || !topic || !eligible(g)) return null
  const share = g.costShare === null ? '' : g.costShare ? ' Cost sharing is required.' : ' No cost sharing is listed as required.'
  const text = agency + ' funding for ' + topic + ' closes on ' + date.format(Date.parse(g.close)) +
    '. The notice lists awards of ' + awards(g) + '.' + share +
    ' Verify eligibility, project scope and submission time in the official notice for opportunity ' + g.id + '.'
  return text.length < 345 ? { notices:[g], ids: [g.id], text, link: origin + '/?grant=' + g.id + '&' + campaign } : null
}

export async function verifiedBrief(used: string[], now = Date.now()): Promise<Brief | null> {
  const today = Math.floor(now / day) * day
  const seen = new Set(used)
  const candidates = (await listPosted()).filter(g => {
    const days = (Date.parse(g.close) - today) / day
    return !seen.has(g.id) && agencies.has(g.code) && Date.parse(g.open) <= today &&
      days >= 21 && days <= 120 && !restricted(g.title)
  })
  const forest = candidates.find(g => g.id === '363737')
  const weeds = candidates.find(g => g.id === '363753')
  let remaining = 5
  if (forest && weeds && forest.close === weeds.close && forest.code === 'USDA-FS' && weeds.code === 'USDA-FS' &&
      forest.number === 'USDA-FS-2026-GLRI-FR' && weeds.number === 'USDA-FS-2026-GLRI-CWMA' &&
      /Great Lakes.*Forest Restoration/i.test(forest.title) && /Great Lakes.*Cooperative Weed Management/i.test(weeds.title)) {
    remaining -= 2
    const pair = comparison(await fetchDetail(forest), await fetchDetail(weeds))
    if (pair) return pair
  }
  // Preserve newest-first order within each priority. Never split a failed comparison into a post.
  const singles = candidates.filter(g => g !== forest && g !== weeds)
    .sort((a, b) => agencies.get(a.code)![1] - agencies.get(b.code)![1])
  for (const item of singles.slice(0, remaining)) {
    const brief = single(await fetchDetail(item))
    if (brief) return brief
  }
  return null
}
