import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { regions, countries, marketName, territory } from '../public/markets.mjs'

test('all ISO markets and product regions have localized labels', () => {
  assert.equal(countries.length, 249)
  assert.equal(new Set(countries).size, countries.length)
  assert.equal(Object.keys(regions).length, 10)
  for (const area of Object.values(regions) as string[][]) {
    assert.equal(new Set(area).size, area.length)
    assert.ok(area.every(c => countries.includes(c)))
  }
  for (const code of ['global', ...Object.keys(regions), ...countries]) {
    assert.notEqual(marketName(code), code)
    assert.match(marketName(code, true), /\p{Script=Han}/u)
  }
  assert.equal(marketName('US'), 'United States')
  assert.equal(marketName('JP', true), '日本')
  assert.equal(marketName('global', true), '全球')
  assert.equal(marketName('unknown'), 'unknown')
})

test('an explicit market does not extend to neighbouring markets', () => {
  const us = { countries: ['US'], markets: [] }
  assert.equal(territory(us, 'US'), 'exact')
  assert.equal(territory(us, 'north-america'), 'subset')
  for (const other of ['CA', 'MX', 'latam', 'global']) assert.equal(territory(us, other), 'outside')
  assert.equal(territory({ countries: ['GE'] }, 'GE'), 'exact')
  assert.equal(territory({ countries: ['GE'] }, 'central-asia'), 'outside')
})

test('target regions and specific additional markets form a union', () => {
  const mixed = { markets: ['southeast-asia'], countries: ['BD','IN','AU'] }
  assert.equal(territory(mixed, 'southeast-asia'), 'exact')
  assert.equal(territory(mixed, 'ID'), 'region')
  assert.equal(territory(mixed, 'IN'), 'exact')
  assert.equal(territory(mixed, 'south-asia'), 'subset')
  assert.equal(territory(mixed, 'NZ'), 'outside')
  assert.equal(territory(mixed, 'PK'), 'outside')
  assert.equal(territory({ markets:['europe'], countries:['IE'] }, 'IE'), 'exact')
  assert.equal(territory({ markets:['central-asia'] }, 'UZ'), 'region')
  assert.equal(territory({ markets:['east-asia'] }, 'JP'), 'region')
  assert.equal(territory({ markets:['oceania'] }, 'NZ'), 'region')
  assert.equal(territory({ markets:['latam'] }, 'BR'), 'region')
})

test('overlapping markets do not imply full coverage of either region', () => {
  const mena = { markets: ['mena'] }
  const africa = { markets: ['africa'] }
  assert.equal(territory(mena, 'EG'), 'region')
  assert.equal(territory(africa, 'EG'), 'region')
  assert.equal(territory(mena, 'africa'), 'subset')
  assert.equal(territory(africa, 'mena'), 'subset')
  assert.equal(territory(africa, 'AE'), 'outside')
  assert.equal(territory(mena, 'KE'), 'outside')
})

test('an unknown mandate is distinct from global, no filter and an invalid filter', () => {
  assert.equal(territory({}, ''), 'all')
  assert.equal(territory({}, 'US'), 'unknown')
  assert.equal(territory({ markets:['not-a-region'] }, 'europe'), 'unknown')
  for (const code of ['IN', 'africa', 'global']) assert.equal(territory({ markets:['global'] }, code), 'global')
  for (const code of ['ZZ', 'constructor', '__proto__']) assert.equal(territory({ markets:['global'] }, code), 'outside')
})

test('investor evidence uses supported markets and preserves explicit mandates', () => {
  const dir = new URL('../research/investors/', import.meta.url)
  for (const file of readdirSync(dir).filter(f => f.endsWith('.json'))) {
    const entries = JSON.parse(readFileSync(new URL(file, dir), 'utf8'))
    for (const r of entries) {
      for (const c of r.countries) assert.equal(territory(r, c), 'exact', r.name + ' ' + c)
      for (const m of r.markets) assert.equal(territory(r, m), m === 'global' ? 'global' : 'exact', r.name + ' ' + m)
    }
  }
})
