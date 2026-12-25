import {gunzipSync} from 'node:zlib'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {assemble} from '../scripts/build-registry.mjs'
const {records,stats,credit}=JSON.parse(readFileSync('public/registry.json','utf8'))
test('all registry rows reproduce their original evidence and reference',()=>{
  const original=new Map(readdirSync('research/registry').filter(f=>f.endsWith('.json')).flatMap(f=>JSON.parse(readFileSync('research/registry/'+f,'utf8'))).map(r=>[r.id,r]))
  assert.equal(stats.total+stats.excluded,original.size)
  assert.deepEqual(stats,JSON.parse(readFileSync('public/registry-meta.json','utf8')))
  assert.equal(new Set(records.map(r=>r.id)).size,records.length)
  assert.ok(stats.tiers.filing+stats.tiers.classification>=10000)
  assert.ok(stats.offices>60)
  assert.match(credit,/creativecommons.org/)
  for(const {tier,...r} of records){
    assert.deepEqual(r,original.get(r.id))
    assert.ok(['filing','classification','directory'].includes(tier))
    if(r.authority==='VC List')assert.equal(tier,'directory')
    assert.ok(r.asOf<=new Date().toISOString().slice(0,10))
  }
})
test('separate same-name legal filings survive but resale leads, bad URLs and invalid dates do not',()=>{
  const twins=records.filter(r=>r.name==='RIVERSIDE PARTNERS, LLC').map(({tier,...r})=>r)
  assert.equal(twins.length,2)
  const row=twins[0]
  const secondary={...row,id:'test-9',authority:'VC List',name:'Riverside Partners'}
  assert.equal(assemble([...twins,secondary]).records.length,2)
  for(const invalid of [{site:'javascript:alert(1)'},{site:'https://127.0.0.1/'},{asOf:'2099-01-01'},{contact:'private'}])assert.throws(()=>assemble([{...row,...invalid}]))
  assert.throws(()=>assemble([row,row]))
})

test('the Cloudflare upload decodes byte-for-byte to the reviewed directory',()=>{
  assert.ok(gunzipSync(readFileSync('public/registry.bin')).equals(readFileSync('public/registry.json')))
})
