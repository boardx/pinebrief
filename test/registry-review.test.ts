import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {prepareReview} from '../scripts/registry-review.mjs'

const day='2026-12-24'
const next='2026-12-25'
const record=(id:string,country='GB',kind='vc',site='https://'+id+'.investors.org/')=>({
  id,country,kind,site,name:id,authority:'Primary register',ref:id,asOf:day,
  source:'https://regulator.org/entries/'+id,basis:'Manager listing',tier:'filing',
})
const countries='US GB DE JP ZA KE FR BR IN SG AU CA'.split(' ')
const records=Array.from({length:36},(_,i)=>record('lead-'+String(i).padStart(2,'0'),countries[i%12]))
type Lead=ReturnType<typeof record>&{status:string,domain:string}

test('prioritises VC and angel routes, covers distinct office countries and only schedules leads',()=>{
  const input=[...records.slice(0,10),record('angel','AU','angel'),record('group','CA','network'),
    record('earlier','US','vc'),record('a-pe','KR','pe'),record('a-corp','ZA','corporate')]
  const {queue}=prepareReview(input,[],{},day)
  assert.equal(queue.count,12)
  assert.equal(queue.officeCountries,12)
  assert.equal(queue.status,'unverified')
  assert.ok(queue.records.every((r:Lead)=>r.status==='unverified'&&['vc','network','angel'].includes(r.kind)))
  assert.ok(queue.records.some((r:Lead)=>r.kind==='network'))
  assert.ok(queue.records.some((r:Lead)=>r.kind==='angel'))
  assert.ok(input.every(r=>!('status' in r)))
})

test('filters known profile sources, official routes, team and evidence domains, unsafe and duplicate sites',()=>{
  const profiles=[{source:'https://WWW.firm.org/',route:'https://pitch.route.co.uk/',
    people:[{url:'https://team.org/bio'}],evidence:['https://evidence.org/'],check:{url:'https://terms.org/us'}}]
  const urls=['https://firm.org','https://blog.firm.org','https://route.co.uk','https://team.org',
    'https://evidence.org','https://terms.org','https://investor.podbean.com','http://insecure.org',
    'https://user:pass@hidden.org','https://192.168.1.12','https://test.local','',
    'https://otherfirm.org','https://www.otherfirm.org/a','https://partner.otherfirm.org',
    'https://another.co.uk']
  const {queue}=prepareReview(urls.map((u,i)=>record('firm-'+i,'GB','vc',u)),profiles,{},day)
  assert.deepEqual(queue.records.map((r:Lead)=>r.domain).sort(),['another.co.uk','otherfirm.org'])
})

test('UTC reruns are stable and new days prioritise fresh domains even when registry order changes',()=>{
  const first=prepareReview(records,[],{},day)
  const again=prepareReview([...records].reverse(),[],first.progress,day)
  assert.deepEqual(again,first)
  const tomorrow=prepareReview(records,[],again.progress,next)
  assert.equal(new Set([...first.queue.records,...tomorrow.queue.records].map(r=>r.domain)).size,24)
  assert.deepEqual(prepareReview(records,[],tomorrow.progress,next),tomorrow)
  const added=prepareReview(records,[{source:first.queue.records[0].site}],first.progress,day)
  assert.equal(added.queue.count,12)
  assert.ok(!added.queue.records.some((r:Lead)=>r.id===first.queue.records[0].id))
  assert.throws(()=>prepareReview(records,[],tomorrow.progress,day),/newer/)
})

test('standalone command writes only local proposals and scheduling history from offline fixtures',t=>{
  const root=mkdtempSync(join(tmpdir(),'pinebrief-review-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  for(const dir of ['scripts','public','research/investors'])mkdirSync(join(root,dir),{recursive:true})
  const script=join(root,'scripts/registry-review.mjs')
  copyFileSync(new URL('../scripts/registry-review.mjs',import.meta.url),script)
  const deep=join(root,'research/investors/deep.json'), publicFile=join(root,'public/registry.json')
  const json=JSON.stringify([{source:records[0].site}])
  const source=JSON.stringify({stats:{total:records.length},records,credit:'Test licence'})
  writeFileSync(deep,json)
  writeFileSync(publicFile,source)
  const run=()=>execFileSync(process.execPath,[script],{cwd:root,encoding:'utf8'})
  const summary=JSON.parse(run())
  assert.equal(summary.count,12)
  const output=join(root,'.local/registry/review-next.json')
  const first=readFileSync(output,'utf8')
  const queue=JSON.parse(first)
  assert.equal(queue.credit,'Test licence')
  assert.ok(queue.records.every((r:Lead)=>r.id!==records[0].id&&r.status==='unverified'))
  run()
  assert.equal(readFileSync(output,'utf8'),first)
  assert.equal(JSON.parse(readFileSync(join(root,'.local/registry/review-progress.json'),'utf8')).suggestions.length,12)
  assert.equal(readFileSync(deep,'utf8'),json)
  assert.equal(readFileSync(publicFile,'utf8'),source)
})
