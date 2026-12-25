import test from 'node:test'
import assert from 'node:assert/strict'
import { claimStage } from '../src/attribution.ts'

function store() {
  const values = new Map()
  const tx = { get: async k => values.get(k), put: async (k,v) => values.set(k,v) }
  return { transaction: run => run(tx), values }
}

test('activation, second monitor, checkout and entitlement retain one source and deduplicate', async () => {
  const db=store()
  assert.equal(await claimStage(db,'activated','linkedin'),'activated_linkedin')
  for (const stage of ['monitor_limit','solo_interest','first_checkout','first_entitlement']) {
    assert.equal(await claimStage(db,stage,'direct'),stage+'_linkedin')
    assert.equal(await claimStage(db,stage,'bluesky'),null)
  }
  assert.equal(await claimStage(db,'activated','share'),null)
})

test('untrusted referral text is discarded and earlier activation markers are respected', async () => {
  const db=store()
  db.values.set('activated',123)
  assert.equal(await claimStage(db,'activated','linkedin'),null)
  assert.equal(await claimStage(db,'first_checkout','https://example.org/?private=value'),'first_checkout_direct')
  assert.equal(db.values.get('acquisition_source'),'direct')
})
