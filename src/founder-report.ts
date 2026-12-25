import {investors} from './investors.ts'

type Target=(typeof investors)[number]
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const link=(url:string,label:string)=>'<a rel="noreferrer" href="'+escape(url)+'">'+escape(label)+' ↗</a>'

export function founderReport(ids:string[],zh:boolean,preview=false){
  if(!ids.length||ids.length>10||ids.length!==new Set(ids).size)throw Error('Invalid report')
  const targets=ids.map(id=>{
    const row=investors.find(p=>p.id===id)
    if(!row)throw Error('Unknown profile')
    return row
  })
  const t=(en:string,cn:string)=>zh?cn:en
  const route=(p:Target)=>({
    apply:t('Check intake and apply','确认开放后申请'),contact:t('Request criteria','询问受理条件'),
    intro:t('Check introduction route','核对引荐方式'),info:t('Research only','仅供研究')
  } as Record<string,string>)[p.access]
  function terms(p:Target){
    if(!p.check)return t('Ask for initial range','确认首笔出资范围')
    const {min,max,currency}=p.check
    const n=(x:number)=>x.toLocaleString('en-US')
    const range=min!=null&&max!=null?(min===max?n(min):n(min)+' – '+n(max)):min!=null?'≥ '+n(min):max!=null?'≤ '+n(max):'—'
    return ('indicative' in p.check&&p.check.indicative?'≈ ':'')+currency+' '+range
  }
  const prep=(p:Target)=>{
    if(p.type==='debt')return t('Show monthly cash collections, debt service and your cash balance if a large customer pays 60 days late.','列出月度回款、还本付息计划，并测算大客户晚付 60 天时的现金余额。')
    if(p.type==='accelerator')return t('Confirm the cohort dates, attendance rules and total ownership impact of all instruments.','核实批次日期、出勤要求和所有投资工具合计的股权影响。')
    if(p.type==='impact')return t('Define one beneficiary outcome, its baseline and a way to measure the change independently.','写清受益者、当前基线和一个可独立复核的改善指标。')
    if(p.type==='corporate')return t('Map a pilot to a business unit. Separate investment terms from exclusivity, distribution and data rights.','找出能承接试点的业务部门，把投资条件与排他、分销和数据权利分开核对。')
    if((p.sectors as string[]).includes('health'))return t('Prepare the clinical or validation milestone, relevant approvals and the budget to reach it.','列出下一项临床或验证里程碑、相关审批和达到目标所需的预算。')
    if((p.sectors as string[]).includes('deeptech')||(p.sectors as string[]).includes('hardware'))return t('Show a reproducible benchmark, current unit cost, ownership of core IP and what the next prototype will prove.','准备可复现的性能数据、当前单位成本、核心知识产权归属和下个原型要验证的问题。')
    if((p.sectors as string[]).includes('climate'))return t('Document emissions assumptions, a baseline, implementation cost and who pays for deployment.','记录排放假设、基准值、实施成本和部署费用的承担方。')
    if((p.sectors as string[]).includes('fintech'))return t('Describe the flow of funds, the regulated partners and losses or fraud as a share of processed volume.','列出资金流向、持牌合作方和损失或欺诈金额占交易量的比例。')
    if(p.stages.some(s=>s==='idea'||s==='pre-seed'))return t('Bring three dated customer observations, a product demo and the quickest test that could disprove your core assumption.','准备三条有日期的客户反馈、产品演示和能快速证伪核心假设的实验。')
    return t('Bring a customer cohort table with retention, gross margin and a costed milestone for this round.','带上按客户批次计算的留存表、毛利率和本轮可以完成的里程碑预算。')
  }
  const cards=targets.map((p,i)=>{
    const urls=[...new Set([p.source,...('evidence' in p?p.evidence??[]:[]),...(p.check?[p.check.url]:[])])]
    const focus=escape(zh?p.focusZh:p.focus),constraint=escape(zh?p.constraintZh:p.constraint)
    return '<section><small>'+String(i+1).padStart(2,'0')+' / '+targets.length+' · '+t('Research checked ','资料核对日 ')+p.checked+'</small><h2>'+escape(p.name)+'</h2><p>'+focus+'</p>'+
    '<h3>'+t('First decision','第一步判断')+'</h3><div>'+constraint+'</div><p>'+link(p.route,route(p))+' · '+terms(p)+' '+(p.check?escape(zh?p.check.noteZh:p.check.note):'')+'</p>'+
    '<h3>'+t('Evidence to bring','需要准备的证据')+'</h3><p>'+prep(p)+'</p>'+
    '<h3>'+t('Questions for your notes','投递前核对')+'</h3><p>□ '+(p.access==='apply'?t('Is this window open for our entity and stage?','当前批次是否接受我们的主体和阶段？'):p.access==='intro'?t('Which mutual contact can personally verify a claim in our deck?','哪位共同联系人能够亲自证实材料中的一项成果？'):t('Does the official site currently invite unsolicited proposals?','官网目前是否明确接受主动投递？'))+'</p>'+
    '<p>□ '+(p.check?t('Would this initial allocation leave room for a lead and follow-on funding?','若按这一首笔金额计算，是否为领投和后续融资留足了空间？'):t('What initial amount, instrument and ownership expectations should we model?','应按照什么首笔金额、投资工具和股权比例进行测算？'))+'</p>'+
    '<h3>'+t('Draft the opening in your own words','为这家机构准备开场')+'</h3><div>'+t('We help [customer] achieve [outcome]. In [period] we measured [evidence]. We see a fit with ','我们为［客户］解决［问题］，在［时间段］内实现了［可验证结果］。我们关注 ')+escape(p.name)+t(' because [specific point above]. We are raising [amount] for [milestone]. Is this within your current mandate?','，因为［上文具体契合点］。本轮计划融资［金额］以达成［里程碑］。这是否符合当前投资范围？')+'</div>'+
    (p.people.length?'<p>'+t('Team research','团队资料')+' · '+p.people.map(u=>link(u.url,u.name+' · '+u.role)).join(' / ')+'</p>':'')+
    '<p>'+t('Sources','原始来源')+' · '+urls.map((u,i)=>link(u,String(i+1)+' '+new URL(u).hostname)).join(' · ')+'</p><hr>'+t('Decision __________  Owner __________  Next check __________','结论 __________  负责人 __________  下次核对 __________')+'</section>'
  })
  const title=t('Fundraising preparation report','融资准备报告')
  return '<!doctype html><html lang="'+t('en','zh-CN')+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+title+' · Pinebrief</title><style>'+
    'body{background:#f5f7f3;color:#143f33;font:16px/1.55 system-ui;margin:0 auto;width:min(96%,840px)}section{background:white;border:1px solid #dae4da;padding:clamp(16px,5vw,52px);margin:24px 0;border-radius:18px;overflow-wrap:anywhere}h1,h2{font:clamp(28px,5vw,44px)/1.1 Georgia,serif;margin:18px 0}h3{font-size:17px;margin-bottom:4px}div{padding:14px;background:#edf4ed;border-left:3px solid #3a735e}a{color:#155d4b;text-underline-offset:3px}p{margin:8px 0 14px}small{letter-spacing:1px}hr{border:0;border-top:1px solid #c4d8cc;margin:26px 0}table{width:100%;font-size:14px;table-layout:fixed;text-align:left;border-collapse:collapse}td,th{padding:8px 3px;border-bottom:1px solid #dce8df}@media print{body{background:white;font-size:10pt;width:100%}section{break-before:page;padding:0;border:0;margin:0}section:first-child{break-before:auto}h2{font-size:26pt}h3{font-size:12pt}table{font-size:9pt}p,div,tr{break-inside:avoid}a{color:inherit}}'+
    '</style></head><body><section><small>PINEBRIEF / '+(preview?t('FREE SAMPLE','免费样本'):t('RESEARCH','研究报告'))+' · '+new Date().toISOString().slice(0,10)+'</small><h1>'+title+'</h1>'+
    '<p>'+t('Your selections in the order you chose. Amounts retain their original currency. ≈ marks an indicative figure.','按你的选择顺序列出。金额保留原币，≈ 表示参考值。')+'</p><table><thead><tr><th>'+t('Investor','投资人')+'</th><th>'+t('Next step','下一步')+'</th><th>'+t('Amount','金额')+'</th></tr></thead><tbody>'+
    targets.map(p=>'<tr><td>'+escape(p.name)+'</td><td>'+route(p)+'</td><td>'+terms(p)+'</td></tr>').join('')+'</tbody></table><h3>'+t('Your next seven days','七天行动计划')+'</h3><p>'+t('Days 1–2 · Check every condition against the official page. Drop any hard conflict. Put unknowns in a separate list.','第 1–2 天 · 逐项核对官方条件。排除明确冲突，将未知条件单列。')+'</p><p>'+t('Days 3–4 · Prepare one evidence page per target. Replace each bracketed phrase with a verifiable claim.','第 3–4 天 · 为每个目标准备一页证据。用可核实的事实替换方括号内容。')+'</p><p>'+t('Days 5–7 · Use only invited channels. Record the submission date and stated response window before planning any follow-up.','第 5–7 天 · 只使用明确开放的渠道。记录提交日期和对方公布的答复时间，再安排跟进。')+'</p>'+
    '<div>'+t('Research and planning only. Confirm current terms yourself. No introductions, outreach, applications or promised funding.','仅供研究和准备。请复核最新条款。服务不安排引荐、代为联系或提交申请，也不承诺融资结果。')+'</div>'+
    (preview?'<p><a href="/report/?lang='+t('en','zh')+'">'+t('Choose your profiles · $29 once','选择你的档案 · 一次性 29 美元')+' →</a></p>':'')+'</section>'+cards.join('')+'</body></html>'
}
