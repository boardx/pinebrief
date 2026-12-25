import {campaign} from '../scripts/campaign.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import seed from '../src/seed.json' with {type:'json'}
const now=Date.parse(seed.syncedAt)
const status={source:'live',syncedAt:seed.syncedAt,ok:true,failures:0}
const base='https://pinebrief.boardx.us'
test('only use active, verified pairs and distinct public campaign links',()=>{
  const d=campaign(status,seed.items,base,now)
  assert.ok(d)
  assert.ok(d.linkedin.includes('$600,000') && d.linkedin.includes('utm_source=linkedin'))
  assert.ok(d.bluesky.length<=300 && d.bluesky.includes('utm_source=bluesky'))
  assert.equal(d.id,campaign(status,[...seed.items].reverse(),base,now).id)
  assert.equal(campaign({...status,stale:true},seed.items,base,now),null)
  assert.equal(campaign(status,seed.items,base,now+86400000),null)
  assert.equal(campaign(status,seed.items.map(g=>({...g,costShare:true})),base,now),null)
})
