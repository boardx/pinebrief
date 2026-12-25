import assert from 'node:assert/strict'
import test from 'node:test'
import { ranked } from '../public/match.mjs'

const base = {
  name: 'Lumière Capital', type: 'vc', access: 'apply', markets: [], countries: ['KE'],
  focus: 'Inclusive health platforms for hospitals', focusZh: '医院数字化和医疗服务',
  people: [{ name: "Nora O’Neal" }], stages: ['seed'], sectors: ['health'],
  check: { currency: 'USD', min: 50000, max: 100000 },
}
const find = { market: 'KE', stage: 'seed', sector: 'health', amount: 75000, currency: 'USD' }
const variants = (changes: Record<string, unknown>[]) => changes.map(change => ({ ...base, ...change }))

test('empty criteria preserve original records, order and ties', () => {
  const entries = Object.freeze(variants([{ sectors: [] }, { check: null }, { stages: [] }]))
  for (const options of [undefined, {}, { market: '', q: '  ', sector: '', amount: '', currency: 'EUR', strict: true }]) {
    assert.deepEqual(ranked(entries, options), entries.map(record => ({ record, score: 0, reasons: [], unknown: [] })))
  }
  assert.equal(ranked(entries)[0].record, entries[0])
})

test('filter geography, exact rounds, sector, type and access independently', () => {
  const entries = variants([
    { countries: ['UG'] }, { stages: ['pre-seed'] }, { sectors: ['fintech'] },
    { type: 'network' }, { access: 'info' }, {},
  ])
  const rows = ranked(entries, { ...find, type: 'vc', access: 'apply' })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].record, entries.at(-1))
  assert.deepEqual(rows[0].reasons, ['exact', 'stage', 'sector', 'amount'])
  assert.deepEqual(rows[0].unknown, [])
})

test('specificity wins, then regional, global and missing evidence', () => {
  const entries = variants([
    { countries: [], stages: [], sectors: [], check: null }, { stages: [] },
    { countries: [], markets: ['global'] }, { countries: [], markets: ['africa'] },
    { sectors: ['general'] }, {},
  ])
  const rows = ranked(entries, find)
  assert.deepEqual(rows.map(r => r.record), [...entries].reverse())
  assert.deepEqual(rows[1].reasons, ['exact', 'stage', 'general', 'amount'])
  assert.equal(rows[2].reasons[0], 'region')
  assert.equal(rows[3].reasons[0], 'global')
  assert.deepEqual(rows[4].unknown, ['stage'])
  assert.deepEqual(rows[5].unknown, ['market', 'stage', 'sector', 'amount'])
  assert.equal(ranked(entries, { ...find, strict: true }).length, 4)
  assert.equal(ranked(entries, { market: 'KE', strict: true }).length, 5)
})

test('partial coverage of a region requires confirmation', () => {
  const entries = variants([{}, { countries: [], markets: ['mena'] }, { countries: [], markets: ['africa'] }])
  const rows = ranked(entries, { market: 'africa' })
  assert.equal(rows[0].record, entries[2])
  assert.deepEqual(rows.slice(1).map(r => r.unknown), [['subset'], ['subset']])
  assert.equal(ranked(entries, { market: 'africa', strict: true }).length, 1)
  assert.equal(ranked(entries, { market: 'NG' }).length, 1)
})

test('compare inclusive native-currency checks and never infer missing bounds', () => {
  const candidates = variants([
    { check: null }, { check: { currency: 'EUR', min: 1, max: 10 } },
    { check: { ...base.check, max: null } }, { check: { ...base.check, min: null } },
    { check: { ...base.check, min: 75000, max: 75000 } }, {},
  ])
  const rows = ranked(candidates, { ...find, currency: 'usd', amount: '75000' })
  assert.equal(rows.length, 6)
  assert.ok(rows.slice(0, 2).every(r => r.reasons.includes('amount')))
  assert.ok(rows.slice(2).every(r => r.unknown.join() === 'amount'))
  for (const amount of [50000, 100000]) {
    const strict = ranked(candidates, { ...find, amount, strict: true })
    assert.equal(strict.length, 1)
    assert.equal(strict[0].record, candidates[5])
  }
  const below = ranked(candidates, { ...find, amount: 49999 }).map(r => r.record)
  assert.deepEqual(below, [candidates[0], candidates[1], candidates[3]])
  const above = ranked(candidates, { ...find, amount: 100001 }).map(r => r.record)
  assert.deepEqual(above, [candidates[0], candidates[1], candidates[2]])
  assert.equal(ranked(candidates, { amount: 75000, strict: true }).length, 0)
})

test('search names, people, thesis, country and region labels in English and Chinese', () => {
  const entries = variants([{}, { countries: [], markets: ['africa'] }])
  for (const q of ['lumIÈRe', 'lumiere CAPITAL', "nora o'neal", '医院数字化', 'HOSPITALS', '医疗 Nora']) {
    assert.equal(ranked(entries, { q }).length, 2, q)
  }
  for (const q of ['ke', 'Kenya', '肯尼亚', 'africa', '非洲']) {
    assert.equal(ranked(entries, { q }).length, 1, q)
  }
  assert.deepEqual(ranked(entries, { q: 'HK' }), [])
  assert.deepEqual(ranked(entries, { q: 'Kenya', sector: 'software' }), [])
})

test('indicative check limits and partially known stages flag exceptions for review',()=>{
 const entries=variants([{partialStage:true,check:{...base.check,indicative:true}}])
 const filters={stage:'pre-seed',amount:120000,currency:'USD'}
 assert.deepEqual(ranked(entries,filters)[0].unknown,['stage','amount'])
 assert.equal(ranked(entries,{...filters,strict:true}).length,0)
})
