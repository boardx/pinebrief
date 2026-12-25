import {ranked} from '../public/match.mjs'
import {readdirSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'

// Only public reads. No workspace identifiers or event writes.
export async function founderHealth(base='https://pinebrief.boardx.us'){
 const read=async path=>{
   const r=await fetch(base+path,{signal:AbortSignal.timeout(14000),redirect:'error'})
   if(!r.ok)throw Error('Founder HTTP '+r.status+' at '+path)
   return r
 }
 const root=new URL('../research/investors/',import.meta.url)
 const local=readdirSync(root).filter(n=>n.endsWith('.json')).flatMap(n=>JSON.parse(readFileSync(new URL(n,root),'utf8')))
 const {stats,records,registry}=await (await read('/api/investors')).json()
 const issues=[]
 const ids=new Map(records.map(p=>[p.id,p]))
 if(stats.profiles!==local.length||records.length!==ids.size||local.some(p=>!isDeepStrictEqual(p,ids.get(p.id))))issues.push('investor data differs from reviewed research')
 const [home,profile,sitemap,legacy]=await Promise.all(['/','/investors/seedcamp','/sitemap.xml','/radar/'].map(async path=>(await read(path)).text()))
 if(!home.includes('/founders.mjs')||!profile.includes('seedcamp.com'))issues.push('founder homepage or investor page')
 if(!legacy.includes('Federal grant radar'))issues.push('grant radar')
 if(!records.every(p=>sitemap.includes('/investors/'+p.id+'</loc>')))issues.push('investor pages missing from sitemap')
 for(const [q,id] of [['Garry Tan','y-combinator'],['Cocoon Capital','cocoon-capital']]){
   if(!ranked(records,{q}).some(row=>row.record.id===id))issues.push('public investor search')
 }
 const expected=JSON.parse(readFileSync(new URL('../public/registry-meta.json',import.meta.url),'utf8'))
 const [network,sourceNotes,offer,sample]=await Promise.all(['/network/','/network-sources/','/report/','/reports/sample'].map(async path=>(await read(path)).text()))
 if(!network.includes('network.mjs')||!sourceNotes.includes('Japan FSA')||!offer.includes('report.mjs')||!sample.includes('FREE SAMPLE'))issues.push('research or report pages incomplete')
 const published=await (await read('/registry.json')).json()
 const guides=(sitemap.match(/<loc>[^<]+\/guides\//g)||[]).length
 if(guides<9||!sitemap.includes('/network/</loc>')||!sitemap.includes('/report/</loc>'))issues.push('missing acquisition pages')
 if(!isDeepStrictEqual(registry,expected)||!isDeepStrictEqual(published.stats,expected)||published.records?.length!==expected.total||
   new Set(published.records.map(r=>r.id)).size!==expected.total||!isDeepStrictEqual(published.records,JSON.parse(readFileSync(new URL('../public/registry.json',import.meta.url))).records))issues.push('registry data differs from release')
 const pastReview=records.filter(p=>Date.now()-Date.parse(p.checked)>90*86400000).length
 if(pastReview)issues.push('investor research older than 90 days')
 return {...stats,registryCount:registry?.total,tiers:registry?.tiers,guides,pastReview,issues,ok:!issues.length}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const result=await founderHealth(process.argv[2])
 console.log(JSON.stringify(result))
 if(!result.ok)process.exitCode=1
}
