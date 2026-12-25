import {icon} from './icons.js'
import {ranked} from './match.mjs'
import {regions,marketName,countries} from './markets.mjs'

const $=s=>document.querySelector(s)
const sheet=$('#sheet'),url=new URL(location.href)
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
function read(key,def){try{return JSON.parse(localStorage.getItem('pinebrief.founder.'+key))??def}catch{return def}}
function store(key,v){try{localStorage.setItem('pinebrief.founder.'+key,JSON.stringify(v))}catch{toast(t('Storage is disabled. This change is temporary.','浏览器禁止存储，本次更改仅临时生效。'))}}
const defaults={q:'',market:'',stage:'',sector:'',type:'',access:'',amount:'',currency:'USD',strict:false}
let zh=(url.searchParams.get('lang')||read('lang',navigator.language)).startsWith('zh')
let filters={...defaults}, saved=read('saved',{}), profile=read('profile',{}), shortlisted=false,page=1
let data=[],stats,rows=[],timer,registry
const t=(en,cn)=>zh?cn:en
const types={angel:['Angel investor','个人天使'],vc:['Venture capital','风险投资'],network:['Angel network','天使网络'],accelerator:['Accelerator','加速器'],family:['Family office','家族办公室'],corporate:['Corporate VC','企业创投'],impact:['Impact investor','影响力投资'],public:['Public fund','公共基金'],debt:['Debt financing','债务融资'],crowdfunding:['Crowdfunding','众筹']}
const sectors={general:['Sector agnostic','跨行业'],ai:['AI','人工智能'],software:['Software','软件'],fintech:['Fintech','金融科技'],health:['Health','医疗健康'],climate:['Climate','气候科技'],deeptech:['Deep tech','深科技'],consumer:['Consumer','消费'],commerce:['Commerce','电商'],education:['Education','教育'],food:['Food & agriculture','食品与农业'],hardware:['Hardware','硬件'],logistics:['Logistics','物流'],web3:['Web3','Web3'],media:['Media','媒体']}
const stages={idea:['Idea','想法期'],'pre-seed':['Pre-seed','种子前轮'],seed:['Seed','种子轮'],'series-a':['Series A','A 轮'],'series-b':['Series B','B 轮'],growth:['Growth','成长期']}
const access={apply:['Application route','可查申请入口'],contact:['Contact page','公开联系渠道'],intro:['Introduction needed','需引荐'],info:['Information only','仅供研究']}
const statuses={saved:['Saved','已收藏'],review:['Researching','研究中'],ready:['Ready to pitch','待提交'],submitted:['Submitted','已提交'],meeting:['In talks','沟通中'],pass:['Pass','暂不跟进']}
const reason={exact:['Market','市场'],region:['Region','覆盖地区'],global:['Global remit','全球投资'],amount:['Check size','单笔金额'],sector:['Sector','行业'],general:['Sector agnostic','不限行业'],stage:['Stage','轮次'],market:['Market','地域'],subset:['Specific countries','具体市场范围']}
const label=(obj,key)=>obj[key]?.[Number(zh)]||key
const count=n=>Number(n).toLocaleString(zh?'zh-CN':'en-US')
const market=k=>marketName(k,zh)
const list=(v,n=100)=>v.length?v.slice(0,n).map(esc).join(zh?'、':', ')+(v.length>n?' +'+(v.length-n):''):t('Check mandate','需确认')
const reach=p=>[...p.markets,...p.countries].map(market)
const sectorNames=p=>p.sectors.map(s=>label(sectors,s))
const stageNames=p=>p.stages.map(s=>label(stages,s))
const savedItems=()=>data.filter(i=>Object.hasOwn(saved,i.id))
const code=v=>v>=1e6?(v/1e6)+'M':v>=1e3?(v/1e3)+'K':v
function size(p,full=false){
 if(!p.check)return t('Verify terms','待核实')
 const {min,max,currency}=p.check
 const format=v=>full?count(v):code(v)
 const s=({USD:'$',GBP:'£',EUR:'€',CNY:'CN¥',JPY:'JP¥',AUD:'A$',INR:'₹'})[currency]||currency+' '
 const value=v=>(full?currency+' ':s)+format(v)
 return (p.check.indicative?'≈ ':'')+(min===max?value(min):!max?value(min)+'+':!min?t('Up to ','最高 ')+value(max):value(min)+'–'+value(max))
}
function metric(action){
 // Only fixed event names, never a profile, investor, search term, or saved status.
 fetch('/api/founder-event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action}),keepalive:true,credentials:'omit',referrerPolicy:'no-referrer'}).catch(()=>{})
}
function toast(msg){clearTimeout(timer);$('#toast').textContent=msg;$('#toast').hidden=false;timer=setTimeout(()=>$('#toast').hidden=true,2700)}
const btn=(a,v,c='btn')=>'<button type="button" class="'+c+'" data-do="'+a+'">'+v+'</button>'
const option=(value,name,current)=>'<option value="'+esc(value)+'"'+(current===value?' selected':'')+'>'+esc(name)+'</option>'
const choices=(obj,v)=>Object.keys(obj).map(key=>option(key,label(obj,key),v)).join('')
function markets(v){
 const group=(name,keys)=>'<optgroup label="'+name+'">'+keys.map(k=>option(k,market(k),v)).join('')+'</optgroup>'
 return option('global',t('Worldwide mandates only','仅全球投资机构'),v)+group(t('Regions','区域'),Object.keys(regions))+group(t('Markets','国家和地区'),[...countries].sort((a,b)=>market(a).localeCompare(market(b),zh?'zh-CN':'en')))
}
function choose(key,title,obj,v=filters[key],inline=false){
 const element='<select name="'+key+'" aria-label="'+title+'">'+option('',title,v)+(obj?choices(obj,v):markets(v))+'</select>'
 return inline?'<label class="field '+(v?'active':'')+'">'+(key==='market'?icon('globe'):'')+element+icon('down')+'</label>':element
}
const isFiltered=()=>Object.keys(defaults).some(k=>k!=='currency'&&filters[k])
function tabs(){
 $('#tabs').innerHTML='<button data-do="browse" '+(!shortlisted?'aria-current="page"':'')+'>'+icon('compass')+t('Discover','发现投资人')+'</button><button data-do="saved" '+(shortlisted?'aria-current="page"':'')+'>'+icon('bookmark')+t('Shortlist','我的名单')+'<span class="counter">'+savedItems().length+'</span></button>'
}
function screen(){
 document.documentElement.lang=zh?'zh-CN':'en'
 document.title=t('Pinebrief · Global investor finder for founders','Pinebrief · 全球投资人搜索')
 tabs()
 $('#tools').innerHTML='<a href="/radar/">'+t('US grants','美国资助')+icon('out')+'</a>'+btn('lang',icon('globe')+t('中文','English'),'lang')
 $('#hero').hidden=shortlisted
 $('#hero').innerHTML='<div class="eyebrow">'+t('Global investor directory','全球投资人数据库')+'</div><h1>'+t('Find your next investor','找到适合你的投资人')+'</h1><p>'+t('Explore funds and angels by market, stage and check size. Build a shortlist backed by official sources.','根据市场、融资阶段和单笔金额筛选机构与天使投资人。查看官网依据，建立你的融资名单。')+'</p><div class="actions">'+btn('match',t('Match my startup','匹配我的项目')+' <span aria-hidden="true">→</span>','primary')+btn('how',t('How matching works','匹配原理'),'text-icon')+'</div>'
 const n=registry?.total?.toLocaleString('en-US')||'10,000+'
 $('#paths').innerHTML='<a id="wide" href="/network/?lang='+t('en','zh')+'"><b>'+t('Search '+n+' public records','查找 '+n+' 条机构记录')+' →</b><span>'+t('Office, investor type and source evidence','按所在地、机构类型和登记来源筛选')+'</span></a>'+
 '<a href="/report/?lang='+t('en','zh')+'"><b>'+t('Fundraising report · $29','融资准备报告 · 29 美元')+' →</b><span>'+t('Compare up to 10 in-depth profiles. Preview free.','对比至多 10 个深度档案，免费预览。')+'</span></a>'
 $('#heading').textContent=shortlisted?t('My shortlist','我的融资名单'):t('In-depth profiles','投资人深度档案')
 $('#utilities').innerHTML=shortlisted?btn('export',t('Export CSV ↓','导出 CSV ↓'),'text-icon'):'<span>'+t(stats.profiles+' profiles · '+stats.types+' investor types',stats.profiles+' 条资料 · '+stats.types+' 类资金来源')+'</span>'
 $('#foot').innerHTML='<p class="guidelist">'+t('Founder guides','创业融资指南')+' · '+[['us-seed-angels-or-venture-debt','US','美国'],['mexico-latam-first-institutional-round','Mexico','墨西哥'],['uk-pre-seed-angel-round','UK','英国'],['nigeria-startup-angels-and-seed-funds','Nigeria','尼日利亚'],['singapore-southeast-asia-seed-investors','Singapore','新加坡'],['india-first-cheque-for-deep-tech','India','印度'],['hong-kong-seed-funding-greater-bay-area','Hong Kong','香港'],['uae-seed-funding-mena','UAE','阿联酋'],['australia-startup-accelerator-or-angel-round','Australia','澳大利亚']].map(([slug,en,cn])=>'<a href="/guides/'+slug+'">'+t(en,cn)+'</a>').join(' · ')+'</p><div class="split"><span>Pinebrief &nbsp; · &nbsp; '+t('Independent founder research','独立创业融资研究')+'</span>'+btn('how',t('Method & privacy','研究方法与隐私'),'text-icon')+'<a href="/radar/">'+t('US federal grant radar ↗','美国联邦资助监测 ↗')+'</a></div>'+t('Check eligibility and terms directly with each investor. Profiles are a research starting point. Pinebrief does not arrange investments or guarantee introductions.','请与投资方确认最新资格和条款。资料仅用于研究，Pinebrief 不撮合交易或承诺引荐。')
 bar(); results()
}
function bar(){
 $('#filters').hidden=shortlisted
 const extra=['amount','type','access','strict'].filter(k=>filters[k]).length
 $('#filters').innerHTML='<div class="fbar"><label class="field">'+icon('search')+'<input id="find" type="search" autocomplete="off" maxlength="96" aria-label="'+t('Search investors','搜索投资人')+'" placeholder="'+t('Search firms, people or sectors','搜索机构、人物或行业')+'" value="'+esc(filters.q)+'"></label>'+choose('market',t('All markets','所有市场'),null,filters.market,true)+choose('stage',t('All stages','所有轮次'),stages,filters.stage,true)+choose('sector',t('All sectors','所有行业'),sectors,filters.sector,true)+btn('more',icon('tune')+t('Filters','更多筛选')+(extra?' ('+extra+')':''))+'</div><div class="labels">'+['type','access','amount','strict'].filter(k=>filters[k]).map(k=>btn('remove:'+k,esc(({type:label(types,filters.type),access:label(access,filters.access),amount:filters.currency+' '+count(filters.amount),strict:t('Confirmed fields only','仅显示条件明确的结果')})[k])+icon('close'),'pill')).join('')+'</div>'
}
function mark(p){
 const has=Object.hasOwn(saved,p.id)
 return '<button class="mark" data-do="save:'+p.id+'" aria-pressed="'+has+'" aria-label="'+esc((has?t('Remove ','移除 '):t('Save ','收藏 '))+p.name)+'" title="'+(has?t('Remove from shortlist','移出名单'):t('Save to shortlist','加入名单'))+'">'+icon('bookmark')+'</button>'
}
function status(p){
 return '<select class="track" data-status="'+p.id+'" aria-label="'+esc(t('Status for ','跟进状态 ')+p.name)+'">'+choices(statuses,saved[p.id])+'</select>'
}
function fit(r,full=false){
 const {reasons,unknown,record:p}=r
 if(!reasons.length&&!unknown.length)return ''
 const line=(keys,name,c='')=>keys.length?'<b class="'+c+'">'+name+' · '+keys.map(k=>label(reason,k)).join(' / ')+'</b>':''
 return '<div class="'+(full?'aside':'fit')+'">'+line(reasons,t('Aligned','符合'))+' '+line(unknown,t('Verify','待确认'),'warn')+(!full?'<span class="caution">'+esc(zh?p.constraintZh:p.constraint)+'</span>':'')+'</div>'
}
function row(r){
 const p=r.record,id=p.id,initial=p.name.replace(/[^a-zA-Z0-9 ]/g,'').split(/ +/).filter(Boolean).slice(0,2).map(v=>v[0]).join('')
 return '<article class="row" data-id="'+id+'"><div class="identity"><span class="mono m'+(data.indexOf(p)%6)+'" aria-hidden="true">'+esc(initial.length<2?p.name.slice(0,2).toUpperCase():initial)+'</span><div><button data-do="view:'+id+'">'+esc(p.name)+'</button><div class="sub">'+esc(label(types,p.type))+'</div></div></div><div class="focus">'+list(reach(p),2)+'<div class="sub">'+list(sectorNames(p),2)+'</div></div><div class="stage">'+(shortlisted?status(p):stageNames(p).map(v=>'<span>'+esc(v)+'</span>').join('')||'<div class="missing">'+t('Verify stage','待核实轮次')+'</div>')+'</div><div class="amt '+(p.check?'':'missing')+'">'+esc(size(p))+'</div>'+mark(p)+fit(r)+'</article>'
}
function results(){
 const selected=shortlisted?savedItems():data
 rows=ranked(selected,shortlisted?{}:filters)
 const pages=Math.ceil(rows.length/10)
 page=Math.max(1,Math.min(pages,page))
 const extra=rows.filter(r=>r.unknown.length).length
 const wide=$('#wide')
 if(wide)wide.href='/network/?lang='+t('en','zh')+(!shortlisted&&filters.q?'#q='+encodeURIComponent(filters.q):'')
 $('#summary').innerHTML='<span><b>'+rows.length+'</b> '+(shortlisted?t('saved on this browser','条保存在本浏览器'):t('results','条结果'))+(extra?t(' · '+extra+' need a closer check',' · '+extra+' 条需额外确认'):'')+'</span>'+(!shortlisted&&isFiltered()?btn('clear',t('Clear filters','清空筛选'),''):shortlisted?'':'<span>'+t('Sources reviewed ','来源核对至 ')+esc(stats.oldest)+'</span>')
 $('#results').innerHTML=rows.length?'<div class="row th"><div>'+t('Investor','投资人 / 机构')+'</div><div>'+t('Markets & focus','市场与方向')+'</div><div>'+(shortlisted?t('My progress','跟进状态'):t('Stage','投资轮次'))+'</div><div>'+t('Check size','单笔金额')+'</div><div></div></div>'+rows.slice(10*(page-1),10*page).map(row).join(''):'<div class="empty"><h2>'+(shortlisted?t('Your shortlist is empty','还没有收藏'):t('No matching profiles','暂无匹配结果'))+'</h2><p>'+(shortlisted?t('Save an investor to compare mandates and track your progress here.','收藏后即可比较投资条件，跟踪进展。'):t('Try a wider market or allow fields that need confirmation.','可以扩大地域范围或允许展示待确认的结果。'))+'</p>'+btn(shortlisted?'browse':'clear',t('Browse all investors','浏览全部投资人'),'primary')+'</div>'
 if(!shortlisted&&filters.q)$('#summary').insertAdjacentHTML('beforeend','<a class="more-results" href="'+esc(wide.href)+'">'+t('Search all records','在全部机构记录中搜索')+' →</a>')
 const pageset=[...new Set([1,page-1,page,page+1,pages])].filter(n=>n>0&&n<=pages).sort((a,b)=>a-b)
 $('#pagination').innerHTML=pages<2?'':'<div class="page">'+(page>1?btn('page:'+(page-1),'←',''):'')+pageset.map((n,i)=>(i&&pageset[i-1]+1<n?' … ':'')+'<button data-do="page:'+n+'" '+(page===n?'aria-current="page"':'')+'>'+n+'</button>').join('')+(page<pages?btn('page:'+(page+1),'→',''):'')+'</div>'
}
function modal(title,body){
 sheet.innerHTML='<div class="header-row"><h2 id="title">'+esc(title)+'</h2><button class="close" data-do="close" aria-label="'+t('Close','关闭')+'">'+icon('close')+'</button></div><div class="panel">'+body+'<div role="status" class="receipt"></div></div>'
 if(!sheet.open)sheet.showModal()
 sheet.scrollTop=0
}
function form(match){
 const f=match?{...defaults,...profile}:filters
 const field=(title,html,long=false)=>'<label class="'+(long?'long':'')+'">'+title+html+'</label>'
 const input=(key,example,n=80)=>'<input name="'+key+'" maxlength="'+n+'" placeholder="'+esc(example)+'" value="'+esc(f[key])+'">'
 const money='<select name="currency">'+[...new Set(['USD','EUR','GBP','JPY','CNY','INR','AUD','MAD',...data.filter(p=>p.check).map(p=>p.check.currency)])].map(k=>option(k,k,f.currency)).join('')+'</select>'
 modal(match?t('Match my startup','匹配我的项目'):t('More filters','更多筛选'),'<p class="intro">'+(match?t('Describe your round to compare public mandates. Your answers stay in this browser.','填写本轮融资需求，对照投资人公开标准。答案只保存在本浏览器。'):t('Narrow the list by capital type, entry route or a single investor’s check.','按资金类型、接洽方式或单一投资人的出资额筛选。'))+'</p><form class="form" id="criteria" data-match="'+match+'">'+
 (match?field(t('Main operating market','主要经营市场'),choose('market',t('Select a market','选择市场'),null,f.market).replace('<select ','<select required '),true)+field(t('Current stage','当前阶段'),choose('stage',t('Select a stage','选择阶段'),stages,f.stage).replace('<select ','<select required '))+field(t('Sector','行业'),choose('sector',t('Any sector','不限行业'),sectors,f.sector)):
 field(t('Investor type','投资人类型'),choose('type',t('All types','全部类型'),types,f.type))+field(t('How to reach them','接洽方式'),choose('access',t('All routes','全部渠道'),access,f.access)))+
 field(t('Currency','币种'),money)+field(t('One investor’s check','期望单笔投资金额'),'<input name="amount" inputmode="numeric" type="number" min="1" step="1" max="999999999999" value="'+esc(f.amount)+'" placeholder="500000">')+
 '<div class="small long">'+t('Optional. Use a single check, not the round total. Different currencies are flagged for review.','选填。请填单个投资人出资额，整轮目标金额另计。币种不同会标记为待确认。')+'</div>'+
 (match?field(t('What are you building? (optional)','用一句话描述你的产品（选填）'),input('product',t('e.g. Software for independent clinics','例如，为独立诊所提供管理软件'),180),true)+field(t('Evidence of traction (optional)','进展数据（选填）'),input('traction',t('e.g. 12 paying clinics, 3 months of revenue','例如，已签约 12 家诊所，连续 3 个月有营收'),150),true)+'<div class="small long">'+t('Product and traction are used only for your editable pitch outline.','产品和进展仅用于本地准备接洽提纲。')+'</div>':'')+
 '<label class="toggle long"><input type="checkbox" name="strict" '+(f.strict?'checked':'')+'>'+t('Hide profiles with unconfirmed filter fields','隐藏筛选条件中有待确认项的资料')+'</label><div class="actions long"><button class="primary" type="submit">'+(match?t('Find matches →','查找匹配 →'):t('Apply filters','应用筛选'))+'</button>'+(match?btn('example',t('Try an example','加载示例'),'text-icon'):'')+btn(match?'forget':'resetmore',match?t('Forget profile','清除本地资料'):t('Reset','重置'),'text-icon')+'</div></form>')
}
const external=(href,text,more='')=>'<a href="'+esc(href)+'" target="_blank" rel="noreferrer noopener" '+more+'>'+esc(text)+' ↗</a>'
function detail(p){
 const r=rows.find(v=>v.record.id===p.id)
 const heading=t('Official sources','官网依据')
 const sources=[...new Set([p.source,...(p.evidence||[]),...(p.check?[p.check.url]:[])])]
 const pair=(name,value)=>'<div><dt>'+name+'</dt><dd>'+value+'</dd></div>'
 const isSaved=Object.hasOwn(saved,p.id)
 const pill=label(types,p.type)
 const purpose=({apply:t('Visit application page','查看申请入口'),info:t('View official information','查看官方资料'),contact:t('View contact page','查看联系渠道'),intro:t('Check introduction policy','核实引荐要求')})[p.access]
 const denied=['wefunder-community','verdane'].includes(p.id)
 const stale=Date.now()-Date.parse(p.checked)>90*86400000
 modal(p.name,'<div class="split"><span class="eyebrow">'+esc(pill)+'</span>'+mark(p)+'</div><p>'+esc(zh?p.focusZh:p.focus)+'</p>'+
 (r?fit(r,true):'')+
 '<dl class="facts">'+pair(t('Markets','投资市场'),list(reach(p)))+pair(t('Stages','投资阶段'),list(stageNames(p)))+pair(t('Focus','关注方向'),list(sectorNames(p)))+pair(t('Check size','单笔出资额'),esc(size(p,true)))+'</dl>'+
 (p.check?'<p class="small">'+esc(zh?p.check.noteZh:p.check.note)+'</p>':'')+
 '<div class="aside"><b>'+t('Before you pitch','接洽前先确认')+'</b><p>'+esc(zh?p.constraintZh:p.constraint)+'</p></div>'+
 (isSaved?'<div class="split">'+t('My progress','跟进状态')+status(p)+'</div>':'')+
 '<div class="actions">'+external(p.route,purpose,'class="primary" data-route="1"')+btn('draft:'+p.id,t('Prepare pitch','准备接洽提纲'))+'</div>'+
 '<p class="small">'+t('Check the current intake window before applying. No message or application is sent by Pinebrief.','申请前请确认开放时间。Pinebrief 不会自动联系投资人或提交申请。')+'</p>'+
 (p.people.length?'<h3>'+t('People to research','相关人士')+'</h3><ul>'+p.people.map(u=>'<li>'+external(u.url,u.name)+' · '+esc(u.role)+'</li>').join('')+'</ul>':'')+
 '<h3>'+heading+'</h3><ol class="source">'+sources.map(u=>'<li>'+external(u,new URL(u).hostname.replace(/^www\./,'')+new URL(u).pathname)+'</li>').join('')+'</ol>'+
 '<p class="small">'+t('Research date ','资料核对日 ')+p.checked+(denied?t(' · Site blocks automated link checks. Open the official page to verify.',' · 官网拒绝自动链接检查，请手动确认当前状态。'):'')+(stale?t(' · Older than 90 days. Review the mandate again.',' · 距上次核对已超过 90 天，请重新确认最新条件。'):'')+'</p>'+
 '<p><a class="more-results" href="/report/?lang='+t('en','zh')+'&amp;id='+p.id+'">'+t('Add to a $29 preparation report →','加入 29 美元融资准备报告 →')+'</a></p>'+
 btn('copy:'+p.id,t('Copy public profile link','复制公开资料链接'),'text-icon'))
}
function draft(p){
 const f=profile, marketText=f.market?market(f.market):t('[market]','[市场]'), stage=label(stages,f.stage)||t('[stage]','[轮次]')
 const product=f.product||t('[product and target customer]','[产品和目标客户]'),traction=f.traction||t('[specific evidence of demand]','[需求证据]')
 const ask=f.amount?f.currency+' '+count(f.amount):t('[amount and currency]','[金额和币种]')
 const lines=zh?['致 '+p.name+'，','','我们在'+marketText+'的项目处于'+stage+'。'+product,'进展：'+traction,'我们希望单个投资方出资 '+ask+'。','贵方对'+(p.sectors.length?sectorNames(p).join('、'):'[具体方向]')+'的关注与我们相关，因为[具体业务依据]。','','请问这符合贵方当前的投资标准吗？如合适，我可以提供项目介绍。','[创始人姓名]']:
 ['Hello '+p.name+(p.type==='angel'?'':' team')+',','','We are building '+product+' in '+marketText+'.','Our progress so far — '+traction+'.','We are at the '+stage+' stage and looking for a check of '+ask+'.','Your work in '+(p.sectors.length&&!p.sectors.includes('general')?sectorNames(p).join(', '):'[specific investment area]')+' is relevant because [specific connection to your thesis].','','Would this fit your current mandate? I can share a short deck if helpful.','[Founder name]']
 modal(t('Prepare your pitch','准备接洽提纲'),'<p class="intro"><b>'+esc(p.name)+'</b> · '+esc(label(access,p.access))+'</p><div class="aside"><b>'+t('Check first','先核对')+'</b><p>'+esc(zh?p.constraintZh:p.constraint)+'</p></div><p class="small">'+t('Replace the brackets with verified facts. Use the official submission route. Nothing is sent.','请将方括号内容替换为真实信息，再按官网规则准备申请。此处不会发送任何内容。')+'</p><textarea id="draft" aria-label="Pitch">'+esc(lines.join('\n'))+'</textarea><div class="actions">'+btn('copydraft',t('Copy draft','复制草稿'),'primary')+btn('view:'+p.id,t('Back to profile','返回资料'))+'</div>')
}
function how(){
 modal(t('How matching works','匹配原理'),'<p class="intro">'+t('We reviewed '+stats.profiles+' investors and programs and '+stats.people+' named people using official websites. '+stats.applications+' profiles link to an application route. An open page does not establish that a round is open.','依据官网整理了 '+stats.profiles+' 条机构、个人或项目资料，涉及 '+stats.people+' 位具名人士。其中 '+stats.applications+' 条有申请入口，不代表当前正在受理。')+'</p><h3>'+t('Why a profile appears','为什么会看到这些结果')+'</h3><p>'+t('We compare your operating market, round, sector and desired check with stated mandates. Confirmed conflicts are excluded. Specific market and sector evidence ranks above broad coverage. Unknowns, regional subsets and currency differences rank lower. Strict mode hides those cases.','将经营市场、轮次、行业和单笔目标与投资偏好对照。已知冲突的资料不显示。明确提及的市场和行业优先，其次是宽泛覆盖。资料不全、仅部分覆盖或币种不同时靠后，严格模式可隐藏。')+'</p><p>'+t('These are research filters. Incorporation, residency, ownership, traction, investment terms and timing can still rule you out. Check the official criteria before sharing documents.','这是初筛工具。公司注册地、驻地、股权、业务进展、条款和时间仍可能构成限制。提交资料前请确认官方要求。')+'</p><h3>'+t('Numbers and privacy','金额与隐私')+'</h3><p>'+t(stats.amounts+' profiles disclose a usable check or limit. $ means USD and ≈ marks a typical range. Other currencies are shown separately, without exchange-rate estimates. All matching and drafts run in your browser. We count actions without your search terms. Ordering a report sends only selected profile IDs and language with an order key. Stripe handles payment. Clearing browser storage erases your shortlist and profile.','有 '+stats.amounts+' 条资料披露可用的单笔金额或上下限。$ 表示美元，≈ 表示典型区间，其他币种单独显示，不自动换汇。匹配和提纲生成都在浏览器内进行。日常统计只记录操作类型。购买报告会提交所选档案编号、语言和订单密钥，支付信息由 Stripe 处理。清除浏览器存储也会清除名单和项目资料。')+'</p>'+btn('match',t('Match my startup →','匹配我的项目 →'),'primary'))
}
async function copy(text){
 try{await navigator.clipboard.writeText(text);$('.receipt').textContent=t('Copied.','已复制。')}
 catch{$('.receipt').innerHTML='<textarea readonly aria-label="Copy">'+esc(text)+'</textarea>';$('.receipt textarea').select()}
}
function download(){
 const a=savedItems()
 if(!a.length)return toast(t('Save a profile first.','请先收藏一条资料。'))
 const rows=[['Investor','Status','Type','Markets','Stage','Sector','Check','Mandate','Review','Access','Route','Source','Checked'],...a.map(p=>[p.name,label(statuses,saved[p.id]),label(types,p.type),reach(p).join(', '),stageNames(p).join(', '),sectorNames(p).join(', '),size(p,true),zh?p.focusZh:p.focus,zh?p.constraintZh:p.constraint,label(access,p.access),p.route,p.source,p.checked])]
 const csv=rows.map(row=>row.map(v=>'"'+String(v).replace(/^(?=\s*[=+@-])/,"'").replaceAll('"','""')+'"').join(',')).join('\r\n')
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));link.download='Pinebrief-shortlist.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);metric('export')
}
function apply(){page=1;screen();metric('search')}
function move(){document.querySelector('.heading').scrollIntoView({block:'start'})}
document.addEventListener('submit',e=>{
 if(e.target.id!=='criteria')return
 e.preventDefault()
 const v=Object.fromEntries(new FormData(e.target));v.strict=!!v.strict
 if(e.target.dataset.match==='true'){
  profile=v;store('profile',profile)
  const {market,stage,sector,amount,currency,strict}=v
  filters={...defaults,market,stage,sector,amount,currency,strict};shortlisted=false;metric('plan')
 }else filters={...filters,...v}
 sheet.close();apply();move()
})
document.addEventListener('change',e=>{
 const el=e.target
 if(el.matches('#filters select')){filters[el.name]=el.value;apply()}
 if(el.dataset.status){saved[el.dataset.status]=el.value;store('saved',saved);results()}
 if(el.id==='find'&&el.value.trim())metric('search')
})
document.addEventListener('input',e=>{
 if(e.target.id==='find'){filters.q=e.target.value;page=1;results()}
})
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-do]'), card=e.target.closest('[data-id]')
 if(e.target.closest('[data-route]'))metric('route')
 if(!el&&(!card||e.target.closest('select')))return
 const [action,id]=(el?.dataset.do||'view:'+card.dataset.id).split(':')
 const p=data.find(p=>p.id===id)
 if(action==='view'&&p){detail(p);metric('view')}
 if(action==='close')sheet.close()
 if(action==='how')how()
 if(action==='lang'){zh=!zh;store('lang',zh?'zh':'en');url.searchParams.set('lang',zh?'zh':'en');history.replaceState(null,'',url);screen()}
 if(action==='browse'||action==='saved'){shortlisted=action==='saved';page=1;screen();window.scrollTo(0,0)}
 if(action==='page'){page=Number(id);results();move()}
 if(action==='clear'){filters={...defaults};apply()}
 if(action==='remove'){filters[id]=defaults[id];apply()}
 if(action==='more'||action==='match')form(action==='match')
 if(action==='export')download()
 if(action==='draft'&&p)draft(p)
 if(action==='copydraft')copy($('#draft').value)
 if(action==='copy'&&p)copy(location.origin+'/investors/'+p.id+(zh?'?lang=zh':''))
 if(action==='resetmore'){for(const k of ['amount','currency','type','access','strict'])filters[k]=defaults[k];sheet.close();apply()}
 if(action==='forget'){profile={};store('profile',{});sheet.close();filters={...defaults};screen();toast(t('Profile cleared.','项目资料已清除。'))}
 if(action==='example'){
  const f=$('#criteria')
  for(const [k,v] of Object.entries({market:'KE',stage:'series-a',sector:'climate',amount:'500000',currency:'USD',product:'',traction:''}))f.elements[k].value=v
  f.elements.strict.checked=true
 }
 if(action==='save'&&p){
  const remove=Object.hasOwn(saved,id)
  if(remove)delete saved[id];else{saved[id]='saved';metric('save')}
  store('saved',saved);tabs();results()
  if(sheet.open)detail(p)
  else toast(remove?t('Removed from shortlist','已从名单移除'):t('Saved to shortlist','已加入融资名单'))
 }
})
sheet.addEventListener('click',e=>{if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)sheet.close()}})
sheet.addEventListener('close',()=>{if(url.searchParams.has('investor')){url.searchParams.delete('investor');history.replaceState(null,'',url)}})
async function boot(){
 const res=await fetch('/api/investors',{redirect:'error'})
 if(!res.ok)throw Error('Directory unavailable')
 const info=await res.json()
 data=info.records;stats=info.stats;registry=info.registry
 if(!data.length||data.length!==stats.profiles)throw Error('Directory incomplete')
 screen();$('#startup').hidden=true;$('#workspace').hidden=false
 const start=data.find(p=>p.id===url.searchParams.get('investor'))
 if(start)detail(start)
}
boot().catch(()=>{$('#startup').innerHTML=t('Directory unavailable.','目录暂时无法访问。')+' <a href="/">↻ '+t('Try again','重试')+'</a>'})
