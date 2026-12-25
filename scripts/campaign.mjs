import {mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'

export function campaign(status,grants,origin,now=Date.now()){
  if(!status.ok||status.source!=='live'||status.stale||status.failures>0||!Number.isFinite(Date.parse(status.syncedAt))||now-Date.parse(status.syncedAt)>9*3600000)return null
  const [forest,weed]=['363737','363753'].map(id=>grants.find(g=>g.id===id))
  if(!forest||!weed||forest.close!==weed.close||!/^\d{4}-\d\d-\d\d$/.test(forest.close))return null
  const remaining=(Date.parse(forest.close)-Math.floor(now/86400000)*86400000)/86400000
  if(!Number.isFinite(remaining)||remaining<21||remaining>120)return null
  if(!/Forest Restoration/i.test(forest.title)||!/Weed Management/i.test(weed.title))return null
  for(const g of [forest,weed])if(g.code!=='USDA-FS'||!g.summary||!(g.ceiling>=g.floor&&g.floor>0)||g.costShare!==false||!g.eligibility?.some(a=>a.includes('501(c)(3)')))return null
  const day=new Date(forest.close).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'})
  const dollars=n=>'$'+n.toLocaleString('en-US')
  const link=source=>origin+'/compare/great-lakes?utm_source='+source+'&utm_medium=social&utm_campaign=first10'
  const id=createHash('sha256').update(JSON.stringify([origin,...[forest,weed].map(g=>[g.number,g.close,g.floor,g.ceiling,g.eligibility,g.summary])])).digest('hex').slice(0,16)
  const linkedin=['Two Great Lakes grants close on '+day+'. Which one fits your client?',
    'Planting trees to manage stormwater? Start with the Forest Restoration notice, up to '+dollars(forest.ceiling)+'. Coordinating invasive plant control across a partnership? Check the Cooperative Weed Management Area criteria, up to '+dollars(weed.ceiling)+'.',
    'Check the project area, applicant type and partnership requirements in the original notices. Pinebrief compares them side by side and lets you follow one search for free.',
    link('linkedin')].join('\n\n')
  const bluesky='Great Lakes grant writers: two Forest Service notices close on '+day+'. Compare forestry and invasive plant projects in Pinebrief. Verify eligibility with the agency. '+link('bluesky')
  return {id,linkedin,bluesky,links:[forest,weed].map(g=>'https://www.grants.gov/search-results-detail/'+g.id)}
}
export async function prepare(origin,status){
  const folder='.local/ops'
  mkdirSync(folder,{recursive:true})
  const file=folder+'/campaign-current.json'
  writeFileSync(file,'{"ready":false}\n')
  const grants=await Promise.all(['363737','363753'].map(async id=>{
    const r=await fetch(origin+'/api/grants/'+id+'?purpose=campaign',{redirect:'error',signal:AbortSignal.timeout(12000)})
    if(r.status===404)return {}
    if(!r.ok)throw Error('Unable to check public grants')
    return r.json()
  }))
  const draft=campaign(status,grants,origin)
  if(!draft)return 'paused'
  const output=folder+'/campaign-'+draft.id+'.md'
  const exists=existsSync(output)
  if(!exists)writeFileSync(output,['# Pinebrief · Draft only','## LinkedIn',draft.linkedin,'## Bluesky',draft.bluesky,'## Sources',...draft.links].join('\n\n')+'\n')
  writeFileSync(file,JSON.stringify({ready:true,output,checked:new Date().toISOString()}))
  return exists?'unchanged':'prepared'
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const origin='https://pinebrief.boardx.us'
  const status=await (await fetch(origin+'/api/health',{redirect:'error',signal:AbortSignal.timeout(16000)})).json()
  console.log('Social draft (never posted):',await prepare(origin,status))
}
