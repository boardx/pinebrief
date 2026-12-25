export const origin = 'https://pinebrief-news.boardx.us'
export const site = 'https://pinebrief.boardx.us'
export const name = 'pinebrief'
export const actor = origin + '/ap/actor/' + name
export const gap = 4 * 86400000

type RecordOfPost = {at:number,ids:string[]}
type Candidate = {ids:string[],text:string,link:string}

// A positive allowlist. Nothing in the inbox, queue or URL may supply post copy.
export function permitted(p: Candidate, history:RecordOfPost[], now:number) {
  if (history.some(h => !Number.isFinite(h.at) || h.at > now-gap || h.ids.some(id=>p.ids.includes(id)))) return false
  if (!p.text || p.text.length>345 || /[@<>#\r\n]|https?:|www\./i.test(p.text)) return false
  const path = p.ids.length===1 && /^[1-9]\d{0,11}$/.test(p.ids[0]) ? '/?grant='+p.ids[0]+'&'
    : p.ids.length===2 && p.ids.join(',')==='363737,363753' ? '/compare/great-lakes?' : null
  return !!path && p.link===site+path+'utm_source=fediverse&utm_medium=social&utm_campaign=first10'
}

export function allowedInbox(a:unknown) {
  if (!a || typeof a!=='object') return false
  const {actor:from, object, type, id} = a as Record<string,unknown>
  if (typeof from!=='string'||typeof id!=='string') return false
  let url:URL
  try {
    url=new URL(from)
    if (url.protocol!=='https:' || url.username || url.password || url.port || url.origin===origin ||
      new URL(id).origin!==url.origin || from.length>1024 || id.length>1500) return false
  } catch {return false}
  if (type==='Follow') return object===actor
  if (type!=='Undo' || !object || typeof object!=='object') return false
  const follow=object as Record<string,unknown>
  return follow.type==='Follow' && follow.actor===from && follow.object===actor && typeof follow.id==='string'
}
