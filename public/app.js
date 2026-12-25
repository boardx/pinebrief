import {icon,emblem} from './icons.js'
const $=s=>document.querySelector(s), $$=s=>document.querySelectorAll(s)
const html=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const date=s=>s?new Date(s).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}):'Not listed'
const money=n=>n?'$'+n.toLocaleString('en-US'):'Not listed'
const elapsed=t=>{const min=Math.max(0,Math.floor((Date.now()-new Date(t))/60000));return min<1?'just now':min<60?min+'m ago':min<1440?Math.floor(min/60)+'h ago':Math.floor(min/1440)+'d ago'}
for(const i of $$('i[data-icon]'))i.innerHTML=icon(i.dataset.icon)
const modal=$('#modal')
let tab='discover',page=1,filters={},selected,listing=0,toastTimer,timer,grantDetail,subscribeFilter
let desk={saved:[],monitors:[],plan:'free',limit:1,billing:false,available:[],interested:false}
let init={applicants:[],categories:[]}
const channels=['linkedin','reddit','facebook','x','bluesky','fediverse','share']
const incoming=new URL(location.href).searchParams.get('utm_source')
if(channels.includes(incoming))sessionStorage.setItem('pinebrief.channel',incoming)
const referral=sessionStorage.getItem('pinebrief.channel')
const channel=channels.includes(referral)?referral:'direct'
const campaign=source=>'?utm_source='+source+'&utm_medium=social&utm_campaign=first10'
const guidePath='/compare/great-lakes'
if(channel!=='direct')$('#guideLink').href=guidePath+campaign(channel)
const monitor=()=>desk.monitors.find(m=>m.id===selected)
const saved=id=>desk.saved.includes(id)
const storageKey='pinebrief.key.v1'
let secret=localStorage.getItem(storageKey)
if(!/^[a-f0-9]{64}$/.test(secret)){
  secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('')
  localStorage.setItem(storageKey,secret)
}
function toast(msg){
  clearTimeout(toastTimer)
  const el=modal.open?$('#dialogError'):$('#toast')
  if(!el)return
  el.textContent=msg
  toastTimer=setTimeout(()=>el.textContent='',4200)
}
async function api(path,data,token){
  if(path==='workspace')data={...data,channel}
  const res=await fetch('/api/'+path,{...(data?{method:'POST',body:JSON.stringify(data)}:{}),headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},signal:AbortSignal.timeout(30000)})
  const result=await res.json().catch(()=>null)
  if(!res.ok||!result)throw new Error(result?.error||'Connection interrupted. Retry in a moment.')
  return result
}
async function workspace(action,props={}){
  const result=await api('workspace',{action,...props},secret)
  if(result.url){location.assign(result.url);return}
  desk=result
  if(tab==='monitors' && !monitor() && desk.monitors.length){
    selected=desk.monitors[0].id
    filters={...monitor().filter}
    $('#search').value=filters.q
    $('#sort').value=filters.sort
  }
  $('#savedCount').textContent=desk.saved.length||''
  $('#notify').textContent=desk.monitors.filter(m=>!m.paused).reduce((n,m)=>n+m.changed.length,0)||''
}
function show(content,drawer=false){
  modal.className=drawer?'drawer':''
  modal.innerHTML=`<div class="modalbody"><button class="close" data-act="close" aria-label="Close">${icon('close')}</button>${content}<p class="danger" id="dialogError" role="status"></p></div>`
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
modal.addEventListener('click',e=>{if(e.target===modal)modal.close()})
function sync(){
  const s=init.status
  const stale=s.stale||s.failures||s.source==='snapshot'
  $('#status').classList.toggle('delayed',!!stale)
  $('#status').innerHTML=(s.source==='snapshot'?'Source snapshot':stale?'Last scan':'Agent active')+' <b></b> '+(stale?'':'Synced ')+elapsed(s.syncedAt)
  $('#status').title='Directory updated '+new Date(s.syncedAt).toLocaleString()+' · '+s.details+' detailed records'
  $('#notice').textContent=s.stale?'The directory is delayed. Check current dates on Grants.gov. Automatic retries are active.':''
}
function option(list,choice){
  return list.map(x=>`<option ${x===choice?'selected':''}>${html(x)}</option>`).join('')
}
const tagFields={smart:'Smart matching',applicant:'',category:'',min:'Max award ≥ ',within:'Due in ',noShare:'No cost share'}
function tags(){
  const active=Object.keys(tagFields).filter(k=>filters[k])
  $('#filterCount').textContent=active.length||''
  $('#tags').innerHTML=active.map(k=>{
    const label=tagFields[k]+(k==='noShare'||k==='smart'?'':k==='min'?money(+filters.min):k==='within'?filters[k]+' days':filters[k])
    return `<button class="tag" data-remove="${k}">${html(label)} ${icon('close')}</button>`
  }).join('')+(active.length?'<button class="text" data-act="reset">Reset</button>':'')
}
function explainSearch({mode,terms=[]}){
  const method=$('#matchMethod')
  const vector=mode==='vector'
  const expanded=mode==='expanded'
  const words=terms.join(', ')
  const label=vector?'Semantic and keyword matches':expanded?'Keyword expansion':'Literal keyword matches'
  method.textContent=filters.q?.trim()?label+(words?' · '+words:''):filters.smart?'Enter a project description to use smart matching.':''
  $('#sort option[value="recent"]').textContent=vector?'Best match':'Newest first'
}
function saveButton(id){
  return `<button class="save ${saved(id)?'saved':''}" data-save="${id}" aria-label="${saved(id)?'Unsave':'Save'} grant" aria-pressed="${saved(id)}">${icon('bookmark')}</button>`
}
function row(g){
  const days=g.close?Math.round((Date.parse(g.close)-Date.parse(new Date().toISOString().slice(0,10)))/86400000):null
  const newMatch=tab==='monitors' && monitor()?.changed.includes(g.id)
  const note=days===null?'':days<=0?'Due today':days===1?'1 day left':days+' days left'
  return `<div class="row" data-row="${g.id}"><div class="entry">${emblem(g)}<div>
  <button class="grant" data-grant="${g.id}">${html(g.title)}</button>
  <p class="org"><span>${html(g.agency||g.code)}</span><b>·</b><span>${html(g.number)}</span></p>
  ${(tab==='monitors'||filters.q)&&g.reasons?.length?`<p class="reasons">${newMatch?'<b>New or updated</b> · ':''}${html(g.reasons.join(' · '))}</p>`:newMatch?'<p class="reasons"><b>New or updated</b></p>':''}
  </div></div>
  <div class="money">${g.ceiling?money(g.ceiling):'<small>Not listed</small>'}</div>
  <div class="due">${date(g.close)}<small class="${days<=14?'urgent':''}">${note}</small></div>${saveButton(g.id)}</div>`
}
function empty(iconName,title,desc,action,label){
  return `<div class="empty">${icon(iconName)}<h2>${title}</h2><p>${desc}</p><button class="secondary" data-act="${action}">${label}</button></div>`
}
function watchList(){
  const el=$('#monitors')
  el.hidden=tab!=='monitors'
  if(el.hidden)return
  const m=monitor()
  if(!m){el.innerHTML=empty('radar','Start tracking a funding area','Get new matches in a private feed and add deadlines to your calendar.','new','Create monitor');return}
  el.innerHTML=`<div class="watches">${desk.monitors.map(w=>`<button data-watch="${w.id}" class="watch ${m.id===w.id?'active':''}"><b>${html(w.name)}</b><small>${w.paused?'Paused · plan limit':w.hits+' matches · '+w.changed.length+' updates'}</small></button>`).join('')}</div>
  <div class="between watchbar"><span>${m.paused?'Paused':m.scanned?'Last scan '+elapsed(m.scanned)+' · every 4 hours':'Scan pending'}</span><div class="inline">
  ${m.paused?'':`<button data-act="edit">Edit monitor</button><button data-act="feed">${icon('rss')} Subscribe</button>${m.changed.length?'<button data-act="read">Mark seen</button>':''}`}
  <button data-act="delete">Delete monitor</button></div></div>`
}
async function load(){
  const seq=++listing
  clearTimeout(timer)
  tags()
  $('#matchMethod').textContent=''
  $('.guide').hidden=tab!=='discover'
  watchList()
  const hidden=tab==='monitors' && (!monitor()||monitor().paused)
  $('#collection').hidden=!!hidden
  if(hidden)return
  $('#headline').textContent=tab==='saved'?'Saved grants':tab==='monitors'?'Matching grants':'Open grants'
  $('#list').setAttribute('aria-busy','true')
  $('#pager').innerHTML=''
  try{
    const data=await api('search',{...filters,page,...(tab==='saved'?{ids:desk.saved}:{})})
    if(seq!==listing)return
    const {total,items}=data
    explainSearch(data)
    const pages=Math.ceil(total/15)
    if(page>pages && page>1){page=Math.max(1,pages);return load()}
    $('#total').textContent=total.toLocaleString()
    if(items.length)$('#list').innerHTML=items.map(row).join('')
    else if(tab==='saved'&&!desk.saved.length)$('#list').innerHTML=empty('bookmark','Your shortlist is empty','Save an opportunity with its bookmark button.','discover','Discover grants')
    else $('#list').innerHTML=empty('search','No matching grants','Try a broader search or remove a filter.','reset','Clear search')
    if(pages>1)$('#pager').innerHTML=`<span>Page ${page} of ${pages}</span><div class="inline"><button class="secondary" data-page="${page-1}" ${page===1?'disabled':''}>Previous</button><button class="secondary" data-page="${page+1}" ${page===pages?'disabled':''}>Next</button></div>`
  }catch(e){
    if(seq===listing)$('#list').innerHTML=empty('radar','Couldn’t load grants',html(e.message),'retry','Try again')
  }finally{if(seq===listing)$('#list').removeAttribute('aria-busy')}
}
function apply(values={}){
  page=1
  filters={...values}
  $('#search').value=filters.q||''
  $('#sort').value=filters.sort||'recent'
  return load()
}
function switchTab(t,id){
  tab=t
  for(const b of $$('[data-tab]'))b.classList.toggle('active',b.dataset.tab===t)
  if(tab==='monitors')selected=id||desk.monitors[0]?.id
  return apply(tab==='monitors'?monitor()?.filter:{})
}
function form(create=false,f=filters,edit=false,preset=''){
  if(!edit && create && desk.monitors.length>=desk.limit)return plans(true)
  show(`<h2 id="dialogTitle">${edit?'Edit monitor':create?'Create monitor':'Filter grants'}</h2>
  <p>${create?'Pinebrief checks for matches every four hours. Follow up to 50 current results via RSS or calendar.':'Select the criteria that matter. Filters with a set value exclude notices missing that field.'}</p>
  <form id="criteria" data-create="${create}"><div class="fields">
  ${create?'<label>Monitor name<input name="name" required maxlength="58" placeholder="e.g. Watershed restoration"></label>':''}
  <label>Keywords <small>· separate alternatives with commas</small><input name="q" value="${html(f.q)}" maxlength="120" placeholder="e.g. climate, clean energy"></label>
  <label class="smart"><input type="checkbox" name="smart" ${f.smart?'checked':''}>Smart matching
  <small>Find related topics from a short description such as “clean rivers”. If semantic search is unavailable, Pinebrief tries related keywords. Use public project details only.</small></label>
  <label>Funding category<select name="category"><option value="">Any category</option>${option(init.categories,f.category)}</select></label>
  <label>Applicant type<select name="applicant"><option value="">Any applicant</option>${option(init.applicants,f.applicant)}</select></label>
  <div class="halves"><label>Min. award ceiling ($)<input name="min" type="number" min="0" max="10000000000" placeholder="Any amount" value="${+f.min||''}"></label>
  <label>Deadline<select name="within"><option value="">Any time</option>${[7,30,90].map(n=>`<option value="${n}" ${n===Number(f.within)?'selected':''}>Within ${n} days</option>`).join('')}</select></label></div>
  <label><input type="checkbox" name="noShare" ${f.noShare?'checked':''}>No cost share required</label>
  <input type="hidden" name="sort" value="${html(f.sort||'recent')}"></div>
  <div class="footbuttons"><button type="button" class="secondary" data-act="${create?'close':'reset'}">${create?'Cancel':'Clear all'}</button><button class="primary">${create?'Start monitoring':'Apply filters'}</button></div></form>`)
  if(preset)$('#criteria input[name=name]').value=preset
  if(edit){
    $('#criteria').dataset.id=monitor().id
    $('#criteria input[name=name]').value=monitor().name
    $('#criteria .primary').textContent='Save changes'
  }
  $('#criteria input').focus()
}
modal.addEventListener('submit',async e=>{
  e.preventDefault()
  const form=e.target
  const el=e.submitter
  el.disabled=true
  try{
    const data=Object.fromEntries(new FormData(form))
    data.noShare=!!data.noShare
    data.smart=!!data.smart
    data.within=+data.within
    data.min=+data.min
    if(form.dataset.create==='true'){
      const id=form.dataset.id
      await workspace(id?'edit':'create',{...data,id})
      modal.close()
      await switchTab('monitors',id||desk.monitors.at(-1).id)
      toast(id?'Monitor updated':'Monitor started')
    }else{modal.close();await apply(data)}
  }catch(e){toast(e.message)}
  finally{el.disabled=false}
})
async function detail(id,create=false){
  grantDetail=id
  show('<h2 id="dialogTitle">Reading notice…</h2>',true)
  const g=await api('grants/'+id)
  if(!modal.open||grantDetail!==id)return
  subscribeFilter=g.categories.length?{category:g.categories[0]}:{q:g.code}
  if(create)return form(true,subscribeFilter)
  const share=g.costShare===null?'Not listed':g.costShare?'Required':'Not required'
  show(`<div class="overline">${html(g.agency||g.code)}</div>
  <h2 id="dialogTitle">${html(g.title)}</h2>
  <div class="between"><small>${html(g.number)}</small>${saveButton(g.id)}</div>
  <dl><div><dt>Max award</dt><dd>${money(g.ceiling)}</dd></div><div><dt>Deadline</dt><dd>${date(g.close)}</dd></div>
  <div><dt>Min award</dt><dd>${money(g.floor)}</dd></div><div><dt>Cost sharing</dt><dd>${share}</dd></div></dl>
  <div id="insight"></div>
  <h3>Opportunity overview</h3><p>${html(g.summary?.length>400?g.summary.slice(0,397)+'…':g.summary||'Details are being indexed. See the official notice for the full description.')}</p>
  ${g.summary?.length>400?`<details><summary>Read source excerpt</summary><p>${html(g.summary)}</p></details>`:''}
  <div class="note"><div class="overline">Pinebrief · Screening checklist</div><h3>${html(g.brief.flag)}</h3>
  <ol>${g.brief.tasks.map(t=>'<li>'+html(t)+'</li>').join('')}</ol></div>
  <div class="draft"><a class="secondary" href="/briefs/${id}.eml" download="pinebrief-${id}.eml">Download email draft (.eml) ↓</a>
  <small>Includes upcoming milestones at D−14, D−7 and D−2 when a deadline is listed. No recipient is added and nothing is sent.</small></div>
  <h3>Listed applicant types</h3>${g.eligibility.length?'<ul>'+g.eligibility.map(x=>'<li>'+html(x)+'</li>').join('')+'</ul>':'<p>Check the full notice for eligibility.</p>'}
  <p>Confirm eligibility and the precise cutoff in the agency notice. Planning dates are estimates.</p>
  <div class="footbuttons"><button class="secondary" data-act="similar">${icon('radar')} Monitor similar</button>
  <a class="primary" target="_blank" rel="noopener" href="${html(g.url)}">Grants.gov ${icon('out')}</a></div>
  <div class="footbuttons"><a target="_blank" rel="noopener" class="text" href="/grants/${id}">Public brief ↗</a><button class="text" data-act="share">Copy link</button></div>`,true)
  if(init.status.ai&&g.summary){
    const area=$('#insight')
    area.innerHTML='<p>Preparing a short summary…</p>'
    const result=await api('insight/'+id,{}).catch(()=>null)
    area.innerHTML=result?.note?`<h3>AI summary</h3><p>${html(result.note)}</p><small>Generated from the excerpt below. Verify with the agency.</small>`:''
  }
}
const tiers=[
  ['free','Free',0,1],['solo','Solo',19,3],['consultant','Consultant',99,5],['studio','Studio',249,20]
]
const available=key=>desk.plan==='free' && key!=='free' && desk.available?.includes(key)
function price([key,title,fee,n]){
  const current=desk.plan===key
  const preview=key!=='free'&&!current&&!desk.available?.includes(key)
  return `<section class="price ${key}"><div class="between"><h3>${title} ${current?'<small>Current</small>':preview?'<small>Preview</small>':''}</h3><b>$${fee} / month</b></div>
  <p>${n} active monitor${n===1?'':'s'} · checks every four hours</p>
  ${available(key)?`<button class="${key==='solo'?'primary':'text'}" data-plan="${key}">Choose ${title}</button>`:''}
  ${preview && key==='solo' && desk.plan==='free'?`<div class="interest" role="status">
  ${desk.interested?'<b>Thanks. Your interest was recorded.</b>':'<button class="secondary" data-act="interest">I’m interested in Solo</button>'}
  <small>Anonymous interest only. No charge, reservation or signup.</small></div>`:''}</section>`
}
function plans(full=false){
  void api('workspace',{action:'plans',atLimit:full},secret).catch(()=>{})
  show(`<h2 id="dialogTitle">Monitor plans</h2>
  <p>${full?'You’ve reached your monitor limit. Edit your existing monitor for free or choose a plan with room for a second project. ':''}All plans include grant discovery, shortlists, screening briefs, RSS and calendar feeds.</p>
  ${!desk.available?.length?'<div class="callout">Checkout is closed. The free plan is available without a card.</div>':''}
  ${tiers.map(price).join('')}
  ${desk.pendingCheckout?'<div class="callout">You have an unfinished checkout. Choose the same plan to resume it. <button class="text" data-act="discard">Expire unpaid checkout</button></div>':''}
  <p class="billing-note">Merchant · boardx.us. Subscriptions renew monthly in USD. Cancel through Manage billing to stop renewal at the end of the billing period. Keep your private workspace key.</p>
  <div class="footbuttons">${desk.billing && desk.plan!=='free'?'<button class="text" data-act="portal">Manage billing</button>':''}<button class="primary" data-act="close">Done</button></div>`)
}
function checkout(key){
  const tier=tiers.find(([id])=>id===key)
  if(!tier||!available(key))return plans()
  show(`<h2 id="dialogTitle">Subscribe to ${tier[1]}</h2>
  <p><b>$${tier[2]} USD per month</b> for ${tier[3]} active monitors. Your subscription with boardx.us renews monthly until you cancel through Manage billing.</p>
  <div class="fields"><p>Save a copy of your private key first. You’ll need it to manage your subscription and cancel.</p>
  <button class="secondary" data-act="copykey">Copy private key</button>
  <label><input type="checkbox" id="ack" value="${key}">I’ve stored my private key safely.</label></div>
  <div class="footbuttons"><button class="secondary" data-act="plans">Back</button><button class="primary" data-act="checkout">Continue to Stripe</button></div>`)
}
function settings(){
  show(`<h2 id="dialogTitle">Private workspace</h2>
  <p>${desk.monitors.length} of ${desk.limit} monitors in use. Your browser holds the only key to this workspace. Save a copy before clearing your browser data. Anyone with this key can access your monitors and billing.</p>
  <div class="footbuttons"><button class="secondary" data-act="copykey">Copy private key</button><button class="text" data-act="plans">View plans</button></div>
  <h3>Open another workspace</h3>
  <p>Keep your current key first. Opening a different workspace replaces this browser’s key.</p>
  <div class="fields"><label>Private key<input type="password" autocomplete="off" id="restore" maxlength="64"></label></div>
  <button class="primary" data-act="restore">Open workspace</button>`)
}
function about(){
  show(`<h2 id="dialogTitle">How Pinebrief works</h2>
  <p>We scan posted US federal grant notices on Grants.gov every four hours. Details are refreshed in batches, usually daily. Missing fields are excluded when you apply a specific filter. Notices past their listed date leave the radar.</p>
  <h3>Matching and delivery</h3>
  <p>Keywords match phrases in titles, descriptions, identifiers, agencies and categories. Separate up to eight alternatives with commas. Smart matching adds related terms and may send your search to Cloudflare Workers AI to find grants on similar topics. All other filters must match. A monitor tracks its first 50 results for new entries and changes to the title, deadline, ceiling or cost sharing. Free monitors sleep after 45 days of inactivity and resume when opened.</p>
  <h3>Source and limitations</h3>
  <p>Grant notices are public. Pinebrief adds planning checklists and may use Cloudflare Workers AI to summarize public excerpts. A match does not establish eligibility. Verify the official notice before applying. Pinebrief does not submit applications.</p>
  <h3>Privacy</h3>
  <p>Your browser stores a private access key. Cloudflare hosts the workspace, monitor criteria, saved IDs and subscription state. Keep your key and feed links private. Use broad topics without confidential details. Deleting a monitor revokes its feeds. We save a referral channel per workspace to count aggregate activity and limit traffic by IP. Payment details, when enabled, are handled by Stripe.</p>
  <h3>Last directory scan</h3><p>${html(new Date(init.status.syncedAt).toLocaleString())} · ${init.status.details} of ${init.status.total} current grants indexed with a description.</p>`)
}
function feed(){
  const m=monitor()
  const base=location.origin+'/feeds/'+desk.workspace+'/'+m.id
  show(`<h2 id="dialogTitle">Subscribe to ${html(m.name)}</h2>
  <p>Paste the private URL into your RSS reader or calendar’s subscribe field. It follows up to 50 matching grants. Your app determines how often it refreshes. Grants without a deadline only appear in RSS.</p>
  <div class="fields">${['rss','ics'].map(ext=>`<label>${ext==='rss'?'RSS feed':'Calendar subscription'}<input id="${ext}" readonly value="${base}.${ext}"></label>
  <div class="inline"><button class="secondary" data-copy="${ext}">Copy URL</button><a class="text" href="${base}.${ext}" download="pinebrief.${ext}">Download .${ext}</a></div>`).join('')}</div>
  <p>Anyone with a link can read the monitor name and matches. Delete this monitor to revoke both links.</p>`)
}
async function copy(value){
  await navigator.clipboard.writeText(value)
  toast('Copied to clipboard')
}
const actions={
  edit:()=>form(true,monitor().filter,true),
  close:()=>modal.close(),discover:()=>switchTab('discover'),retry:()=>boot(),filter:()=>form(),new:()=>form(true),
  reset:()=>{modal.close();return apply()},similar:()=>form(true,subscribeFilter),workspace:settings,feed,about,
  share:()=>copy(location.origin+'/grants/'+grantDetail),
  shareGuide:()=>copy(location.origin+guidePath+campaign('share')),
  interest:async()=>{
    const box=$('.interest')
    await workspace('interest')
    if(desk.interested && box?.isConnected)box.closest('.price').outerHTML=price(tiers[1])
  },
  plans:()=>plans(),portal:()=>workspace('portal'),copykey:()=>copy(secret),
  discard:async()=>{await workspace('discard_checkout');plans()},
  restore:async()=>{
    const candidate=$('#restore').value.trim()
    if(!/^[a-f0-9]{64}$/.test(candidate))throw Error('Enter the 64-character private key.')
    await api('workspace',{action:'state'},candidate)
    localStorage.setItem(storageKey,candidate)
    location.replace('/radar/')
  },
  read:async()=>{await workspace('read',{id:selected});await load()},
  delete:()=>show(`<h2 id="dialogTitle">Delete monitor?</h2><p>${html(monitor().name)} will stop running. Its RSS and calendar links will expire immediately.</p><div class="footbuttons"><button class="secondary" data-act="close">Cancel</button><button class="primary" data-act="confirmDelete">Delete monitor</button></div>`),
  confirmDelete:async()=>{await workspace('delete',{id:selected});modal.close();await switchTab('monitors')},
  checkout:async()=>{
    if(!$('#ack').checked)throw Error('Keep a copy of the key to access your subscription later.')
    if(!available($('#ack').value))return plans()
    await workspace('checkout',{plan:$('#ack').value})
  }
}
document.addEventListener('click',async event=>{
  const el=event.target.closest('button,[data-row]')
  if(!el||el.disabled||!Object.keys(el.dataset).length)return
  const d=el.dataset
  el.disabled=true
  try{
    if(d.act)await actions[d.act]()
    else if(d.tab)await switchTab(d.tab)
    else if(d.watch)await switchTab('monitors',d.watch)
    else if(d.copy)await copy($('#'+d.copy).value)
    else if(d.page){page=+d.page;await load();$('#collection').scrollIntoView({behavior:'smooth'})}
    else if(d.remove){delete filters[d.remove];await apply(filters)}
    else if(d.save){
      await workspace('save',{id:d.save,value:!saved(d.save)})
      for(const b of $$('[data-save="'+d.save+'"]'))b.outerHTML=saveButton(d.save)
      if(tab==='saved')await load()
    }else if(d.grant||d.row)await detail(d.grant||d.row)
    else if(d.plan)checkout(d.plan)
  }catch(e){toast(e.message)}
  finally{el.disabled=false}
})
$('#search').addEventListener('input',e=>{
  filters.q=e.target.value
  page=1
  clearTimeout(timer)
  ++listing
  timer=setTimeout(load,filters.smart?600:280)
})
$('#sort').onchange=e=>apply({...filters,sort:e.target.value})
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&!modal.open&&e.target.tagName!=='INPUT'){e.preventDefault();$('#search').focus()}
})
async function boot(){
  try{
    const query=new URL(location.href).searchParams
    const [info]=await Promise.all([api('init'),workspace('state')])
    init=info
    sync()
    await load()
    if(query.has('checkout')){
      const id=query.get('checkout')
      history.replaceState(null,'','/radar/')
      await workspace('confirm',{sessionId:id})
      toast('Plan verified · '+desk.plan)
      return
    }
    if(query.get('offer')==='solo')return plans()
    const track=query.get('track')
    if(/^[1-9]\d{0,11}$/.test(track)){
      const grant=await api('grants/'+track)
      if(!grant.number)throw Error('This notice has no opportunity number.')
      const name=grant.title.replace(/^Great Lakes Restoration Initiative:\s*/i,'').replace(/ Grant Program$/i,'').slice(0,58)
      return form(true,{q:grant.number,smart:false},false,name||grant.number.slice(0,58))
    }
    const id=query.get('grant')||query.get('monitor')
    if(/^\d+$/.test(id))await detail(id,query.has('monitor'))
    const topic=query.get('topic')
    if(topic && init.topics?.[topic] && Object.hasOwn(init.topics,topic)){
      await apply({category:init.topics[topic]})
      form(true)
    }
  }catch(e){
    if(init.status)return toast(e.message)
    $('#status').textContent='Reconnect to scan'
    $('#list').innerHTML=empty('radar','Couldn’t connect',html(e.message),'retry','Try again')
  }
}
boot()
setInterval(async()=>{
  if(document.hidden||modal.open||!init.status)return
  try{
    const next=await api('init?refresh=1')
    const changed=next.status.syncedAt!==init.status.syncedAt||next.status.details!==init.status.details
    init=next
    sync()
    await workspace('state')
    if(changed||tab==='monitors')await load()
  }catch{ $('#status').textContent='Offline · Retrying' }
},300000)
