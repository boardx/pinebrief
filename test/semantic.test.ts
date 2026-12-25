import test from 'node:test'
import { strict as assert } from 'node:assert'
import { expand, indexGrants, similar } from '../src/semantic.ts'
import { haystack, terms } from '../src/logic.ts'
import seed from '../src/seed.json' with { type:'json' }

test('plain English grant needs map to specific funding vocabulary', () => {
  for (const [request, equivalent] of [
    ['clean rivers','watershed'], ['Keep kids in school','chronic absenteeism'],
    ['rural health','rural clinic'], ['wildfire','hazardous fuels'],
    ['tree planting','reforestation'], ['food access','nutrition assistance'],
  ]) {
    const result = expand(request)
    assert.equal(result[0],request)
    assert.ok(result.includes(equivalent))
    assert.deepEqual(terms(result.join(',')),result.map(s=>s.toLowerCase()))
    assert.ok(result.length <= 8 && result.join(',').length <= 120)
  }
})

test('expanded search retrieves relevant notices missed by exact wording', () => {
  const target = seed.items.find(g=>g.id==='363737')!
  const source = haystack(target)
  assert.equal(source.includes('clean rivers'),false)
  assert.ok(expand('clean rivers').some(term => source.includes(term)))
  assert.ok(expand('tree planting').some(term => source.includes(term)))
})

test('explicit phrases win over related terms, preserve unknown queries and stay bounded', () => {
  assert.deepEqual(expand(' F27AS00034, Salmon, salmon  '),['F27AS00034','Salmon'])
  assert.deepEqual(expand(' , \n  ,'),[])
  assert.deepEqual(expand('wildfirefly'),['wildfirefly'])
  assert.deepEqual(expand('a,b,c,d,e,f,g,h,more'),['a','b','c','d','e','f','g','h'])
  const multi=expand('rural health, food access')
  assert.deepEqual(multi.slice(0,2),['rural health','food access'])
  assert.ok(multi.includes('rural clinic') && multi.includes('food insecurity'))
  assert.ok(expand('wildfire, '+ 'z'.repeat(200)).join(',').length <= 120)
})

function bindings() {
  const batches:string[][]=[]
  const writes:VectorizeVector[][]=[]
  const getVector=(index:number)=>Array(768).fill(index+1)
  const env=Object.assign({} as Env,{
    AI:{async run(model:string, input:{text:string[],pooling:string}) {
      assert.equal(model,'@cf/baai/bge-base-en-v1.5')
      assert.equal(input.pooling,'cls')
      batches.push(input.text)
      return {data:input.text.map((_,i)=>getVector(i))}
    }},
    VECTORS:{
      async upsert(values:VectorizeVector[]){writes.push(values)},
      async query(vector:number[], options:VectorizeQueryOptions){
        assert.deepEqual(vector,getVector(0))
        assert.deepEqual(options,{topK:30,returnMetadata:'none',returnValues:false})
        const ids=['3','3','../','0','18',...Array.from({length:50},(_,i)=>String(100+i))]
        return {matches:ids.map(id=>({id}))}
      },
    },
  })
  return {env,batches,writes}
}

test('upserts public records in bounded batches with matching IDs and no private metadata',async()=>{
  const {env,batches,writes}=bindings()
  const grants=seed.items.slice(0,21)
  await indexGrants(env,[...grants,grants[0]])
  assert.deepEqual(batches.map(b=>b.length),[20,1])
  assert.ok(batches[0][0].includes(grants[0].title))
  assert.ok(batches.flat().every(s=>s.length<=480))
  assert.deepEqual(writes.flat().map(row=>row.id),grants.map(g=>g.id))
  assert.equal(writes[0][19].values[0],20)
  assert.ok(writes.flat().every(row=>row.values.length===768 && !row.metadata))
})

test('search returns only unique valid IDs in rank order, capped at 30',async()=>{
  const {env,batches}=bindings()
  const ids=await similar(env,'  tree planting ')
  assert.deepEqual(batches,[['tree planting']])
  assert.equal(ids.length,30)
  assert.deepEqual(ids.slice(0,4),['3','18','100','101'])
})

test('missing bindings or invalid vectors throw before any write and empty input needs no binding',async()=>{
  const missing={} as Env
  await indexGrants(missing,[])
  assert.deepEqual(await similar(missing,'   '),[])
  await assert.rejects(similar(missing,'wildfire'),/bindings/)
  const {env,writes}=bindings()
  await assert.rejects(indexGrants(env,[{...seed.items[0],id:'bad'}]),/ID/)
  for(const result of [{request_id:'pending'},{data:[]},{data:[[1]]},{data:[Array(768).fill(NaN)]}]){
    Object.assign(env.AI,{run:async()=>result})
    await assert.rejects(indexGrants(env,[seed.items[0]]),/embedding/)
  }
  assert.equal(writes.length,0)
})
