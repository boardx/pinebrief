import review from '../research/investors/review.json' with {type:'json'}
import registryStats from '../public/registry-meta.json' with {type:'json'}
import global from '../research/investors/global.json' with {type:'json'}
import individuals from '../research/investors/individuals.json' with {type:'json'}
import americas from '../research/investors/americas.json' with {type:'json'}
import asia from '../research/investors/asia.json' with {type:'json'}
import east from '../research/investors/east.json' with {type:'json'}
import europe from '../research/investors/europe.json' with {type:'json'}
import mea from '../research/investors/mea.json' with {type:'json'}

const groups=[global,americas,asia,europe,individuals,mea,east,review]
const records=groups.flat()
const first=['seedcamp','y-combinator','pvs-investments','cocoon-capital','enza-capital','coral-capital','magma-partners','hustle-fund','ankur-mukherjee','c-square-capital']
const sorted=first.concat(Array.from({length:Math.max(...groups.map(g=>g.length))},(_,i)=>
  groups.map(g=>g[i]?.id).filter(Boolean)).flat())
export const investors=[...new Set(sorted)].map(id=>records.find(r=>r.id===id)!)
export const investorIds=investors.map(r=>r.id)
const stats={profiles:investors.length,people:new Set(investors.flatMap(r=>r.people.map(p=>p.name))).size,
  types:new Set(investors.map(r=>r.type)).size,applications:investors.filter(r=>r.access==='apply').length,
  amounts:investors.filter(r=>r.check).length,oldest:investors.map(r=>r.checked).sort()[0]}

export function investorDirectory(){
  return Response.json({stats,registry:registryStats,records:investors},{headers:{'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'}})
}

export function grantEntry(url:URL){
  return ['checkout','offer','track','grant','monitor','topic'].some(k=>url.searchParams.has(k))
}
export const founderEvents=new Set(['search','view','save','route','export','plan','offer','network','sample','review'])
const esc=(text:string)=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function profilePage(id:string,zh:boolean){
  const p=investors.find(r=>r.id===id)
  if(!p)return new Response('Investor profile unavailable',{status:404})
  const t=(a:string,b:string)=>zh?b:a
  const profile=esc(p.name), focus=esc(t(p.focus,p.focusZh)), detail=esc(t(p.constraint,p.constraintZh))
  const links=Array.from(new Set([p.source,...('evidence' in p?p.evidence??[]:[]),...(p.check?[p.check.url]:[])]))
  const base='https://pinebrief.boardx.us/investors/'+id
  const names=p.people.map(v=>`<li><a href="${esc(v.url)}" rel="noreferrer">${esc(v.name)} ↗</a> · ${esc(v.role)}</li>`).join('')
  const page=`<!doctype html><html lang="${t('en','zh-CN')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${profile} · Pinebrief</title><meta name="description" content="${focus}"><link rel="canonical" href="${base}${t('','?lang=zh')}">
<link rel="alternate" hreflang="en" href="${base}"><link rel="alternate" hreflang="zh" href="${base}?lang=zh">
<link rel="stylesheet" href="/founders.css"><link rel="icon" href="/pine.svg"></head><body>
<main class="permalink"><header><a class="brand" href="/"><img src="/pine.svg" width="27" height="32" alt="">Pinebrief</a><a href="${base}${t('?lang=zh','')}">${t('中文','English')}</a></header>
<p class="eyebrow">${t('Founder research','创业融资研究')} · ${p.checked}</p>
<h1>${profile}</h1><p>${focus}</p>
<h2>${t('Before you pitch','接洽前核对')}</h2><p>${detail}</p>
${names?`<h2>${t('People','相关人士')}</h2><ul>${names}</ul>`:''}
<h2>${t('Official sources','官网依据')}</h2><ol>${links.map(u=>`<li><a href="${esc(u)}" rel="noreferrer">${esc(new URL(u).hostname+new URL(u).pathname)} ↗</a></li>`).join('')}</ol>
<p>${t('Review current eligibility and terms directly. Funding and introductions are not guaranteed.','请通过官方渠道确认现行资格和条款。平台不承诺引荐或融资结果。')}</p>
<a class="primary" href="/?investor=${id}&amp;lang=${t('en','zh')}">${t('View full profile and compare','查看完整资料并匹配')} →</a><p><a href="/report/?id=${id}&amp;lang=${t('en','zh')}">${t('Include this profile in a $29 preparation report','加入 29 美元融资准备报告')} →</a></p></main></body></html>`
  return new Response(page,{headers:{'Content-Type':'text/html;charset=UTF-8','Cache-Control':'public, max-age=300','Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}})
}
