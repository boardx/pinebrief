import {pathToFileURL} from 'node:url'

const origin='https://pinebrief-news.boardx.us'
const site='https://pinebrief.boardx.us/'
const handle='@pinebrief@pinebrief-news.boardx.us'
const actor=origin+'/ap/actor/pinebrief'
const outbox=actor+'/outbox'
const activity='application/activity+json'
const day=86400000
const list=value=>value==null?[]:Array.isArray(value)?value:[value]
function check(ok,message){if(!ok)throw new Error(message)}

function publicOnly(item){
  const to=list(item.to)
  check(to.length===1&&['https://www.w3.org/ns/activitystreams#Public','as:Public','Public'].includes(to[0]),'non-public audience')
  check(list(item.cc).every(id=>id===actor+'/followers')&&!list(item.bcc).length&&!list(item.bto).length&&!list(item.audience).length,'unexpected recipients')
  check(!item.inReplyTo&&!list(item.tag).some(tag=>tag?.type==='Mention'),'unexpected reply or mention')
}

function checkNote(note){
  check(note?.type==='Note'&&note.attributedTo===actor,'unexpected Note author')
  publicOnly(note)
  const uuid=note.id?.slice((origin+'/ap/posts/').length)
  check(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(uuid)&&note.id===origin+'/ap/posts/'+uuid&&note.url===origin+'/posts/'+uuid,'invalid post permalink')
  const links=[...String(note.content).matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)].map(m=>m[1])
  check(links.length>0&&links.every(link=>link.startsWith(site)),'missing Pinebrief link or unexpected destination')
  return links[0].replaceAll('&amp;','&')
}

// Keep all requests on the public brand origin. Never follow a grant link:
// those page views would inflate campaign metrics.
export async function socialHealth({request=fetch,now=Date.now()}={}){
  const report={handle,checkedPosts:0}
  async function get(url,accept=activity){
    const res=await request(url,{method:'GET',headers:{Accept:accept},redirect:'error',signal:AbortSignal.timeout(12000)})
    check(res.ok,'HTTP '+res.status+' for '+new URL(url).pathname)
    return accept==='text/html'?res.text():res.json()
  }
  try{
    const account='acct:'+handle.slice(1)
    const [status,home,finger,profile,collection]=await Promise.all([
      get(origin+'/status.json','application/json'),get(origin+'/','text/html'),
      get(origin+'/.well-known/webfinger?resource='+encodeURIComponent(account),'application/jrd+json'),
      get(actor),get(outbox)
    ])
    check(finger.subject===account&&finger.links?.some(link=>link.rel==='self'&&link.href===actor),'WebFinger mismatch')
    check(profile.type==='Service'&&profile.id===actor&&profile.preferredUsername==='pinebrief'&&profile.outbox===outbox,'actor mismatch')
    check(home.includes(handle)&&home.includes(actor),'missing handle or actor link on profile')
    check([status.posts,status.followers].every(n=>Number.isSafeInteger(n)&&n>=0),'invalid public counts')
    const {posts,followers,latest,lastCheck,failed}=status
    Object.assign(report,{posts,followers,lastCheck,failed})
    check(failed===false,'publisher reported failure')
    check(Number.isSafeInteger(lastCheck)&&lastCheck<=now+60000&&now-lastCheck<=2*day,'missing or stale publisher check')
    let page=collection
    if(typeof collection.first==='string'){
      const first=new URL(collection.first,outbox)
      check(first.origin+first.pathname===outbox&&!first.username&&!first.password,'unexpected first page URL')
      page=await get(first.href)
    }else if(collection.first?.type==='OrderedCollectionPage')page=collection.first
    const entries=list(page.orderedItems??page.items)
    check(entries.length===Math.min(20,posts),'outbox count mismatch')
    const times=[],urls=new Set()
    for(const entry of entries){
      check(entry?.type==='Create'&&entry.actor===actor,'unexpected outbox activity')
      publicOnly(entry)
      const note=entry.object
      checkNote(note)
      check(!urls.has(note.url),'duplicate post URL')
      urls.add(note.url)
      const time=Date.parse(note.published??entry.published)
      check(Number.isFinite(time)&&time<=now+60000,'invalid publication time')
      if(times.length>=2)check(times.at(-2)-time>=7*day,'more than two posts within seven days')
      if(times.length)check(times.at(-1)-time>=4*day,'posts out of order or less than four days apart')
      times.push(time)
      report.checkedPosts++
    }
    const newest=entries[0]?.object
    check(latest===(newest?.url??null),'latest post mismatch')
    report.latest=latest
    if(newest){
      check(home.includes('href="'+new URL(latest).pathname+'"'),'latest permalink missing on profile')
      const [html,note]=await Promise.all([get(latest,'text/html'),get(newest.id)])
      const link=checkNote(note)
      check(note.id===newest.id&&note.content===newest.content,'latest Note differs from outbox')
      check(html.includes(note.id)&&html.includes(latest)&&html.replaceAll('&amp;','&').includes('href="'+link+'"'),'latest post page mismatch')
    }
    return {...report,ok:true}
  }catch(error){return {...report,ok:false,error:error.message}}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=await socialHealth()
  console.log(JSON.stringify(report,null,2))
  if(!report.ok)process.exitCode=1
}
