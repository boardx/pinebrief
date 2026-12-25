import test from 'node:test'
import {strict as assert} from 'node:assert'
import {brief, criteria, terms, matchReasons, parseSummary, isId} from '../src/logic.ts'
import seed from '../src/seed.json' with {type:'json'}
const item=seed.items[1]
test('keyword alternatives are unique, bounded, and grant-specific',()=>{
  const f=criteria({q:'forest, STORMWATER , forest , space flight',category:'Natural Resources',min:500000,noShare:true})
  assert.deepEqual(terms(f.q),['forest','stormwater','space flight'])
  assert.equal(matchReasons(item,f)[0],'Matched forest, stormwater')
  assert.equal(terms('1,2,3,4,5,6,7,8,9').length,8)
})
test('invalid values cannot become SQL identifiers',()=>{
  const f=criteria({min:-10,within:-1,noShare:'yes',sort:'recent;drop table',q:'a'.repeat(900)})
  assert.equal(f.min,0)
  assert.equal(f.sort,'recent')
  assert.equal(f.within,0)
  assert.equal(f.q.length,120)
  assert.equal(f.noShare,false)
  for(const id of ['0','-1','1 OR 1=1',1,{},''])assert.equal(isId(id),false)
})
test('scheduling handles calendar boundaries, missing dates and restrictions',()=>{
  const g={...item,title:'Local streams',summary:'',close:'2027-01-02'}
  const now=Date.parse('2026-12-31T23:59:59Z')
  assert.equal(brief(g,now).remaining,2)
  assert.equal(brief({...g,close:''},now).remaining,null)
  assert.equal(brief({...g,close:'2026-12-29'},now).flag,'Past the listed deadline')
  assert.equal(brief({...g,title:'Invitation only'},now).flag,'Check invitation restrictions')
  assert.ok(brief({...g,costShare:true},now).tasks[1].includes('matching funds'))
})
test('AI prose cannot supply amounts or links',()=>{
  assert.equal(parseSummary('The award is $55500 and the deadline has passed.'),null)
  assert.equal(parseSummary('Look here https://example.org for some advice.'),null)
  assert.ok(parseSummary('Funding supports restoration work on streams.'))
})
