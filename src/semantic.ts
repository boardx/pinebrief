import type { Grant } from './grants.ts'
import { isId, text } from './logic.ts'

// The directory matches literal substrings with OR. Avoid stand-alone words
// such as "school", "health" and "water" that drown out the requested topic.
const topics: Array<[RegExp, string[]]> = [
  [/\b(clean(?:ing)? (?:up )?(?:rivers?|streams?|water)|water quality|watersheds?|river restoration|stream restoration|water pollution)\b/,
    ['water quality','watershed','stormwater','riparian','stream restoration','nonpoint source','water resources']],
  [/\b(keep(?:ing)? (?:kids|children|students) in school|stay in school|dropout|absenteeism|school attendance|truancy)\b/,
    ['dropout prevention','chronic absenteeism','school attendance','school completion','student retention','graduation rate']],
  [/\b(rural (?:health|healthcare|hospital|clinic|medicine)|health(?:care| care)? in rural|rural telehealth)\b/,
    ['rural health','rural hospital','rural clinic','rural medicine','rural telehealth','rural providers','critical access hospital']],
  [/\b(wildfires?|wildland fires?|forest fires?|fire mitigation|fire prevention|fire resilience)\b/,
    ['wildfire','wildland fire','hazardous fuels','prescribed fire','fuel reduction','fire resilience','post-fire']],
  [/\b(tree planting|plant(?:ing)? (?:more |urban )?trees|reforestation|forest restoration|urban forestry|tree canopy)\b/,
    ['reforestation','forest restoration','tree canopy','urban forestry','planting trees','afforestation','forest health']],
  [/\b(food access|food (?:in)?security|hunger|food deserts?|food (?:bank|pantry|pantries)|access to (?:healthy )?food)\b/,
    ['food insecurity','food security','nutrition assistance','food desert','food bank','food pantry','hunger relief']],
  [/\b(mental health|behavioral health|youth counseling|student counseling)\b/,
    ['mental health','behavioral health','mental illness','psychological services','psychiatric care']],
  [/\b(affordable housing|homelessness|unhoused|housing insecurity|housing stability|prevent eviction)\b/,
    ['affordable housing','homeless','housing assistance','supportive housing','eviction prevention','shelter services']],
  [/\b(job training|job skills|workforce development|career training|job readiness|reskilling|upskilling)\b/,
    ['workforce development','job training','apprenticeship','employment training','vocational training','career pathways']],
  [/\b(clean energy|renewable energy|solar (?:energy|power)|energy efficiency)\b/,
    ['renewable energy','clean energy','solar power','photovoltaic','energy efficiency','wind energy','energy storage']],
  [/\b(maternal health|pregnan(?:cy|t)|prenatal care|new mothers|healthy babies)\b/,
    ['maternal health','maternal mortality','prenatal','postpartum','perinatal','infant health','newborn']],
  [/\b(stem education|science education|math education|teach(?:ing)? science|teach(?:ing)? math)\b/,
    ['stem education','science education','stem learning','mathematics education','stem training','science literacy']],
]

/** Preserve explicit alternatives first, then interleave related terms across topics. */
export function expand(q: string): string[] {
  const result: string[] = []
  const used = new Set<string>()
  function add(phrase: string) {
    const key = phrase.toLowerCase()
    if (!phrase || used.has(key) || result.length === 8 || [...result,phrase].join(',').length > 120) return
    result.push(phrase)
    used.add(key)
  }
  const query = text(q, 120)
  for (const phrase of query.split(',')) add(phrase.trim())
  const normalized = query.toLowerCase().replace(/[-\s]+/g, ' ')
  const groups = topics.filter(([pattern]) => pattern.test(normalized))
  for (let i = 0; groups.some(([, alternatives]) => i < alternatives.length); i++) {
    for (const [, alternatives] of groups) if (alternatives[i]) add(alternatives[i])
  }
  return result
}

const model = '@cf/baai/bge-base-en-v1.5'
const dimensions = 768
const batchSize = 20

function vectorIndex(env: Env) {
  const index = (env as Env & {VECTORS?: VectorizeIndex}).VECTORS
  if (!index || !env.AI) throw new Error('Semantic search bindings unavailable')
  return index
}

async function embed(env: Env, inputs: string[]): Promise<number[][]> {
  // Queries and documents must use the same model and pooling mode.
  const result = await env.AI.run(model, {text: inputs, pooling: 'cls'})
  if (!('data' in result) || !Array.isArray(result.data) || result.data.length !== inputs.length ||
      result.data.some(v => !Array.isArray(v) || v.length !== dimensions || !v.every(Number.isFinite))) {
    throw new Error('Invalid embedding batch')
  }
  return result.data
}

/** Upserts make retries safe. The caller owns scheduling and backoff. */
export async function indexGrants(env: Env, items: Grant[]): Promise<void> {
  if (!items.length) return
  const index = vectorIndex(env)
  if (items.some(g => !isId(g.id))) throw new Error('Invalid opportunity ID')
  const unique = [...new Map(items.map(g => [g.id, g])).values()]
  for (let start = 0; start < unique.length; start += batchSize) {
    const batch = unique.slice(start, start + batchSize)
    // Keep source excerpts short for the 512-token model. No workspace data is indexed.
    const vectors = await embed(env, batch.map(g => text([g.title, ...g.categories, g.summary].join('. '), 480)))
    await index.upsert(batch.map(({id}, i) => ({id, values:vectors[i]})))
  }
}

/** Return ranked candidates only. The authoritative directory enforces dates and filters. */
export async function similar(env: Env, q: string): Promise<string[]> {
  const phrase = text(q, 120)
  if (!phrase) return []
  const index = vectorIndex(env)
  const [vector] = await embed(env, [phrase])
  const {matches} = await index.query(vector, {topK:30,returnMetadata:'none',returnValues:false})
  return [...new Set(matches.map(m => m.id).filter(isId))].slice(0,30)
}
