import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
const base=process.argv[2]||'http://127.0.0.1:8792'
const local=base.startsWith('http://127.0.0.1:')
const key=randomBytes(32).toString('hex')
const verify=async(path,data,expected=200)=>{
  const r=await fetch(base+path,{method:data?'POST':'GET',body:data?JSON.stringify(data):null,headers:{'Content-Type':'application/json',...(data&&path==='/api/workspace'?{Authorization:'Bearer '+key}:{})},redirect:'error',signal:AbortSignal.timeout(30000)})
  assert.equal(r.status,expected,path)
  return r.headers.get('content-type')?.includes('application/json')?await r.json():await r.text()
}
const result=await verify('/compare/great-lakes?utm_source=linkedin&utm_campaign=first10')
assert.ok(result.includes('track=363737')&&result.includes('track=363753')&&result.includes('utm_source=linkedin')&&result.includes('/?offer=solo'))
const draft=await verify('/briefs/363737.eml')
assert.ok(draft.startsWith('X-Unsent: 1') && !/^(?:Cc|To|Bcc):/mi.test(draft))
const smart=await verify('/api/search',{q:'clean rivers',smart:true})
assert.ok(smart.total>0 && smart.terms.includes('watershed'))
assert.ok(['vector','expanded'].includes(smart.mode))
const strict=await verify('/api/search',{q:'clean rivers',smart:true,min:600000,noShare:true})
assert.ok(strict.items.every(g=>g.ceiling>=600000 && g.costShare===false))
const solo=await verify('/api/workspace',{action:'state'})
assert.ok(Array.isArray(solo.available))
if(!solo.available.includes('solo')){
  await verify('/api/workspace',{action:'checkout',plan:'solo'},400)
  if(local)assert.equal((await verify('/api/workspace',{action:'interest',channel:'linkedin'})).interested,true)
}
console.log({comparison:true,draft:true,mode:smart.mode,matching:smart.total,filters:true,activePrices:solo.available})
