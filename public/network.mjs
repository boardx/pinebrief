const el=id=>document.getElementById(id)
const params=new URLSearchParams(location.search)
let zh=(params.get('lang')||navigator.language).startsWith('zh')
const t=(en,cn)=>zh?cn:en
const fmt=n=>n.toLocaleString(zh?'zh-CN':'en-US')
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
function link(url,label){
  try{
    const u=new URL(url)
    if(u.protocol==='https:'&&!u.username&&!u.password)return '<a href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>'
  }catch{}
  return ''
}
const fold=s=>String(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const countries=['en','zh'].map(locale=>new Intl.DisplayNames(locale,{type:'region'}))
function country(code,chinese=zh){
  if(!code)return chinese?'未公布':'Unspecified'
  try{return countries[Number(chinese)].of(code)}catch{return code}
}
const kinds={vc:['Venture capital','风险投资'],pe:['Private equity','私募股权'],private:['Private capital','私募资本'],angel:['Angel investor','天使投资人'],network:['Angel network','天使网络'],corporate:['Corporate investor','企业投资'],impact:['Impact investor','影响力投资'],accelerator:['Accelerator','加速器'],debt:['Debt finance','债务融资'],family:['Family office','家族办公室']}
const tiers={filing:['Filings & managers','申报或管理人记录'],classification:['Registered business type','企业登记分类'],directory:['Directory lead','名录线索']}
const label=(labels,k)=>labels[k]?.[Number(zh)]||k
const ukCredit='Contains public sector information licensed under the Open Government Licence v3.0 (https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).'
const auCredit='© Commonwealth of Australia 2020 · CC BY 3.0 AU (https://creativecommons.org/licenses/by/3.0/au/) · Filtered and adapted by Pinebrief.'
const storage='pinebrief.network.v1'
let saved=new Set(),volatile=false
try{
  const ids=JSON.parse(localStorage.getItem(storage)||'[]')
  if(Array.isArray(ids))saved=new Set(ids.filter(x=>typeof x==='string'))
}catch{volatile=true}
let rows=[],data=[],results=[],loaded=false,onlySaved=false,page=0
const pageSize=20
const selects=['country','kind','tier','authority']
const credit='VC List (https://vclist.org/data/) · CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) · Selected, deduplicated and recategorised by Pinebrief.'
const free='Filtered from ESMA Registers and national sources. Original ESMA and CNMV records are available free of charge. No regulatory endorsement.'
function translate(){
  document.documentElement.lang=zh?'zh-CN':'en'
  const home=zh?'?lang=zh':'?lang=en'
  el('brand').href=el('home').href='/'+home
  el('report').href='/report/'+home
  el('report').title=t('Limited to the in-depth profiles','仅支持 深度档案')
  el('sources').href='/network-sources/'+home
  const labels={
    home:['Investor finder','投资人匹配'],here:['Network','机构名录'],report:['Match report','匹配报告'],lang:['中文','English'],
    over:['Investor research','全球投资机构研究'],title:['Investor records','投资机构与投资人名录'],
    intro:['Check the source behind a name. A record does not confirm that an investor accepts pitches or invests in your country.','按名称或登记号查证机构身份。名录收录不代表对方正在接收项目，也不能说明其投资地域。'],
    ql:['Search by name, ID or keyword','名称、编号或关键词'],cl:['Office country or region','机构所在地'],kl:['Investor type','机构类型'],tl:['Evidence','证据等级'],al:['Source','资料来源'],
    reset:['Clear filters','清除筛选'],prev:['← Previous','← 上一页'],next:['Next →','下一页 →'],export:['Export saved CSV ↓','导出收藏 CSV ↓'],
    sources:['Sources, licences and methods →','数据来源、许可与方法 →'],
    limits:['Pinebrief filters and combines public records. Original records are free from ESMA Registers and Spain’s CNMV. No regulator endorses this directory. The match report draws only on the in-depth profiles in the investor finder.','Pinebrief 对公开资料做了筛选和整合。ESMA 和西班牙 CNMV 均免费提供原始资料，监管机构未为本名录背书。匹配报告仅使用首页的 深度档案。']
  }
  for(const [id,pair] of Object.entries(labels))el(id).textContent=t(...pair)
  document.title=el('title').textContent+' · Pinebrief'
  el('q').placeholder=t('Try Germany, health or a filing ID','如德国、风险投资或登记编号')
  el('credit').innerHTML=link('https://vclist.org/data/','VC List')+' · '+link('https://creativecommons.org/licenses/by/4.0/','CC BY 4.0')+t(' · Selected, deduplicated and recategorised by Pinebrief.',' · Pinebrief 已筛选、去重并调整分类。')
  if(!loaded)return
  const selected={country:k=>country(k==='?'?'':k),kind:k=>label(kinds,k),tier:k=>label(tiers,k),authority:k=>k}
  for(const id of selects){
    const select=el(id), previous=select.value
    const choices=[...new Set(rows.map(x=>x[id]||'?'))].map(k=>[k,selected[id](k)])
    choices.sort((a,b)=>a[1].localeCompare(b[1],zh?'zh':'en'))
    select.replaceChildren(new Option(t('All','全部'),''),...choices.map(([code,name])=>new Option(name,code)))
    select.value=previous
  }
}
function counts(){
  el('all').textContent=t('All','全部')+' '+fmt(rows.length)
  el('saved').textContent=t('Saved','收藏')+' '+fmt(saved.size)
  el('saved').setAttribute('aria-pressed',String(onlySaved))
  el('all').setAttribute('aria-pressed',String(!onlySaved))
  el('export').disabled=!saved.size
  el('hint').textContent=volatile?t('Storage unavailable. Saves are temporary. Export a copy before leaving.','本地存储不可用，离开前请导出临时收藏。'):
    onlySaved?t('Saved only in this browser. CSV includes all saved records, even those hidden by filters.','仅保存在当前浏览器。CSV 包含全部收藏，包括筛选隐藏的记录。'):
    t('Filings identify reported activity. Self-classifications and directory leads require further checks. Saves stay in this browser.','申报记录反映已申报的活动。企业登记分类和名录线索都需要进一步核实。收藏只保存在当前浏览器。')
}
const related=new Map()
function card(r){
  const match=related.get(r.id)
  const profile=match?'<a href="/investors/'+esc(match.id)+'?lang='+t('en','zh')+'">'+t('Same website · ','同域名档案 · ')+esc(match.name)+' →</a>':''
  const tags=[r.stages,r.regions,r.sectors].filter(Array.isArray).flat()
  const has=saved.has(r.id)
  const tier=Object.hasOwn(tiers,r.tier)?r.tier:'directory'
  return '<article><div><h2>'+esc(r.name)+'</h2><div class="facts"><span>'+esc(country(r.country))+'</span><span>'+esc(label(kinds,r.kind))+'</span></div><div class="facts">'+esc(r.authority)+' · '+esc(r.ref)+'</div></div>'+
    '<div class="proof"><div class="identity"><span class="tag '+tier+'">'+esc(label(tiers,tier))+'</span><span>'+esc(r.asOf)+'</span></div>'+
    '<p class="basis" lang="en">'+esc(r.basis)+'</p>'+
    (tags.length?'<div class="facts">'+esc(tags.join(' · '))+'</div>':'')+
    '<div class="links">'+link(r.source,t('Source record','原始出处'))+link(r.site,t('Website','机构网站'))+profile+'</div></div>'+
    '<button data-save="'+esc(r.id)+'" aria-pressed="'+has+'" aria-label="'+esc(t('Save ','收藏 ')+r.name)+'">'+(has?t('✓ Saved','✓ 已收藏'):t('+ Save','+ 收藏'))+'</button></article>'
}
function render(scroll=false){
  counts()
  const pages=Math.ceil(results.length/pageSize)
  page=Math.max(0,Math.min(page,pages-1))
  const start=page*pageSize
  el('count').textContent=results.length?fmt(start+1)+'–'+fmt(Math.min(results.length,start+pageSize))+' / '+fmt(results.length)+t(' records',' 条记录'):t('No results','没有匹配记录')
  el('list').innerHTML=results.length?results.slice(start,start+pageSize).map(card).join(''):'<p class="empty">'+(onlySaved&&!saved.size?t('No saved records yet. Choose All and save a record.','暂时没有收藏。请在全部记录中选择要收藏的机构。'):t('Try another keyword or clear the filters.','试试其他关键词或清除筛选条件。'))+'</p>'
  el('page').textContent=pages?fmt(page+1)+' / '+fmt(pages):'0'
  el('prev').disabled=page===0
  el('next').disabled=page+1>=pages
  if(scroll)el('count').scrollIntoView({block:'start'})
}
function filter(){
  const terms=fold(el('q').value).split(' ').filter(Boolean)
  const active=selects.map(id=>[id,el(id).value]).filter(([,v])=>v)
  results=data.filter(({r,index})=>(!onlySaved||saved.has(r.id))&&active.every(([k,v])=>(r[k]||'?')===v)&&terms.every(q=>index.includes(q))).map(x=>x.r)
  page=0
  render()
}
function download(){
  const headers=['name','country','kind','tier','authority','ref','asOf','basis','source','site','stages','regions','sectors','attribution']
  const csv=[headers]
  for(const r of rows)if(saved.has(r.id)){
    const row={...r,attribution:r.authority==='VC List'?credit:r.authority==='Companies House'?ukCredit:r.authority.startsWith('business.gov.au')?auCredit:[r.authority+' · '+r.asOf,'Pinebrief · https://pinebrief.boardx.us/network-sources/',['AMF France','ESMA Registers','CNMV'].includes(r.authority)?free:''].join(' ')}
    csv.push(headers.map(k=>Array.isArray(row[k])?row[k].join(' | '):row[k]??''))
  }
  const quote=value=>{
    let s=String(value).replace(/[\u0000-\u001f\u007f]/g,' ')
    if(/^[=+@-]/.test(s.normalize('NFKC').replace(/[\s\p{Cf}]/gu,'')))s="'"+s
    return '"'+s.replaceAll('"','""')+'"'
  }
  const text=csv.map(row=>row.map(quote).join(',')).join('\r\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv;charset=utf-8'}))
  a.download='pinebrief-network.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
async function start(){
  translate()
  el('status').textContent=t('Loading records…','正在加载名录…')
  try{
    const res=await fetch('/registry.json',{credentials:'omit'})
    if(!res.ok)throw Error('unavailable')
    rows=(await res.json()).records
    if(!Array.isArray(rows)||!rows.length)throw Error('empty')
    const host=s=>new URL(s).hostname.replace(/^www\./,'')
    try{
      const deep=await (await fetch('/api/investors')).json()
      const profiles=new Map(deep.records.filter(p=>p.type!=='angel').map(p=>[host(p.source),p]))
      for(const r of rows){
        const p=r.site&&profiles.get(host(r.site))
        if(p)related.set(r.id,p)
      }
    }catch{/* Standalone register lookup still works. */}
    const priority=r=>(related.has(r.id)?20:0)+(r.tier==='filing'?4:0)+(r.kind==='vc'?2:0)+(r.site?1:0)
    rows.sort((a,b)=>priority(b)-priority(a))
    const possible=new Set(rows.map(r=>r.id))
    saved=new Set([...saved].filter(id=>possible.has(id)))
    data=rows.map(r=>({r,index:fold([r.name,r.ref,r.id,r.country,country(r.country,true),country(r.country,false),r.kind,kinds[r.kind],tiers[r.tier],r.authority,r.basis,r.site,r.stages,r.regions,r.sectors].flat().join(' '))}))
    loaded=true
    fetch('/api/founder-event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'network'}),keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'}).catch(()=>{})
    translate()
    el('q').value=(new URLSearchParams(location.hash.slice(1)).get('q')||params.get('q')||'').slice(0,160)
    const code=(params.get('country')||'').toUpperCase()
    if(code&&/^[A-Z]{2}$/.test(code)){
      if(!rows.some(r=>r.country===code))el('country').add(new Option(country(code),code))
      el('country').value=code
    }
    el('credit').hidden=!rows.some(r=>r.authority==='VC List')
    el('ukCredit').hidden=!rows.some(r=>r.authority==='Companies House')
    el('auCredit').hidden=!rows.some(r=>r.authority.startsWith('business.gov.au'))
    el('workspace').hidden=false
    el('status').hidden=true
    filter()
  }catch{
    el('status').textContent=t('Unable to load records. Reload to try again.','名录加载失败，请刷新页面重试。')
  }
}
el('lang').onclick=()=>{
  zh=!zh
  const url=new URL(location.href)
  url.searchParams.set('lang',zh?'zh':'en')
  history.replaceState(null,'',url)
  translate()
  if(loaded)render()
}
el('q').oninput=filter
for(const id of selects)el(id).onchange=filter
el('reset').onclick=()=>{for(const id of [...selects,'q'])el(id).value='';filter();el('q').focus()}
for(const id of ['all','saved'])el(id).onclick=()=>{onlySaved=id==='saved';filter()}
el('prev').onclick=()=>{page--;render(true)}
el('next').onclick=()=>{page++;render(true)}
el('export').onclick=download
el('list').onclick=e=>{
  const button=e.target.closest('button[data-save]')
  if(!button)return
  const id=button.dataset.save
  if(saved.has(id))saved.delete(id)
  else saved.add(id)
  try{localStorage.setItem(storage,JSON.stringify([...saved]))}catch{volatile=true}
  if(onlySaved)results=results.filter(r=>saved.has(r.id))
  render()
  if(!onlySaved)el('list').querySelector('[data-save="'+CSS.escape(id)+'"]')?.focus({preventScroll:true})
}
start()
