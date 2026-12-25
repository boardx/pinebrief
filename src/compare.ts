import type { Grant } from './grants.ts'
import { dateKey, sourceKey } from './logic.ts'

const forest = '363737'
const weeds = '363753'
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0 })
const calendar = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

function esc(s: string) {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function validDay(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && dateKey(Date.parse(day)) === day
}

function budget({ floor, ceiling }: Grant) {
  if (floor && ceiling && floor < ceiling) return usd.format(floor) + ' – ' + usd.format(ceiling)
  if (ceiling) return floor === ceiling ? usd.format(ceiling) : 'Up to ' + usd.format(ceiling)
  return floor ? 'From ' + usd.format(floor) : 'Not listed'
}

function program(g: Grant, source: string, fresh: boolean) {
  const trees = g.id === forest
  const name = trees ? 'Forest restoration' : 'Cooperative weed management'
  const focus = trees
    ? 'Plant trees to capture stormwater, restore wooded shorelines or protect watersheds from invasive forest insects and disease.'
    : 'Detect, prevent, control or eradicate invasive plants that threaten ecosystems in the Great Lakes Basin.'
  const question = trees
    ? 'Which watershed or shoreline will benefit, and how will trees contribute to the result?'
    : 'Is your team a Cooperative Weed Management Area (CWMA) or a partnership with equivalent characteristics and invasive plant objectives?'
  const share = g.costShare === null ? 'Not listed' : g.costShare ? 'Required' : 'Not required'
  const deadline = validDay(g.close) ? calendar.format(new Date(g.close)) : 'Not listed'
  const duration = /up to (?:two|2) years/i.test(g.summary) ? '<div><dt>Project term</dt><dd>Up to 2 years</dd></div>' : ''
  const url = 'https://www.grants.gov/search-results-detail/' + g.id
  const known = validDay(g.close) && g.close >= dateKey()
  const tag = g.eligibility.some(v => v.includes('501(c)(3)')) ? '<p class="tag">Lists 501(c)(3) nonprofits outside higher education.</p>' : ''
  const extra = !trees && g.eligibility.some(v => v.startsWith('Private institutions of higher education'))
    ? '<p class="tag">Higher education institutions are also listed. Check the partnership terms.</p>' : ''
  return `<article class="${trees ? 'forest' : 'weeds'}">
    <div class="intro"><div class="ref">${esc(g.number)}</div><h2>${name}</h2><p>${focus}</p></div>
    <dl><div class="amount"><dt>Award range</dt><dd>${budget(g)}</dd></div>
    <div><dt>Deadline</dt><dd>${deadline}</dd></div><div><dt>Cost sharing</dt><dd>${share}</dd></div>${duration}</dl>
    <div class="question"><h3>First question to ask</h3><p>${question}</p>${tag}${extra}</div>
    <div class="actions">${fresh && known ? `<a class="cta" href="/?track=${g.id}${source}">Track this grant →</a>` : ''}
    <a class="official" href="${url}">Grants.gov notice ↗</a></div>
  </article>`
}

const styles = `
*{box-sizing:border-box}
body{margin:0;background:#fafbf8;color:#223c34;font:15px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
main,nav,footer{width:min(1090px,92%);margin:auto}
a{color:#10483e;text-underline-offset:4px}
a:hover{color:#28735b}
a:focus-visible{outline:3px solid #cb7735;outline-offset:4px}
nav,.logo,.actions,aside,.meta{display:flex;align-items:center;gap:16px;justify-content:space-between}
nav{padding:21px 0;font-size:14px}
.logo{gap:8px;color:#103f38;font:600 27px Georgia,serif;letter-spacing:-.8px;text-decoration:none}
header{background:#f5f3e7 url('/range.svg') no-repeat right bottom/48% auto;padding:28px 44% 28px 31px;border-radius:16px}
h1,h2,h3,p,dl,dd{margin:0}
h1,h2{color:#103f38;font:400 29px/1.12 Georgia,serif;letter-spacing:-.032em;text-wrap:balance}
h1{font-size:clamp(34px,3.5vw,46px);margin:9px 0 12px}
small,dt,h3{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.09em;color:#456459}
header p{max-width:45ch;color:#445f53}
.meta{margin:16px 2px;flex-wrap:wrap}
.meta,.tag,footer{font-size:13px;color:#51685e}
section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px}
article{display:grid;grid-row:span 4;grid-template-rows:subgrid;gap:0;background:#fff;border:1px solid #d5e1da;padding:23px 25px 24px;border-radius:15px}
.ref{color:#386145;font:13px/1.4 ui-monospace,monospace;letter-spacing:.025em}
.weeds .ref{color:#83522a}
article h2{margin:9px 0}
dl{display:flex;align-content:start;flex-wrap:wrap;gap:13px 7%;border-block:1px solid #dde6de;padding:14px 0;margin:18px 0}
dd{font-weight:600;margin-top:3px;font-size:14px;font-variant-numeric:tabular-nums}
.amount{width:100%}
.amount dd{font:400 28px/1.12 Georgia,serif;color:#10483e;letter-spacing:-.018em}
h3{margin-bottom:6px}
.tag{margin-top:8px}
.actions{margin-top:20px;justify-content:start;gap:18px;flex-wrap:wrap;font-size:14px}
.cta{background:#10483e;color:white;text-decoration:none;display:inline-block;padding:11px 17px;font-weight:600;border-radius:9px}
.cta:hover{color:white;background:#276351}
.guide,.warning{margin:18px 0;padding:12px 18px;border-left:3px solid #739983;color:#324f44}
.warning{background:#fff4df;color:#70451d;border-color:#c7813d}
aside{background:#e9f1e9;border-radius:14px;padding:24px;gap:28px;margin:20px 0}
aside h2{font-size:24px;margin-bottom:6px}
aside p{font-size:14px}
aside .cta{flex:none;font-size:14px}
footer{border-top:1px solid #dae3d9;margin-top:25px;padding:18px 0 30px}
footer p+p{margin-top:8px}
@media(max-width:890px){dl{gap:12px 6%}article{padding:19px}.actions{gap:12px}section{gap:14px}}
@media(max-width:760px){
  section{grid-template-columns:1fr}
  .meta{gap:6px}
  aside{align-items:start;flex-direction:column;gap:12px}
  header{padding:20px 22px 22vw;background-size:72% auto}
  nav{font-size:13px}.logo{font-size:23px}
  h2{font-size:26px}
  .amount dd{font-size:25px}
}
@page{size:auto;margin:12mm}
@media print{
  body{font:10pt/1.35 Arial,sans-serif;color:#162e26;background:white}
  main,nav,footer{width:100%}
  nav{padding:0 0 10pt}
  .logo{font-size:17pt}
  .logo img{width:18pt;height:auto}
  nav>a:not(.logo),aside,.cta,.screen{display:none}
  header{background:white;padding:0}
  header p{max-width:none}
  h1{font-size:21pt;margin:5pt 0}
  section{grid-template-columns:1fr 1fr;gap:9pt}
  article{padding:10pt;border-radius:0;break-inside:avoid}
  h2{font-size:16pt}.amount dd{font-size:15pt}
  dl{margin:9pt 0;padding:8pt 0;gap:6pt 13pt}
  dd{font-size:10pt}
  .meta,footer,.tag,.ref,.actions{font-size:9pt}
  .meta{margin:9pt 0}
  small,h3,dt{font-size:8pt}
  .actions{margin-top:9pt}
  .official:after{display:block;content:attr(href);font-size:8pt}
  .guide,.warning,footer{margin:10pt 0 0;padding:8pt}
}
`

/** Public, account-independent comparison of the two Forest Service opportunities. */
export function compare(origin: string, items: Grant[], syncedAt: string, stale: boolean, source = '', soloLive=false): Response {
  const url = new URL(origin)
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid origin')
  const base = esc(url.origin)
  const canonical = base + '/compare/great-lakes'
  const channel = sourceKey(source)
  const utm = (channel === 'direct' ? '' : '&amp;utm_source=' + channel) + '&amp;utm_campaign=first10'
  const today = dateKey()
  const grants = [forest, weeds].map(id => items.find(g => g.id === id))
    .filter((g): g is Grant => !!g && (!validDay(g.close) || g.close >= today))
  const time = Number.isFinite(Date.parse(syncedAt)) ? new Date(syncedAt).toISOString() : ''
  const fresh = !stale && !!time
  const incomplete = grants.length !== 2 || grants.some(g => !validDay(g.close) || !g.ceiling || !g.floor)
  const noindex = !fresh || incomplete
  const title = 'Great Lakes grants for forest restoration and invasive plant control'
  const description = 'Compare two USDA Forest Service grants by project type, award range, partnership requirements and deadline. Print a side-by-side brief for your client.'
  const guidance = !incomplete && fresh && grants[0].ceiling! > grants[1].ceiling!
    ? `<p class="guide"><strong>Budget check.</strong> A request above ${usd.format(grants[1].ceiling!)} exceeds the weed management limit. Only consider forest restoration if the project also meets its forestry objectives.</p>` : ''
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | Pinebrief</title>
<link rel="icon" href="/pine.svg"><link rel="canonical" href="${canonical}">
<meta name="description" content="${description}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:type" content="article"><meta property="og:site_name" content="Pinebrief">
<meta property="og:url" content="${canonical}"><meta property="og:image" content="${base}/range.svg">
<meta property="og:image:alt" content="Pine-covered mountains beside a lake">
${noindex ? '<meta name="robots" content="noindex">' : ''}
<style>${styles}</style></head><body>
<nav><a class="logo" href="/"><img src="/pine.svg" alt="" width="29" height="33">Pinebrief</a>
<a href="/funding/natural-resources">Natural resources →</a></nav>
<main>
<header><small>USDA Forest Service · Great Lakes</small>
<h1>Which grant fits your project?</h1>
<p>Compare forest restoration and invasive plant control before you commit to an application.</p></header>
<div class="meta"><span>${time ? `Directory synced <time datetime="${time}">${calendar.format(new Date(time))} · ${time.slice(11, 16)} UTC</time>` : 'Directory sync time unavailable'}</span>
<span class="screen">Use your browser’s Print menu to save a client PDF.</span></div>
${fresh ? '' : '<p class="warning">Updates are delayed. Treat the amounts and deadlines below as a snapshot and check the current notices on Grants.gov.</p>'}
${incomplete ? '<p class="warning">This comparison is incomplete. A listing has closed or some terms are unavailable. <a href="/funding/natural-resources">Browse current grants →</a></p>' : ''}
${grants.length ? '<section aria-label="Grant comparison">' + grants.map(g => program(g, utm, fresh)).join('') + '</section>' : ''}
${guidance}
${!noindex ? `<aside><div><h2>Keep a separate watch for each project</h2>
<p>Track one grant free. ${soloLive?'Solo includes three monitors for $19 per month. Cancel anytime.':'The Solo preview includes three monitors for $19 per month.'}</p></div>
<a class="cta" href="/?offer=solo${utm}">${soloLive?'View plans':'Preview Solo'} →</a></aside>` : ''}
</main><footer><p>Pinebrief’s screening guide uses public notice excerpts. Confirm partnership rules, eligibility and exact closing times in the agency notices.</p>
<p>This product uses the Grants.gov API but is not endorsed or certified by the U.S. Department of Health and Human Services.</p></footer></body></html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'public, max-age=300',
      ...(noindex ? { 'X-Robots-Tag': 'noindex' } : {}),
    },
  })
}
