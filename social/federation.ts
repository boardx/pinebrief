import { createFederation, exportJwk, generateCryptoKeyPair, importJwk } from '@fedify/fedify'
import { WorkersKvStore } from '@fedify/cfworkers'
import { Accept, Create, Follow, Image, Note, PropertyValue, PUBLIC_COLLECTION, Service, Undo } from '@fedify/vocab'
import { Temporal } from 'temporal-polyfill'
import type { Published } from './profile.ts'
import { actor, name, site, origin } from './policy.ts'

export type Member = {key:string, actor:string, inbox:string, request:string, joined:number, accepted:boolean}
export type Job = {kind:'check'} | {kind:'accept', member:string} | {kind:'post', member:string, post:string}
type Pair = {privateKey: JsonWebKey, publicKey: JsonWebKey}
export async function keys(store:DurableObjectStorage) {
  let saved=await store.get<Pair[]>('signing')
  if (!saved) {
    const pairs = [await generateCryptoKeyPair('RSASSA-PKCS1-v1_5'),await generateCryptoKeyPair('Ed25519')]
    saved=await Promise.all(pairs.map(async p=>({publicKey:await exportJwk(p.publicKey),privateKey:await exportJwk(p.privateKey)})))
    await store.put('signing',saved)
  }
  return Promise.all(saved.map(async p=>({publicKey:await importJwk(p.publicKey,'public'),privateKey:await importJwk(p.privateKey,'private')})))
}
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function note(post:Published) {
  const label=post.ids.length===2?'Compare both grants on Pinebrief':'Read the brief on Pinebrief'
  return new Note({
    id:new URL(origin+'/ap/posts/'+post.id),attribution:new URL(actor),
    to:PUBLIC_COLLECTION,cc:new URL(actor+'/followers'),
    published:Temporal.Instant.fromEpochMilliseconds(post.at),
    content:'<p>'+escape(post.text)+'</p><p><a href="'+escape(post.link)+'" rel="nofollow noopener">'+label+'</a></p>',
    url:new URL(origin+'/posts/'+post.id),
  })
}
export function activity(p:Published) {
  return new Create({id:new URL(origin+'/ap/create/'+p.id),actor:new URL(actor),object:note(p),
    to:PUBLIC_COLLECTION,cc:new URL(actor+'/followers'),published:Temporal.Instant.fromEpochMilliseconds(p.at)})
}

export function federation(cache:KVNamespace, actions:{
  keypairs:()=>ReturnType<typeof keys>, posts:()=>Published[], count:()=>number,
  join:(f:Member)=>Promise<void>,leave:(actor:string,request:string)=>void
}) {
  const fed=createFederation<void>({kv:new WorkersKvStore(cache),userAgent:{software:'Pinebrief/1.0',url:new URL(site)}})
  fed.setActorDispatcher('/ap/actor/{identifier}',async(ctx,id)=>{
    if(id!==name)return null
    const pair=await ctx.getActorKeyPairs(id)
    return new Service({
      id:ctx.getActorUri(id),preferredUsername:name,name:'Pinebrief · Federal grants',
      summary:'<p>Automated U.S. federal funding briefs checked against Grants.gov. Independent of the U.S. government. Check full eligibility in each notice. Public posts only.</p>',
      icon:new Image({url:new URL(site+'/pine.svg'),mediaType:'image/svg+xml'}),
      attachments:[new PropertyValue({name:'Pinebrief',value:'<a href="'+site+'/" rel="me">pinebrief.boardx.us</a>'})],
      inbox:ctx.getInboxUri(id),outbox:ctx.getOutboxUri(id),followers:ctx.getFollowersUri(id),
      publicKey:pair[0].cryptographicKey,assertionMethods:pair.map(k=>k.multikey),url:new URL(origin+'/')
    })
  }).setKeyPairsDispatcher(async(_,id)=>id===name?await actions.keypairs():[])
  // Count only. Remote identities and inbox URLs never appear in this public collection.
  fed.setFollowersDispatcher('/ap/actor/{identifier}/followers',(_,id)=>id===name?{items:[]}:null)
    .setCounter((_,id)=>id===name?actions.count():0)
  fed.setOutboxDispatcher('/ap/actor/{identifier}/outbox',(_,id,cursor)=>{
    if(id!==name)return null
    const offset=Number(cursor??0)
    if(!Number.isSafeInteger(offset)||offset<0)return null
    const posts=actions.posts()
    return {items:posts.slice(offset,offset+20).map(activity),nextCursor:offset+20<posts.length?String(offset+20):null}
  }).setFirstCursor(()=> '0').setCounter(()=>actions.posts().length)
  fed.setObjectDispatcher(Note,'/ap/posts/{id}',(_,v)=>{
    const p=actions.posts().find(p=>p.id===v.id)
    return p?note(p):null
  })
  fed.setObjectDispatcher(Create,'/ap/create/{id}',(_,v)=>{
    const p=actions.posts().find(p=>p.id===v.id)
    return p?activity(p):null
  })
  // Fedify validates the signed request before either registered handler runs.
  fed.setInboxListeners('/ap/actor/{identifier}/inbox').on(Follow,async(ctx,follow)=>{
    if(follow.objectId?.href!==actor || !follow.id || !follow.actorId)return
    const from=await follow.getActor(ctx)
    if(!from?.id||!from.inboxId || from.id.href!==follow.actorId.href ||
      from.id.protocol!=='https:' || from.id.origin!==from.inboxId.origin || from.id.origin===origin ||
      from.inboxId.username || from.inboxId.password || from.inboxId.href.length>2048)return
    await actions.join({key:crypto.randomUUID(),actor:from.id.href,inbox:from.inboxId.href,
      request:follow.id.href,joined:Date.now(),accepted:false})
  }).on(Undo,async(ctx,undo)=>{
    const f=await undo.getObject(ctx)
    if(f instanceof Follow && f.id && f.actorId && f.objectId?.href===actor && undo.actorId?.href===f.actorId.href)
      actions.leave(f.actorId.href,f.id.href)
  })
  return fed
}

// The queue only holds local IDs. All signing and delivery run in the singleton.
export async function deliver(fed:ReturnType<typeof federation>, member:Member, post?:Published) {
  const recipient={id:new URL(member.actor),inboxId:new URL(member.inbox)}
  const message=post?activity(post):new Accept({
    id:new URL(origin+'/ap/accept/'+member.key),actor:new URL(actor),to:recipient.id,
    object:new Follow({id:new URL(member.request),actor:recipient.id,object:new URL(actor)})
  })
  await fed.createContext(new URL(origin),undefined).sendActivity({identifier:name},recipient,message,{immediate:true})
}
