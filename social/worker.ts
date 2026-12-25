import { DurableObject } from 'cloudflare:workers'
import { verifiedBrief } from '../src/bulletin.ts'
import { federation, keys, deliver, type Job, type Member } from './federation.ts'
import { origin, actor, permitted, gap, allowedInbox } from './policy.ts'
import { confirm } from './check.ts'
import { profile, type Published } from './profile.ts'

interface Env {
  PUBLISHER:DurableObjectNamespace<Publisher>
  DELIVERY:Queue<Job>
  INBOX_LIMIT:RateLimit
  SOCIAL_CACHE:KVNamespace
  OFFLINE?:string
}
const notFound=()=>new Response('Not found',{status:404})
const success=()=>new Response(null,{status:202})
const inbox=new URL(actor).pathname+'/inbox'
const max=65536
const singleton=(env:Env)=>env.PUBLISHER.getByName('pinebrief-news-v1')

export class Publisher extends DurableObject<Env> {
  private readonly sql=this.ctx.storage.sql
  private readonly fed:ReturnType<typeof federation>
  private readonly identity:ReturnType<typeof keys>
  constructor(ctx:DurableObjectState,env:Env){
    super(ctx,env)
    this.sql.exec('CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, at INTEGER NOT NULL, body TEXT NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, actor TEXT UNIQUE, body TEXT NOT NULL, accepted INTEGER NOT NULL)')
    this.sql.exec('CREATE TABLE IF NOT EXISTS pending (id TEXT PRIMARY KEY, job TEXT NOT NULL)')
    this.identity=ctx.blockConcurrencyWhile(()=>keys(ctx.storage))
    this.fed=federation(env.SOCIAL_CACHE,{
      keypairs:()=>this.identity,posts:()=>this.posts(),count:()=>this.count(),
      join:async m=>{
        const current=this.sql.exec('SELECT body FROM members WHERE actor=?',m.actor).toArray()[0]
        if(current && JSON.parse(String(current.body)).request===m.request)return
        this.sql.exec('INSERT OR REPLACE INTO members VALUES (?,?,?,0)',m.key,m.actor,JSON.stringify(m))
        this.enqueue({kind:'accept',member:m.key})
        await this.flush()
      },
      leave:(actor,request)=>{
        this.sql.exec("DELETE FROM members WHERE actor=? AND json_extract(body,'$.request')=?",actor,request)
      }
    })
  }
  private posts():Published[] {
    return this.sql.exec('SELECT body FROM posts ORDER BY at DESC').toArray().map(r=>JSON.parse(String(r.body)))
  }
  private count(){return Number(this.sql.exec('SELECT COUNT(*) AS n FROM members WHERE accepted=1').one().n)}
  private enqueue(job:Exclude<Job,{kind:'check'}>){
    const id=(job.kind==='accept'?'accept':job.post)+':'+job.member
    this.sql.exec('INSERT OR IGNORE INTO pending VALUES(?,?)',id,JSON.stringify(job))
  }
  private async flush(){
    for(;;){
      const batch=this.sql.exec('SELECT id,job FROM pending LIMIT 100').toArray()
      if(!batch.length)break
      await this.env.DELIVERY.sendBatch(batch.map(m=>({body:JSON.parse(String(m.job))})))
      for(const row of batch)this.sql.exec('DELETE FROM pending WHERE id=?',row.id)
    }
  }
  async process(job:Job){
    if(job.kind==='check')return this.tick()
    if(this.env.OFFLINE==='true')return
    const row=this.sql.exec('SELECT body,accepted FROM members WHERE id=?',job.member).toArray()[0]
    if(!row)return // An unfollow invalidates even a queued delivery.
    const member=JSON.parse(String(row.body)) as Member
    if(job.kind==='accept' && !row.accepted){
      await deliver(this.fed,member)
      this.sql.exec('UPDATE members SET accepted=1 WHERE id=?',member.key)
    }else if(job.kind==='post' && row.accepted){
      const post=this.posts().find(p=>p.id===job.post)
      if(post && post.at>=member.joined)await deliver(this.fed,member,post)
    }
  }
  async tick(){
    await this.ctx.storage.put('lastCheck',Date.now())
    try{
      await this.flush()
      const old=this.posts()
      if(!old.length || Date.now()-old[0].at>=gap){
        const p=await verifiedBrief(old.flatMap(h=>h.ids))
        if(p){
          await confirm(p.notices)
          // Re-read after all awaits. Publishing, limiting and queue staging are one atomic change.
          this.ctx.storage.transactionSync(()=>{
            const at=Date.now()
            if(!permitted(p,this.posts(),at))return
            const post:Published={id:crypto.randomUUID(),at,text:p.text,ids:p.ids,link:p.link}
            this.sql.exec('INSERT INTO posts VALUES(?,?,?)',post.id,post.at,JSON.stringify(post))
            for(const m of this.sql.exec('SELECT id FROM members WHERE accepted=1').toArray())
              this.enqueue({kind:'post',member:String(m.id),post:post.id})
          })
          await this.flush()
        }
      }
      await this.ctx.storage.put('failed',false)
    }catch(e){
      await this.ctx.storage.put('failed',true)
      console.error('Bulletin check failed',e instanceof Error?e.message.slice(0,80):'error')
      throw Error('Bulletin check failed')
    }
  }
  async fetch(request:Request){
    const path=new URL(request.url).pathname
    if(path==='/status.json'){
      const all=this.posts()
      return Response.json({posts:all.length,followers:this.count(),latest:all.length?origin+'/posts/'+all[0].id:null,
        lastCheck:await this.ctx.storage.get('lastCheck')??null,failed:await this.ctx.storage.get('failed')??false},
        {headers:{'cache-control':'no-store'}})
    }
    if(path==='/')return profile(this.posts().slice(0,20))
    if(path.startsWith('/posts/')){
      const p=this.posts().find(p=>'/posts/'+p.id===path)
      return p?profile([p],true):notFound()
    }
    if(path.startsWith('/ap/')||path==='/.well-known/webfinger')return this.fed.fetch(request,{contextData:undefined})
    return notFound()
  }
}
export default {
  async fetch(request:Request,env:Env){
    const url=new URL(request.url)
    const offline=env.OFFLINE==='true'
    if(!offline && url.origin!==origin)return notFound()
    if(request.method==='POST' && url.pathname===inbox){
      if(offline)return notFound()
      if(!(await env.INBOX_LIMIT.limit({key:request.headers.get('cf-connecting-ip')||'unknown'})).success)return new Response(null,{status:429})
      const size=Number(request.headers.get('content-length'))
      if(!size || size>max)return new Response(null,{status:413})
      if(!/^application\/(activity\+json|ld\+json|json)(;|$)/i.test(request.headers.get('content-type')||''))return new Response(null,{status:415})
      if(!allowedInbox(await request.clone().json().catch(()=>null)))return success()
    }else if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405})
    if(offline)request=new Request(origin+url.pathname+url.search,request)
    return singleton(env).fetch(request)
  },
  async scheduled(_event:ScheduledController,env:Env){await singleton(env).tick()},
  async queue(batch:MessageBatch<Job>,env:Env){
    for(const m of batch.messages){
      try{await singleton(env).process(m.body);m.ack()}catch{m.retry({delaySeconds:120})}
    }
  }
} satisfies ExportedHandler<Env,Job>
