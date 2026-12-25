import type { Grant } from '../src/grants.ts'
import { site } from './policy.ts'

async function read(path:string) {
  const r=await fetch(site+path,{redirect:'manual',signal:AbortSignal.timeout(15000)})
  if(!r.ok) throw Error('Pinebrief is unavailable')
  return await r.json() as Record<string,unknown>
}
// The upstream service shuffles applicant classes between identical requests.
const comparable=(v:unknown)=>JSON.stringify(Array.isArray(v)?[...v].sort():v)
export async function confirm(notices:Grant[]) {
  const health=await read('/api/health')
  if(health.ok!==true||health.source!=='live'||health.stale!==false)throw Error('Directory is stale')
  for (const notice of notices) {
    const local=await read('/api/grants/'+notice.id+'?purpose=campaign')
    for (const key of ['id','number','title','code','open','close','floor','ceiling','costShare','categories','eligibility','summary'] as const) {
      if(comparable(local[key])!==comparable(notice[key]))throw Error('Directory mismatch '+key)
    }
  }
}
