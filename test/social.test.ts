import test from 'node:test'
import assert from 'node:assert/strict'
import {actor,site,origin,allowedInbox,permitted,gap} from '../social/policy.ts'
import {confirm} from '../social/check.ts'
import {profile} from '../social/profile.ts'
import {activity} from '../social/federation.ts'
import type { Grant } from '../src/grants.ts'
const at=Date.parse('2026-12-24T21:00:00Z')
const p={id:'6ae2d2b9-c865-4694-88bc-92ef58782bab',ids:['363737','363753'],text:'Two USDA Forest Service grants.',link:site+'/compare/great-lakes?utm_source=fediverse&utm_medium=social&utm_campaign=first10',at}
test('rolling cap survives retries and does not recycle grant IDs',()=>{
  assert.ok(permitted(p,[],at))
  for(const n of [at,at+1000,at+gap-1,at+gap,at+90*gap])assert.ok(!permitted(p,[p],n))
  const history=[{ids:['111'],at}]
  for(const n of [at,at+gap-1,at-100])assert.ok(!permitted(p,history,n))
  assert.ok(permitted(p,history,at+gap))
  const attempts:number[]=[]
  for(let dt=0;dt<90*86400000;dt+=3600000){
    if(permitted(p,attempts.map(at=>({at,ids:[]})),at+dt))attempts.push(at+dt)
    assert.ok(attempts.filter(t=>t>=at+dt-7*86400000).length<=2)
  }
})
test('reject arbitrary destinations, replies, mentions and unapproved links',()=>{
  for(const link of [p.link+'#a',p.link.replace('boardx.us','other.example'),p.link.replace('fediverse','x'),'http://example.org'])assert.ok(!permitted({...p,link},[],at))
  for(const text of ['@user','<a>','see https://example.org','a\nb','#unrelated'])assert.ok(!permitted({...p,text},[],at))
  const from='https://other.example/users/r'
  const f={id:from+'/following/10',actor:from,type:'Follow',object:actor}
  const undo={id:from+'/undo/10',actor:from,type:'Undo',object:f}
  assert.ok(allowedInbox(f)&&allowedInbox(undo))
  for(const bad of [null,{}, {...undo,actor:from+'2'}, {...f,object:from},{...f,id:'https://unknown.example'},{...f,type:'Create'},{...f,type:'Announce'},{...f,type:'Like'}])assert.equal(allowedInbox(bad),false)
})
test('public activity and HTML share one permalink and no untrusted HTML',async()=>{
  const obj=await activity(p).toJsonLd({format:'compact'}) as any
  assert.equal(obj.actor,actor)
  assert.equal(obj.object.attributedTo,actor)
  assert.equal(obj.object.url,origin+'/posts/'+p.id)
  assert.ok(['as:Public','https://www.w3.org/ns/activitystreams#Public'].includes(obj.object.to))
  assert.equal(obj.object.cc,actor+'/followers')
  assert.equal(obj.object.inReplyTo,undefined)
  assert.ok(obj.object.content.replaceAll('&amp;','&').includes(p.link))
  const html=await profile([{...p,text:'<script>bad</script>'}],true).text()
  assert.ok(html.includes(obj.object.id)&&!html.includes('<script>'))
})
test('hold posts if Pinebrief has stale or divergent details',async t=>{
  const g={id:'363737',floor:50000,eligibility:['A','B']} as Grant
  let stale=false, floor=50000
  const eligibility=['B','A']
  t.mock.method(globalThis,'fetch',async (url:string)=>Response.json(url.endsWith('/health')?{ok:true,source:'live',stale}:{...g,floor,eligibility}))
  await confirm([g])
  stale=true
  await assert.rejects(confirm([g]),/stale/)
  stale=false
  floor=49000
  await assert.rejects(confirm([g]),/mismatch/)
  floor=50000
  eligibility.pop()
  await assert.rejects(confirm([g]),/eligibility/)
})
