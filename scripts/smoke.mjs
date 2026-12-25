import {randomBytes} from 'node:crypto'
import {strict as assert} from 'node:assert'
import {readFileSync,existsSync} from 'node:fs'
const base=process.argv[2]||'http://127.0.0.1:8792'
const secret=()=>randomBytes(32).toString('hex')
const owner=secret(),guest=secret()
async function api(path,payload,token,status=200){
  const response=await fetch(base+path,{method:payload?'POST':'GET',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:payload?JSON.stringify(payload):undefined,signal:AbortSignal.timeout(30000)})
  const text=await response.text()
  assert.equal(response.status,status,path.split('/')[2]+' returned '+response.status+' '+text.slice(0,820))
  return response.headers.get('content-type')?.includes('application/json')?JSON.parse(text):text
}
const workspace=(action,extra={},token=owner,code=200)=>api('/api/workspace',{action,...extra},token,code)
const status=await api('/api/health')
console.log(status)
assert.ok(status.ok && status.total>0)
if(process.argv.includes('--health'))process.exit(0)
const {items}=await api('/api/search',{})
const g=items.find(g=>g.ceiling>0 && g.close) || items[0]
const grant=await api('/api/grants/'+g.id)
assert.equal(grant.number,g.number)
assert.equal(grant.brief.tasks.length,3)
assert.ok((await api('/grants/'+g.id)).includes('Pinebrief'))
assert.ok((await api('/sitemap.xml')).includes('/grants/'))
await api('/api/workspace',{action:'state'},null,401)
await api('/api/ops',null,guest,401)
await api('/api/stripe/webhook',{},null,400)
const state=await workspace('state')
assert.equal(state.limit,1)
assert.notEqual(state.workspace,owner)
assert.ok((await workspace('save',{id:g.id,value:true})).saved.includes(g.id))
assert.equal((await workspace('state',{},guest)).saved.length,0)
const filter={q:g.number,name:'Grant match'}
const saved=await workspace('create',filter)
const m=saved.monitors[0]
assert.ok(m.scanned && m.hits && m.changed.includes(g.id))
await workspace('create',filter,owner,400)
const feed='/feeds/'+saved.workspace+'/'+m.id
try{
  assert.ok((await api(feed+'.rss')).includes(g.number))
  const calendar=await api(feed+'.ics')
  assert.ok(calendar.includes('VCALENDAR'))
  if(g.close)assert.ok(calendar.includes('DTSTART;VALUE=DATE:'+g.close.replaceAll('-','')))
  assert.equal((await workspace('read',{id:m.id})).monitors[0].changed.length,0)
  assert.equal((await workspace('state',{},guest)).monitors.length,0)
} finally{
  await workspace('delete',{id:m.id})
  await workspace('save',{id:g.id,value:false})
}
await api(feed+'.rss',null,null,404)
console.log('PASS grant, plan, isolation, monitor, RSS, calendar, revocation and webhook rejection')
if(status.ai && process.argv.includes('--ai'))console.log('AI:',await api('/api/insight/'+g.id,{}))
if(base==='https://pinebrief-grants.boardx.workers.dev' && existsSync('.local/runtime.json')){
  const ops=await api('/api/ops',null,JSON.parse(readFileSync('.local/runtime.json')).OPS_KEY)
  console.log('metrics verified',ops.status,'payments',ops.payments)
}
