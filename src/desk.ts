import { Agent, getAgentByName } from 'agents'
import { Billing, liveBillingConfigured } from './billing.ts'
import { claimStage } from './attribution.ts'
import { type Criteria, criteria, isId, plans, DAY, text, sourceKey } from './logic.ts'
import { radar } from './radar.ts'

export function desk(env:Env,id:string){return getAgentByName(env.DESK,id)}
type Monitor={id:string,name:string,filter:Criteria,scanned:number,hits:number,changed:string[],seen:Record<string,string>}
type State={monitors:Monitor[],saved:string[],active:number}
export class Desk extends Agent<Env,State>{
  initialState:State={monitors:[],saved:[],active:0}
  private billing(){return new Billing(this.ctx.storage,this.env,this.name)}
  private async record(stage:Parameters<typeof claimStage>[1],source?:unknown){
    try{
      const label=await claimStage(this.ctx.storage,stage,source)
      if(label)await (await radar(this.env)).count(label)
      return !!label
    }catch{
      console.warn({event:'attribution_unavailable',stage})
      return false
    }
  }
  async reconcile(sessionId?:string){
    const billing=this.billing()
    await billing.reconcile(sessionId)
    if(liveBillingConfigured(this.env) && await billing.plan()!=='free')await this.record('first_entitlement')
  }
  private async stop(){
    for(const s of await this.listSchedules()) if(s.callback==='scan')await this.cancelSchedule(s.id)
  }
  private async start(){
    if(this.state.monitors.length) await this.scheduleEvery(4*3600,"scan")
    else await this.stop()
  }
  async scan(){
    const plan=await this.billing().plan()
    if(!this.state.monitors.length || (plan==='free' && this.state.active<Date.now()-45*DAY && !await this.billing().needsRenewalCheck())){
      await this.stop()
      return
    }
    const agent=await radar(this.env)
    const status=await agent.status()
    if(status.stale)return
    for(const m of this.state.monitors.slice(0,plans[plan])){
      const {total,items}=await agent.search(m.filter,1,undefined,50)
      const live=this.state.monitors.find(x=>x.id===m.id)
      if(!live || live.scanned!==m.scanned || JSON.stringify(live.filter)!==JSON.stringify(m.filter))continue
      const seen=Object.fromEntries(items.map(g=>[g.id,[g.close,g.ceiling,g.costShare,g.title.slice(0,120)].join('|')]))
      const changed=Object.keys(seen).filter(id=>!live.scanned || live.seen[id]!==seen[id] || live.changed.includes(id))
      const updated={...live,scanned:Date.now(),hits:total,seen,changed}
      this.setState({...this.state,monitors:this.state.monitors.map(x=>x.id===m.id?updated:x)})
    }
  }
  async feed(id:string){
    const m=this.state.monitors.find(x=>x.id===id)
    if(!m)return null
    const plan=await this.billing().plan()
    if(!this.state.monitors.slice(0,plans[plan]).some(x=>x.id===id))return null
    if(this.state.active<Date.now()-DAY){
      this.setState({...this.state,active:Date.now()})
      await this.start()
    }
    const agent=await radar(this.env)
    const result=await agent.search(m.filter,1,undefined,50)
    return {name:m.name,items:result.items.map(g=>({...g,summary:[g.agency,g.number,...g.reasons].join(' · ')}))}
  }
  async action(input:Record<string,unknown>,origin:string){
    const billing=this.billing()
    const kind=input.action
    if(kind==='confirm' && billing.enabled()) await billing.confirm(text(input.sessionId,180))
    if(kind==='checkout' && (input.plan==='solo'||input.plan==='consultant'||input.plan==='studio') && billing.enabledFor(input.plan)){
      const url=await billing.checkout(input.plan,origin)
      if(liveBillingConfigured(this.env) && new URL(url).hostname==='checkout.stripe.com'){
        await this.record('first_checkout',input.channel)
        await (await radar(this.env)).count('checkout_'+input.plan)
      }
      return {url}
    }
    if(kind==='portal' && billing.enabled())return {url:await billing.portal(origin)}
    if(kind==='discard_checkout' && billing.enabled())await billing.discardCheckout()
    const plan=await billing.plan()
    const limit=plans[plan]
    const previous=this.state.active
    const agent=await radar(this.env)
    const channel=sourceKey(input.channel)
    if(plan!=='free' && liveBillingConfigured(this.env))await this.record('first_entitlement',channel)
    const fresh=Date.now()
    const set=(patch:Partial<State>)=>this.setState({...this.state,...patch,active:fresh})
    if(kind==='save' && isId(input.id)){
      const saved=this.state.saved.filter(x=>x!==input.id)
      if(input.value===true){
        if(saved.length>=150)return {error:'Your shortlist holds up to 150 grants.'}
        saved.unshift(input.id)
      }
      set({saved})
    }else if(kind==='edit'){
      const current=this.state.monitors.slice(0,limit).find(m=>m.id===input.id)
      const name=text(input.name,58)
      if(!current || !name)return {error:'Monitor or name is missing.'}
      const updated={...current,name,filter:criteria(input),scanned:0,hits:0,changed:[],seen:{}}
      set({monitors:this.state.monitors.map(m=>m.id===current.id?updated:m)})
      await this.scan()
    }else if(kind==='create'){
      const name=text(input.name,58)
      if(!name)return {error:'Give this monitor a name.'}
      const filter=criteria(input)
      if(this.state.monitors.length>=limit)return {error:'Your plan has reached its monitor limit.'}
      const m:Monitor={name,filter,id:crypto.randomUUID(),scanned:0,hits:0,seen:{},changed:[]}
      set({monitors:[...this.state.monitors,m]})
      await this.start()
      await this.scan()
      await agent.count('monitor_created')
      if(await this.record('activated',channel))await agent.count('first_monitor')
    }else if(kind==='delete'){
      set({monitors:this.state.monitors.filter(x=>x.id!==input.id)})
      await this.start()
    }else if(kind==='read'){
      set({monitors:this.state.monitors.map(x=>x.id===input.id?{...x,changed:[]}:x)})
    }else if(kind==='state'){
      if(previous<fresh-DAY){
        if(previous || this.state.monitors.length || this.state.saved.length)set({})
        if(previous && this.state.monitors.length){
          await agent.count('monitor_return')
          await this.start()
          if(previous<fresh-45*DAY)await this.scan()
        }
      }
    }else if(kind==='interest'){
      if(plan==='free'&&!billing.enabledFor('solo'))await this.record('solo_interest',channel)
    }else if(kind==='plans'){
      if(input.atLimit===true&&plan==='free'&&this.state.monitors.length>=limit)await this.record('monitor_limit',channel)
      if(!await this.ctx.storage.get('plans_seen')){
        await this.ctx.storage.put('plans_seen',fresh)
        await agent.count('plans_seen')
      }
    }else if(kind!=='confirm' && !(kind==='discard_checkout'&&billing.enabled()))return {error:'Action unavailable.'}
    return {saved:this.state.saved,monitors:this.state.monitors.map(({seen,...m},i)=>({...m,paused:i>=limit})),plan,limit,billing:billing.enabled(),pendingCheckout:await billing.hasPendingCheckout(),available:(['solo','consultant','studio'] as const).filter(t=>billing.enabledFor(t)),interested:!!await this.ctx.storage.get('solo_interest'),workspace:this.name}
  }
}
