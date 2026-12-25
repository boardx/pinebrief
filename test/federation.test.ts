import assert from 'node:assert/strict'
import {KeyObject} from 'node:crypto'
import dns from 'node:dns/promises'
import {Socket} from 'node:net'
import test from 'node:test'
import {generateCryptoKeyPair,signRequest,verifyRequest} from '../social/node_modules/@fedify/fedify/dist/mod.js'
import {deliver,federation,keys,type Member} from '../social/federation.ts'
import {actor,origin,site,allowedInbox} from '../social/policy.ts'

test('offline signed Follow, Accept, public Note and Undo with ephemeral actors',async t=>{
  const reader='https://reader.example/users/test'
  const keyId=reader+'#main-key'
  const context='https://www.w3.org/ns/activitystreams'
  const headers={'Content-Type':'application/activity+json'}
  const sent:Request[]=[]
  // Never permit a real socket or DNS lookup, even if the library changes transports.
  t.mock.method(Socket.prototype,'connect',()=>{throw Error('Network disabled')})
  t.mock.method(dns,'lookup',async()=>[{address:'93.184.216.34',family:4}])
  t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
    const req=new Request(input,init)
    const url=req.url.split('#')[0]
    if(req.method==='GET'&&url===reader)return Response.json(readerActor,{headers})
    if(req.method==='GET'&&url===actor)return fed.fetch(new Request(actor,{headers:{Accept:headers['Content-Type']}}),{contextData:undefined})
    if(req.method==='POST'&&url===reader+'/inbox'){
      sent.push(req)
      return new Response(null,{status:202})
    }
    throw Error('Unexpected request '+req.method+' '+url)
  })
  const pair=await generateCryptoKeyPair('RSASSA-PKCS1-v1_5')
  const readerActor={
    '@context':[context,'https://w3id.org/security/v1'],id:reader,type:'Person',
    preferredUsername:'test',inbox:reader+'/inbox',
    publicKey:{id:keyId,owner:reader,publicKeyPem:KeyObject.from(pair.publicKey).export({type:'spki',format:'pem'})}
  }
  const storage=new Map()
  const cache={
    getWithMetadata:async(key:string)=>({value:storage.get(key)??null,metadata:null}),
    put:async(key:string,value:string)=>{storage.set(key,value)},
    delete:async(key:string)=>{storage.delete(key)}
  }
  const localKeys=await keys({get:async()=>undefined,put:async()=>{}} as unknown as DurableObjectStorage)
  const joins:Member[]=[],leaves:string[][]=[]
  const fed=federation(cache as KVNamespace,{
    keypairs:async()=>localKeys,posts:()=>[],count:()=>joins.length-leaves.length,
    join:async m=>{joins.push(m)},leave:(id,request)=>{leaves.push([id,request])}
  })
  const follow={id:reader+'/follow/1',type:'Follow',actor:reader,object:actor}
  async function inbox(activity:object,signed=true){
    assert.ok(allowedInbox(activity))
    const req=new Request(actor+'/inbox',{method:'POST',headers,body:JSON.stringify({'@context':context,...activity})})
    return fed.fetch(signed?await signRequest(req,pair.privateKey,new URL(keyId)):req,{contextData:undefined})
  }
  assert.equal((await inbox(follow,false)).status,401)
  assert.equal(joins.length,0)
  assert.ok((await inbox(follow)).ok)
  assert.equal(joins.length,1)
  const member=joins[0]
  assert.equal(member.actor,reader)
  assert.equal(member.request,follow.id)
  assert.equal(member.inbox,reader+'/inbox')
  await deliver(fed,member)
  const post={id:crypto.randomUUID(),text:'Test brief',link:site+'/?grant=363737',ids:['363737'],at:Date.now()}
  await deliver(fed,{...member,accepted:true},post)
  assert.equal(sent.length,2)
  const [accept,create]=await Promise.all(sent.map(async r=>JSON.parse(await r.clone().text())))
  for(const req of sent)assert.equal((await verifyRequest(req))?.ownerId?.href,actor)
  assert.equal(accept.type,'Accept')
  assert.equal(accept.actor,actor)
  assert.equal(accept.to,reader)
  assert.equal(accept.object.id,follow.id)
  assert.equal(create.type,'Create')
  assert.equal(create.actor,actor)
  assert.equal(create.object.type,'Note')
  assert.equal(create.object.id,origin+'/ap/posts/'+post.id)
  for(const item of [create,create.object]){
    assert.ok(['as:Public',context+'#Public'].includes(item.to))
    assert.equal(item.cc,actor+'/followers')
  }
  assert.ok((await inbox({id:reader+'/undo/1',type:'Undo',actor:reader,object:follow})).ok)
  assert.deepEqual(leaves,[[reader,follow.id]])
  assert.equal(sent.length,2)
})
