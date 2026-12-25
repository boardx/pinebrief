import type { Grant } from './grants.ts'
import { brief, isId } from './logic.ts'

const attribution = 'This product uses the Grants.gov API but is not endorsed or certified by the U.S. Department of Health and Human Services.'
const xmlHeader = '<?xml version="1.0" encoding="UTF-8"?>'
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2, minimumFractionDigits: 0 })
const dates = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

function clean(s: string) {
  return s.replace(/[^\x09\x0A\x0D\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
}

function esc(s: string) {
  return clean(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function site(origin: string) {
  const url = new URL(origin)
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid origin')
  return esc(url.origin)
}

function official(g: Grant) {
  // Allow only the exact canonical link, never user content in a URI field.
  const canonical = 'https://www.grants.gov/search-results-detail/' + g.id
  return g.url === canonical ? g.url : canonical
}

function validDay(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
    && new Date(date).toISOString().startsWith(date)
}

function day(date: string) {
  return validDay(date) ? dates.format(new Date(date)) : 'Not listed'
}

function award({ floor, ceiling }: Grant) {
  if (floor && ceiling && floor < ceiling) return money.format(floor) + ' – ' + money.format(ceiling)
  if (ceiling) return floor === ceiling ? money.format(ceiling) : 'Up to ' + money.format(ceiling)
  return floor ? 'From ' + money.format(floor) : 'Not listed'
}

function documentResponse(body: string, type: string, privateFeed = false) {
  return new Response(body, { headers: {
    'Content-Type': type + '; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': privateFeed ? 'private, no-store' : 'public, max-age=300',
    ...(privateFeed ? { 'X-Robots-Tag': 'noindex, nofollow, noarchive' } : {}),
  } })
}

const css = `
*{box-sizing:border-box}
body{margin:0;background:#fffefa;color:#243b35;font:16px/1.68 system-ui,sans-serif;overflow-wrap:anywhere}
nav,main,footer{width:min(1080px,90%);margin:auto}
a{color:#105443;text-underline-offset:4px}
a:hover{color:#226d57}
nav,.logo{display:flex;align-items:center}
nav{justify-content:space-between;padding:24px 0;font-size:14px}
.logo{gap:8px;color:#103f38;font:600 26px Georgia,serif;text-decoration:none;letter-spacing:-.8px}
header{background:#f5f3e7 url('/range.svg') no-repeat right bottom/44% auto;border-radius:15px;padding:38px 42% 38px 36px}
h1,h2{color:#103f38;font:400 29px/1.15 Georgia,serif;margin:0 0 16px;letter-spacing:-.025em;text-wrap:balance}
h1{font-size:clamp(32px,3.3vw,44px);margin:12px 0 20px}
small,dt{font:600 12px/1.5 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:#52685d}
.number{font:14px/1.5 ui-monospace,monospace}
dl,section{display:grid;gap:24px}
dl{grid-template-columns:1fr 1fr 1.65fr 1fr;margin:0 0 32px;padding:26px 0;border-bottom:1px solid #d8e1da}
dd{font-weight:600;margin:5px 0 0;line-height:1.4}
section{grid-template-columns:minmax(0,1fr) 320px;gap:6%;align-items:start}
article{padding-top:8px}
p{margin:0 0 20px}
article h2:not(:first-child){margin-top:32px}
aside{border:1px solid #d4e1d5;background:#f4f8f3;border-radius:14px;padding:24px;font-size:15px}
aside h2{margin:8px 0 16px;font-size:25px}
ol,ul{padding-left:1.2em;margin:0 0 22px}
li{margin:8px 0}
li::marker{color:#487668}
.cta{display:block;padding:12px 10px;text-align:center;color:white;background:#103f38;border-radius:8px;text-decoration:none;font-weight:600}
.cta:hover{color:white;background:#226150}
.details{display:block;text-align:center;margin-top:13px;font-size:14px}
.notice,footer{font-size:14px;color:#576a64}
.notice{margin-top:12px}
footer{border-top:1px solid #d8e1da;margin-top:40px;padding:22px 0 34px}
@media(max-width:850px){
  section{grid-template-columns:1fr;gap:24px}
  dl{grid-template-columns:1fr 1fr;gap:16px}
  header{padding:28px 25px 22vw;background-size:75% auto}
}
@media(max-width:520px){nav{font-size:13px}.logo{font-size:22px}dd{font-size:15px}footer{font-size:13px}}
`

export function grantPage(origin: string, g: Grant): Response {
  if (!isId(g.id)) return new Response('Not found', { status: 404 })
  const canonical = site(origin) + '/grants/' + g.id
  const description = esc([g.agency || g.code, g.number, 'Award ' + award(g), 'Deadline ' + day(g.close)].join(' · '))
  const share = g.costShare === true ? 'Required' : g.costShare === false ? 'Not required' : 'Not listed'
  const plan = brief(validDay(g.close) ? g : { ...g, close: '' })
  return documentResponse(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(g.title)} | ${esc(g.number)} | Pinebrief</title>
<link rel="canonical" href="${canonical}"><link rel="icon" href="/pine.svg">
<meta name="description" content="${description}">
<meta property="og:title" content="${esc(g.title)}"><meta property="og:description" content="${description}">
<meta property="og:url" content="${canonical}"><meta property="og:type" content="article">
<style>${css}</style></head><body>
<nav><a class="logo" href="/"><img src="/pine.svg" width="30" height="34" alt="">Pinebrief</a><a href="/radar/">Explore all grants →</a></nav>
<main>
<header><small>${esc(g.agency || g.code || 'Federal funding opportunity')}</small>
<h1>${esc(g.title)}</h1><div class="number">${esc(g.number)}</div></header>
<dl>
<div><dt>Opens</dt><dd>${day(g.open)}</dd></div>
<div><dt>Deadline</dt><dd>${day(g.close)}</dd></div>
<div><dt>Award size</dt><dd>${award(g)}</dd></div>
<div><dt>Cost sharing</dt><dd>${share}</dd></div>
</dl>
<section>
<article>
<h2>Opportunity overview</h2>
<p>${esc(g.summary || 'See the full funding notice for the goals and scope of this opportunity.')}</p>
${g.categories.length ? `<p><strong>Funding areas</strong> · ${esc(g.categories.join(' · '))}</p>` : ''}
<h2>Applicant types</h2>
${g.eligibility.length ? '<ul>' + g.eligibility.map(s => '<li>' + esc(s) + '</li>').join('') + '</ul>'
    : '<p>The agency notice has the full eligibility rules.</p>'}
<a href="${official(g)}">Read the notice on Grants.gov ↗</a>
<p class="notice">This excerpt may omit conditions or amendments. Check the official notice for eligibility and the exact closing time.</p>
</article>
<aside><small>Pinebrief · Planning guide</small><h2>${esc(plan.flag)}</h2>
<ol>${plan.tasks.map(task => '<li>' + esc(task) + '</li>').join('')}</ol>
<a class="cta" href="/?monitor=${g.id}">Monitor similar grants →</a>
<a class="details" href="/?grant=${g.id}">Open in workspace</a></aside>
</section></main>
<footer>${attribution}</footer></body></html>`, 'text/html')
}

export const topics: Record<string, string> = {
  health: 'Health',
  'natural-resources': 'Natural Resources',
  research: 'Science and Technology and other Research and Development',
}
const topicNames: Record<string, string> = {
  health: 'Health', 'natural-resources': 'Natural resources', research: 'Science and research',
}
const monthYear = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const topicCss = `
body{background:#fafbf8}
header .cta{display:inline-block;font-size:15px;padding:10px 18px}
header p{margin-bottom:18px}
.alerts{border-left:3px solid #b97533;color:#714016;background:#f9f0dd;padding:10px 16px;margin:24px 0}
.filters{display:flex;gap:18px;align-items:center;flex-wrap:wrap;font-size:14px;margin:26px 0}
.filters strong{color:#103f38}
.month{margin:28px 0;border:1px solid #e0e5df;border-radius:14px;overflow:hidden;background:white}
.month h2{font-size:22px;margin:0;background:#edf3ed;padding:13px 20px}
.month article{display:grid;align-items:center;grid-template-columns:minmax(0,1fr) 130px 130px 130px;gap:14px;padding:19px 20px;border-top:1px solid #e0e5df}
.month h3{margin:0 0 6px;font-size:16px;line-height:1.4}
.month h3 a{text-decoration:none}
.month h3 a:hover{text-decoration:underline}
.month p{margin:0;color:#5b6d66;font-size:13px}
.month dl{display:contents}
.month dt{font-size:11px}
.month dd{margin-top:4px;font-size:15px}
@media(max-width:850px){.month article{grid-template-columns:1fr 1fr 1fr}.month article>div:first-child{grid-column:1/-1}}
@media(max-width:520px){.month article{padding:14px;gap:12px}.month dd{font-size:13px}.month dt{font-size:10px}.filters{gap:10px}}
`

export function topicPage(origin: string, slug: string, items: Grant[], syncedAt: string, stale: boolean): Response {
  if (!Object.hasOwn(topics, slug)) return new Response('Not found', { status: 404 })
  const category = topics[slug]!
  const name = topicNames[slug]!
  const list = items.filter(g => isId(g.id) && g.categories.includes(category)).slice(0, 50)
  const updated = new Date(syncedAt)
  const timestamp = Number.isFinite(updated.getTime()) ? updated.toISOString() : ''
  const warnings = [
    (stale || !timestamp) && 'Updates are delayed. Check Grants.gov for changes before relying on these listings.',
    list.length < 5 && 'Fewer than five matching opportunities are available in this snapshot. A monitor can track new postings.',
  ].filter(Boolean)
  const groups = new Map<string, Grant[]>()
  for (const g of list) {
    const month = validDay(g.close) ? monthYear.format(new Date(g.close)) : 'Deadline not listed'
    if (!groups.has(month)) groups.set(month, [])
    groups.get(month)!.push(g)
  }
  const sections = Array.from(groups, ([month, entries]) => `
<div class="month"><h2>${month} · ${entries.length}</h2>
${entries.map(g => `<article>
<div><h3><a href="/grants/${g.id}">${esc(g.title)}</a></h3>
<p>${esc(g.agency || g.code)} · ${esc(g.number)} · <a href="${official(g)}">Grants.gov ↗</a></p></div>
<dl><div><dt>Deadline</dt><dd>${day(g.close)}</dd></div>
<div><dt>Max award</dt><dd>${g.ceiling ? money.format(g.ceiling) : 'Not listed'}</dd></div>
<div><dt>Cost sharing</dt><dd>${g.costShare === true ? 'Required' : g.costShare === false ? 'Not required' : 'Not listed'}</dd></div></dl>
</article>`).join('')}</div>`).join('')
  const links = Object.entries(topicNames).map(([key, text]) => key === slug
    ? `<strong aria-current="page">${text}</strong>` : `<a href="/funding/${key}">${text}</a>`).join('')
  const missing = list.filter(g => !g.ceiling).length
  const matchingFunds = list.filter(g => g.costShare === true).length
  const response = documentResponse(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} grants | Federal funding deadlines | Pinebrief</title>
<link rel="canonical" href="${site(origin)}/funding/${slug}"><link rel="icon" href="/pine.svg">
<meta name="description" content="Browse U.S. federal ${name.toLowerCase()} grants by deadline. Compare award ceilings and cost sharing, read agency notices and track new opportunities.">
${warnings.length ? '<meta name="robots" content="noindex">' : ''}
<style>${css}${topicCss}</style></head><body>
<nav><a class="logo" href="/"><img src="/pine.svg" width="30" height="34" alt="">Pinebrief</a><a href="/radar/">Explore all grants →</a></nav>
<main><header><small>Federal funding · ${list.length} ${list.length === 1 ? 'match' : 'matches'} shown</small>
<h1>${name} grants</h1>
<p>${timestamp ? `Updated <time datetime="${timestamp}">${day(timestamp.slice(0, 10))} · ${timestamp.slice(11, 16)} UTC</time>` : 'Update time unavailable'}</p>
<a class="cta" href="/?topic=${slug}">Monitor this category →</a></header>
<div class="filters">${links}</div>
${warnings.length ? `<p class="alerts">${warnings.join(' ')}</p>` : ''}
<p>Showing up to 50 opportunities in the Grants.gov category <strong>${esc(category)}</strong>, grouped by closing month.</p>
${list.length ? `<p class="notice">Cost sharing is marked as required for ${matchingFunds} of ${list.length} ${list.length === 1 ? 'listing' : 'listings'}. ${missing ? `The award ceiling is missing from ${missing} ${missing === 1 ? 'listing' : 'listings'}. ` : ''}Check the agency notice for any missing terms and the exact closing time.</p>` : ''}
${sections}</main><footer>${attribution}</footer></body></html>`, 'text/html')
  if (warnings.length) response.headers.set('X-Robots-Tag', 'noindex')
  return response
}

export function sitemap(origin: string, ids: string[], slugs: string[] = [], greatLakes = false, investors: string[] = [], founderPages: string[] = []): Response {
  const base = site(origin)
  const pages = ['/', ...Array.from(new Set(ids.filter(isId)), id => '/grants/' + id)]
  pages.push(...founderPages.filter(p=>/^\/[a-z0-9/-]+$/.test(p)))
  if(investors.length)pages.push('/radar/',...investors.filter(s=>/^[a-z0-9-]+$/.test(s)).map(s=>'/investors/'+s))
  for (const slug of new Set(slugs)) if (Object.hasOwn(topics, slug)) pages.push('/funding/' + slug)
  if(greatLakes)pages.push('/compare/great-lakes')
  return documentResponse(`${xmlHeader}
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(path => `<url><loc>${base}${path}</loc></url>`).join('\n')}
</urlset>`, 'application/xml')
}

export function rss(origin: string, items: Grant[], name: string): Response {
  const base = site(origin)
  const entries = items.filter(g => isId(g.id)).map(g => {
    const link = base + '/grants/' + g.id
    const details = [g.agency || g.code, g.number, 'Deadline ' + day(g.close), 'Award ' + award(g), g.summary]
      .filter(Boolean).join(' · ')
    // Most readers interpret a description as HTML after parsing the XML.
    return `<item><title>${esc(g.title)}</title><link>${link}</link><guid isPermaLink="true">${link}</guid>
<description>${esc(esc(details))}</description></item>`
  })
  return documentResponse(`${xmlHeader}
<rss version="2.0"><channel><title>Pinebrief · ${esc(name)}</title><link>${base}/</link>
<description>Federal funding opportunities. ${attribution}</description><language>en-us</language><ttl>60</ttl>
${entries.join('\n')}
</channel></rss>`, 'application/rss+xml', true)
}

function textField(s: string) {
  return clean(s).replace(/[\\,;]/g, '\\$&').replace(/\r\n?|\n/g, '\\n')
}

// RFC 5545 limits each physical line to 75 octets, including any unfolding space.
function fold(line: string) {
  let out = ''
  let length = 0
  for (const char of line) {
    const code = char.codePointAt(0)!
    const bytes = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4
    if (length + bytes > 75) {
      out += '\r\n '
      length = 1
    }
    length += bytes
    out += char
  }
  return out
}

export function calendar(items: Grant[], name: string): Response {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pinebrief//Federal Grant Deadlines//EN', 'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Pinebrief · ' + textField(name), 'X-WR-CALDESC:' + textField(attribution),
  ]
  for (const g of items) {
    if (!isId(g.id) || !validDay(g.close)) continue
    // A DATE event without DTEND lasts one day. Do not infer a time or time zone.
    const details = [g.agency || g.code, g.number, 'Verify the closing time in the official notice.', official(g)].join('\n')
    lines.push('BEGIN:VEVENT', 'UID:grants-gov-' + g.id + '@pinebrief', 'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + g.close.replaceAll('-', ''), 'TRANSP:TRANSPARENT',
      'SUMMARY:Grant deadline · ' + textField(g.title), 'DESCRIPTION:' + textField(details),
      'URL:' + official(g), 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return documentResponse(lines.map(fold).join('\r\n') + '\r\n', 'text/calendar', true)
}
