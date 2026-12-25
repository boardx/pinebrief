import {icon} from './icons.js'
import {marketName} from './markets.mjs'

const $=s=>document.querySelector(s)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const url=new URL(location.href)
const keyName='pinebrief.founder.report'
const valid=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const read=k=>{try{return localStorage.getItem(k)}catch{return null}}
const saved=k=>{try{return JSON.parse(read('pinebrief.founder.'+k))}catch{return null}}
const remember=code=>{try{localStorage.setItem(keyName,code);return read(keyName)===code}catch{return false}}
const makeCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')
let zh=(url.searchParams.get('lang')||String(saved('lang')||navigator.language)).startsWith('zh')
const t=(en,cn)=>zh?cn:en
const key=()=>valid(read(keyName))?read(keyName):null
let token=key(),order=null,records=[],chosen=new Set(),busy=false,notice='',pending=!!token
const returned=['paid','cancel'].includes(url.searchParams.get('report'))
const names=id=>records.find(r=>r.id===id)?.name||id
const label=state=>({
  open:t('Checkout ready','订单待支付'),processing:t('Confirming payment','正在核实付款'),paid:t('Your report is ready','报告已生成'),
  expired:t('Checkout expired','此订单已过期'),reversed:t('Download unavailable','下载权限已暂停')
}[state]||t('Checking your order','正在查询订单'))
const rounds={idea:'想法期','pre-seed':'种子前轮',seed:'种子轮','series-a':'A 轮','series-b':'B 轮',growth:'成长期'}
const stage=s=>zh?rounds[s]||s:({'series-a':'Series A','series-b':'Series B'}[s]||s[0].toUpperCase()+s.slice(1))
const button=(id,text,cls='alt')=>'<button type="button" id="'+id+'" class="'+cls+'">'+text+'</button>'
function warning(text){
  notice=text
  $('#message').textContent=text
}
function draw(){
  document.documentElement.lang=zh?'zh-CN':'en'
  document.title=t('Fundraising preparation report','融资准备报告')+' · Pinebrief'
  $('#back').textContent=t('Investor finder','投资人目录')
  $('#home').href=$('#back').href='/'+(zh?'?lang=zh':'?lang=en')
  $('#lang').innerHTML=icon('globe')+t('中文','English')
  $('#intro').innerHTML='<div class="tag">'+t('Fundraising preparation report','融资准备报告')+'</div><h1>'+t('Plan your investor conversations','为投资人会谈做好准备')+'</h1><p>'+
   t('Compare up to ten investors and plan your next seven days. For each investor, get source links, questions to check, evidence to prepare and an opening pitch to adapt.',
     '对比最多十位投资人或机构，制定七天行动计划。报告为每家列出原始资料、待核实问题、会前材料和可改写的开场白。')+'</p><a href="/reports/sample?lang='+(zh?'zh':'en')+'" target="_blank" rel="noopener noreferrer">'+t('Preview a sample report','免费预览报告样本')+' '+icon('out')+'</a>'
  $('#privacy').textContent=t('We count page visits and clicks without search terms. Orders submit only profile IDs, language and a private access code. Stripe handles payment information separately.','匿名统计页面浏览与点击，不含搜索词。下单仅提交所选档案编号、语言和私密恢复码。支付信息由 Stripe 单独处理。')
  $('footer').textContent=t('Research for founders. Pinebrief does not contact investors, provide introductions or guarantee funding. Confirm terms with each investor.','本报告仅供创业者研究。Pinebrief 不代为联系投资人、不提供引荐、不保证获得融资。投资条件请向投资方确认。')
  const restore=$('#restore')
  restore.innerHTML='<summary>'+t('Restore a purchase','使用恢复码找回订单')+'</summary><p class="muted">'+t('Paste your 64-character code here. Keep this code private. Anyone with it can access the order.','粘贴 64 位恢复码。请妥善保密，持有此码的人都能访问订单。')+
    '</p><input type="password" autocomplete="off" spellcheck="false" maxlength="64" id="recover" aria-label="'+t('Recovery code','恢复码')+'">'+button('load',t('Check order','查询订单'))
  $('#load').disabled=busy
  $('#lang').disabled=busy
  if(pending||order){
    $('#directory').innerHTML='<div class="tag">'+t('Order details','订单详情')+'</div><h2 class="hint">'+label(order?.state)+'</h2>'+
      (order?'<ol>'+order.ids.map(id=>'<li>'+esc(names(id))+'</li>').join('')+'</ol><p class="muted">'+t('Report language','报告语言')+' · '+(order.zh?'中文':'English')+'</p>':'')+
      (token?'<details id="secret"><summary>'+t('Show private recovery code','查看私密恢复码')+'</summary><code>'+esc(token)+'</code>'+button('copy',t('Copy code','复制恢复码'))+'</details>':'')
  }else{
    $('#directory').innerHTML='<div class="flex"><h2>'+t('Choose investors','选择投资人')+'</h2><span id="counter" aria-live="polite"></span></div><p class="muted">'+t('Select 1–10 profiles. The price stays the same.','选择 1 至 10 份档案，价格不变。')+'</p><div class="search">'+icon('search')+
      '<input id="find" type="search" autocomplete="off" aria-label="'+t('Search investors','搜索投资人')+'" placeholder="'+t('Search by investor, market or sector','按名称、市场或行业搜索')+'"></div><div class="flex"><span id="matches" class="muted"></span>'+button('clear',t('Clear selection','清空所选'),'')+'</div><div id="list"></div>'
    $('#find').oninput=()=>{renderList();$('#list').scrollTop=0}
    $('#clear').onclick=()=>{chosen.clear();renderList();summary()}
    renderList()
  }
  summary()
  warning(notice)
}
function renderList(){
  const q=$('#find').value.trim().toLowerCase()
  const filtered=records.filter(r=>[r.name,r.id,r.focus,r.focusZh,...r.sectors,...r.people.map(p=>p.name),
    ...[...r.markets,...r.countries].flatMap(k=>[k,marketName(k,false),marketName(k,true)])].join(' ').toLowerCase().includes(q))
  $('#matches').textContent=t(filtered.length+' profiles',filtered.length+' 份档案')
  $('#counter').textContent=chosen.size+' / 10'
  $('#clear').disabled=!chosen.size||busy
  $('#list').innerHTML=filtered.map(r=>{
    const checked=chosen.has(r.id)
    const region=[...r.markets,...r.countries].slice(0,2).map(k=>marketName(k,zh))
    const hint=[region.join(', '),r.stages.slice(0,3).map(stage).join(' · ')].filter(Boolean).join('  /  ')
    return '<button class="row" data-investor="'+esc(r.id)+'" aria-pressed="'+checked+'" '+(busy||(!checked&&chosen.size===10)?'disabled':'')+'><span class="box">'+(checked?'✓':'')+'</span><span><b>'+esc(r.name)+'</b><small>'+esc(hint)+'</small></span></button>'
  }).join('')||'<p class="empty">'+(records.length?t('No matches. Try another search.','未找到匹配项，请更换关键词。'):t('Profiles unavailable. Reload to try again.','暂时无法加载档案，请刷新页面。'))+'</p>'
}
function summary(){
  const current=order?.state
  let detail='',actions=''
  if(!order&&!pending){
    detail='<h2>'+t('Your report','你的报告')+'</h2><p class="muted">'+t('One HTML download · English','单份 HTML 下载 · 中文')+'</p>'+
      (chosen.size?'<div class="chips">'+[...chosen].map(id=>'<button class="chip" data-investor="'+esc(id)+'" aria-label="'+t('Remove ','移除 ')+esc(names(id))+'"><span>'+esc(names(id))+'</span>'+icon('close')+'</button>').join('')+'</div>':'<p class="hint">'+t('Select a profile to begin.','先选择一份档案。')+'</p>')
    actions=button('buy',t('Review purchase · $29','确认购买 · 29 美元'),'primary')
  }else{
    detail='<h2>'+label(current)+'</h2>'
    if(current==='open')actions=button('resume',t('Continue to Stripe','前往 Stripe 支付'),'primary')+button('cancel',t('Cancel unpaid order','取消未支付订单'))
    if(current==='paid')actions=button('download',t('Download HTML report','下载 HTML 报告'),'primary')
    if(current==='processing')detail+='<p>'+t('Refresh in a moment. Do not pay again.','请稍后刷新状态，勿重复付款。')+'</p>'
    if(current==='reversed')detail+='<p>'+t('The payment was refunded or disputed.','订单付款已退款或存在争议。')+'</p>'
    if(current==='expired')actions=button('new',t('Choose a new report','重新选择报告'),'primary')
    if(token)actions+=button('refresh',t('Refresh order status','刷新订单状态'))
  }
  $('#summary').innerHTML='<div class="tag">'+t('One payment · No subscription','单次付款 · 无订阅')+'</div>'+detail+
    '<div class="price"><span>'+t('Report price','报告价格')+'</span><b>US$29</b></div><div class="actions">'+actions+'</div><p class="small">'+t('Payment handled by Stripe','由 Stripe 处理付款')+'</p>'
  for(const b of $('#summary').querySelectorAll('button'))b.disabled=busy
  if($('#buy'))$('#buy').disabled=busy||!chosen.size
}
function confirmOrder(){
  if(!chosen.size||chosen.size>10||busy||order||pending)return
  if(key()&&key()!==token){token=key();run('status');return}
  const code=makeCode()
  const modal=$('#review')
  modal.innerHTML='<h2 id="review-title">'+t('Save your recovery code','保存私密恢复码')+'</h2><p>'+
    t('This is the only way to recover your order on another device. Save it privately before leaving for Stripe.','在其他设备找回订单只能使用此码。前往 Stripe 付款前，请另行妥善保存。')+'</p><code>'+code+'</code>'+button('copy',t('Copy code','复制恢复码'))+
    '<label class="check"><input type="checkbox" id="safe"><span>'+t('I saved the code and want one English report covering '+chosen.size+' profiles for US$29. No subscription.','我已保存恢复码，确认支付 29 美元，购买含 '+chosen.size+' 份档案的单次中文报告，不订阅。')+'</span></label>'+
    button('checkout',t('Continue to Stripe · $29','前往 Stripe 支付 29 美元'),'primary')+button('review-close',t('Go back','返回'),'')
  $('#checkout').disabled=true
  $('#safe').onchange=()=>$('#checkout').disabled=!$('#safe').checked
  $('#review-close').onclick=()=>modal.close()
  $('#checkout').onclick=()=>{
    if(!$('#safe').checked||busy)return
    modal.close()
    if(key()&&key()!==token){token=key();run('status');return}
    if(!remember(code)){warning(t('Enable browser storage before checkout.','请允许浏览器存储后再付款。'));return}
    token=code
    run('create')
  }
  modal.showModal()
}
function go(){
  if(order?.state!=='open')return
  try{
    const dest=new URL(order.url)
    if(dest.origin==='https://checkout.stripe.com'&&!dest.username&&!dest.password&&!dest.href.includes(token))return location.assign(dest.href)
  }catch{}
  warning(t('Checkout unavailable. Refresh this order.','付款链接不可用，请刷新当前订单。'))
}
async function run(action,code=token){
  if(busy||!valid(code))return
  busy=true
  warning('')
  if(!order)pending=true
  draw()
  try{
    const res=await fetch('/api/founder-order',{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+code},signal:AbortSignal.timeout(30000),
      body:JSON.stringify(action==='create'?{action,ids:[...chosen],zh}:{action})})
    if(res.status===404){
      if(code===token){pending=false;order=null}
      warning(t('No order found. Check your recovery code before starting another purchase.','未找到订单。请先核对恢复码，避免重复购买。'))
      return
    }
    if(res.status===429){
      warning(t('Please wait a minute, then refresh your order status.','请求较多，请稍等一分钟再刷新订单状态。'))
      return
    }
    if(res.status===402&&action==='download'){
      order=null
      pending=true
      warning(t('Payment could not be confirmed. Refresh the order status.','付款未能确认，请刷新订单状态。'))
      return
    }
    if(!res.ok)throw Error()
    if(action==='download'&&res.headers.get('content-type')?.toLowerCase().startsWith('text/html')){
      const href=URL.createObjectURL(await res.blob())
      const a=document.createElement('a')
      a.href=href;a.download='pinebrief-report.html'
      document.body.append(a);a.click();a.remove()
      setTimeout(()=>URL.revokeObjectURL(href),60000)
      warning(t('Download started. Open the HTML file in your browser to print it.','已开始下载，可用浏览器打开 HTML 文件并打印。'))
      return
    }
    const value=await res.json()
    if(!['open','processing','expired','paid','reversed'].includes(value.state)||!Array.isArray(value.ids)||typeof value.zh!=='boolean')throw Error()
    order=value;token=code;pending=false
    if(!remember(code))warning(t('Keep your recovery code. Storage is unavailable.','无法存储，请另行保存恢复码。'))
    if(action==='create'&&value.state==='open')go()
  }catch{
    warning(t('Unable to verify your order. Keep the code and refresh the status before paying.','暂时无法核实订单。请保留恢复码，付款前先刷新状态。'))
  }finally{
    busy=false
    if(!token&&!order)pending=false
    draw()
    $('#restore').open=!order&&!pending&&!!notice
    if(innerWidth<771)$('aside').scrollIntoView({block:'start'})
  }
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('button')
  if(!b||b.disabled||busy)return
  const id=b.dataset.investor
  if(id&&!order&&!pending){
    if(chosen.has(id))chosen.delete(id)
    else if(chosen.size<10&&records.some(r=>r.id===id))chosen.add(id)
    const scroll=$('#list').scrollTop
    renderList();summary()
    $('#list').scrollTop=scroll
    if(b.classList.contains('row'))$('#list [data-investor="'+CSS.escape(id)+'"]')?.focus({preventScroll:true})
    return
  }
  switch(b.id){
    case 'lang':
      zh=!zh;url.searchParams.set('lang',zh?'zh':'en')
      history.replaceState(null,'',url)
      draw();break
    case 'buy':countStep('review');confirmOrder();break
    case 'copy':
      try{await navigator.clipboard.writeText(b.parentElement.querySelector('code').textContent);b.textContent=t('Copied','已复制')}
      catch{b.textContent=t('Select and copy the code above','请选中上方恢复码手动复制')}
      break
    case 'load':{
      const code=$('#recover').value.trim().toLowerCase()
      if(!valid(code)){warning(t('Enter a 64-character recovery code.','请输入 64 位恢复码。'));return}
      if(token&&token!==code&&order&&!confirm(t('Restoring a different purchase replaces the code on this browser. Have you saved the current code?','找回另一笔订单将替换本浏览器中的恢复码。已另行保存当前恢复码吗？')))return
      run('status',code);break
    }
    case 'refresh':run('status');break
    case 'download':run('download');break
    case 'resume':go();break
    case 'cancel':
      if(confirm(t('Expire this unpaid checkout?','确认关闭此未支付订单？')))run('cancel')
      break
    case 'new':
      if(order?.state!=='expired')break
      chosen=new Set(order.ids.filter(id=>records.some(r=>r.id===id)))
      if(key()===token)try{localStorage.removeItem(keyName)}catch{}
      token=null;order=null;warning('');draw();break
  }
})
$('#review').addEventListener('close',()=>$('#review').replaceChildren())
window.addEventListener('pageshow',e=>{if(e.persisted&&token)run('status')})
function countStep(action){
  fetch('/api/founder-event',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({action})}).catch(()=>{})
}
$('#intro').addEventListener('click',event=>{
  if(event.target.closest('a[href^="/reports/sample"]'))countStep('sample')
})
async function boot(){
  $('#intro').textContent=t('Loading investor research…','正在读取投资人档案…')
  try{
    const res=await fetch('/api/investors',{redirect:'error',signal:AbortSignal.timeout(12000)})
    const data=await res.json()
    if(!res.ok||!Array.isArray(data.records)||!data.records.length)throw Error()
    records=data.records
    const ids=new Set(records.map(r=>r.id))
    const favorites=saved('saved')||{}
    chosen=new Set([...url.searchParams.getAll('id'),...Object.keys(favorites)].filter(id=>ids.has(id)).slice(0,10))
  }catch{warning(t('Directory unavailable. You can still restore a purchase.','目录暂不可用，仍可找回已购报告。'))}
  if(token){await run('status');return}
  if(!returned&&records.length)countStep('offer')
  draw()
  if(returned){
    $('#restore').open=true
    warning(t('Paste the recovery code to verify this order. Do not pay again.','请粘贴恢复码核实该订单，勿重复付款。'))
    $('#restore').scrollIntoView({block:'center'})
  }
}
boot()
