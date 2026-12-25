import assert from 'node:assert/strict'
import test from 'node:test'
import {grantEntry,investorDirectory,investorIds,investors,profilePage} from '../src/investors.ts'
import {ranked} from '../public/match.mjs'
test('legacy grant links and subscription confirmations still resolve to the radar',()=>{
 for (const k of ['checkout','offer','grant','track','monitor','topic'])
  assert.equal(grantEntry(new URL('https://pinebrief.boardx.us/?'+k+'=1')),true)
 for (const k of ['investor','lang','utm_source'])
  assert.equal(grantEntry(new URL('https://pinebrief.boardx.us/?'+k+'=1')),false)
})
test('investor summaries, language and public links agree with the directory',async()=>{
 const payload=await investorDirectory().json() as {stats:{profiles:number},records:unknown[]}
 assert.equal(payload.stats.profiles,investorIds.length)
 assert.equal(payload.stats.profiles,new Set(investorIds).size)
 assert.equal(profilePage('does-not-exist',false).status,404)
 for(const record of investors){
  const html=await profilePage(record.id,true).text()
  assert.ok(html.includes(record.focusZh)&&html.includes('investor='+record.id))
 }
})
test('strict filters never convert unknown amounts or per-company capital into first checks',()=>{
 const matches=ranked(investors,{market:'KE',amount:500000,currency:'USD',strict:true,stage:'series-a',sector:'climate'})
 assert.ok(matches.some(v=>v.record.id==='enza-capital'))
 assert.equal(ranked(investors,{q:'Point Nine',currency:'USD',amount:1500000,strict:true}).length,0)
})
