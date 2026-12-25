export type Published = { id: string, text: string, link: string, ids: string[], at: number }

const host = 'https://pinebrief-news.boardx.us'
const site = 'https://pinebrief.boardx.us'
const handle = '@pinebrief@pinebrief-news.boardx.us'
const timestamp = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZone: 'UTC', timeZoneName: 'short',
})

function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function brief(post: Published, single: boolean) {
  const time = `<time datetime="${new Date(post.at).toISOString()}">${timestamp.format(post.at)}</time>`
  const href = '/posts/' + encodeURIComponent(post.id)
  const comparison = post.ids.length > 1
  // Keep the campaign query intact. Only first-party links can leave the feed.
  const link = post.link.startsWith(site + '/') ? `<a class="action" href="${escape(post.link)}">${comparison ? 'Compare grants' : 'View grant'} <span aria-hidden="true">↗</span></a>` : ''
  return `<article>
    <div class="meta"><h3>${comparison ? 'Grant comparison' : 'Grant notice'}</h3>${time}</div>
    <p>${escape(post.text)}</p>
    <div class="links">${link}${single ? '' : `<a href="${href}">View post <span aria-hidden="true">→</span></a>`}</div>
  </article>`
}

const styles = `
*{box-sizing:border-box}
:root{--pine:#10483e;--deep:#123b33;--muted:#51675e;--line:#d8e2da;color:#1b302d;background:#fafbf8;font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;-webkit-font-smoothing:antialiased}
body,p,h1,h2,h3{margin:0}
a{color:var(--pine);text-underline-offset:4px;text-decoration-thickness:1px}
a:hover{color:#19705c;text-decoration:underline}
:focus-visible{outline:3px solid #277d68;outline-offset:4px}
.wrap{width:min(1100px,92%);margin:auto}
nav,.brand,.meta,.links,.action{display:flex;align-items:center;gap:12px}
nav,.meta,.links{justify-content:space-between;flex-wrap:wrap}
h1,h2,.brand{font:400 29px/1.13 Georgia,"Times New Roman",serif;letter-spacing:-.035em;color:var(--deep)}
header{background:#fff;border-bottom:1px solid var(--line)}
nav{min-height:76px;padding:12px 0}
nav a,.links a{font-size:14px;text-decoration:none;font-weight:600}
.brand{font-weight:600;gap:9px}
.brand:hover{text-decoration:none}
.hero{border-radius:17px;margin:30px 0;background:#f5f3e7 url(${site}/range.svg) no-repeat right bottom/56% 100%;padding:32px 53% 33px 36px;box-shadow:inset 0 0 0 1px #132f2110}
.eyebrow,h3{color:#315e4b;font-size:11px;line-height:1.5;letter-spacing:.1em;font-weight:700;text-transform:uppercase}
h1{font-size:clamp(38px,4.25vw,53px);margin:10px 0 6px;text-wrap:balance}
.hero p:last-child{color:#425a50;max-width:40ch}
.columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(330px,33%);align-items:start;gap:clamp(20px,3.2vw,42px)}
h2{margin-bottom:17px}
article,.empty{padding:24px 27px;background:#fff;border:1px solid var(--line);border-radius:14px}
article+article{margin-top:18px}
time{color:var(--muted);font-size:13px}
article p{font-size:17px;line-height:1.65;margin:17px 0 20px;white-space:pre-line;overflow-wrap:anywhere}
.action{color:#fff;background:var(--pine);padding:10px 16px;border-radius:9px;gap:8px}
.action:hover{color:#fff;background:#176151;text-decoration:none}
aside{background:#e6f1ea;border-radius:14px;padding:24px;color:#294b40}
aside h2{font-size:26px;margin-bottom:12px}
aside p{font-size:14px}
code{display:block;background:#fff;border:1px solid #cadcd1;border-radius:8px;padding:12px 8px;text-align:center;margin:15px 0;font:13px/1.5 ui-monospace,monospace;overflow-wrap:anywhere;color:var(--deep);cursor:text;-webkit-user-select:all;user-select:all}
.note{padding-top:14px;border-top:1px solid #c5d9ce}
footer.wrap{margin-top:36px;border-top:1px solid var(--line);padding:21px 0 35px;font-size:14px;color:var(--muted)}
footer p{max-width:82ch}
footer p+p{margin-top:5px}
@media(min-width:781px){.mobile{display:none}}
@media(max-width:960px){.hero{padding-right:46%;background-size:48% auto}aside{padding:18px}article{padding:20px}}
@media(max-width:780px){
  .columns{grid-template-columns:1fr;gap:24px}
  nav{min-height:65px}.brand{font-size:25px}.brand img{width:26px;height:30px}
  .hero{margin:20px 0 24px;padding:23px 22px 24vw;background-size:85% auto}
  h1{margin:6px 0}.hero p:last-child{max-width:48ch}
  h2{font-size:26px;margin-bottom:13px}
  .mobile{font-size:14px;margin-top:9px;display:inline-block}
  article p{font-size:16px;margin:13px 0 18px}
  .meta{gap:5px 10px}.links{gap:10px}
  .links a{font-size:13px}.action{padding:10px 12px}
  aside{scroll-margin-top:20px}code{max-width:360px}
  footer.wrap{margin-top:23px}
}
@media(max-width:365px){article,.hero,aside{padding-left:15px;padding-right:15px}code{font-size:12px}.links a{font-size:12px}}
`

export function profile(posts: Published[], single = false): Response {
  const post = single ? posts[0] : undefined
  const path = post ? '/posts/' + encodeURIComponent(post.id) : '/'
  const canonical = host + path
  const activity = host + (post ? '/ap' + path : '/ap/actor/pinebrief')
  const title = post ? 'Grant brief · ' + timestamp.format(post.at) + ' · Pinebrief' : 'Federal grant briefs · Pinebrief'
  const description = 'Deadlines, award amounts and eligibility notes from U.S. federal grant notices.'
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${escape(post?.text ?? description)}">
<meta name="theme-color" content="#fafbf8">
<link rel="icon" href="${site}/pine.svg">
<link rel="canonical" href="${canonical}">
<link rel="alternate" type="application/activity+json" href="${activity}">
<style>${styles}</style>
</head><body>
<header><nav class="wrap" aria-label="Main">
<a class="brand" href="/"><img src="${site}/pine.svg" width="31" height="35" alt="">Pinebrief</a>
<a href="${site}/" rel="me">Find grants <span aria-hidden="true">↗</span></a>
</nav></header>
<main class="wrap">
<div class="hero">
<p class="eyebrow">Pinebrief on the fediverse</p>
<h1>Federal grant briefs</h1>
<p>${description} <a class="mobile" href="#follow">How to follow ↓</a></p>
</div>
<div class="columns">
<section aria-labelledby="briefs">
<h2 id="briefs">${single ? '<a href="/">← All briefs</a>' : 'Latest briefs'}</h2>
${posts.map(item => brief(item, single)).join('') || '<p class="empty">No briefs have been published yet.</p>'}
</section>
<aside id="follow" aria-labelledby="account">
<h2 id="account">Follow Pinebrief</h2>
<p>Select and copy the full handle. Search for it in Mastodon or another compatible app, then choose <strong>Follow</strong>.</p>
<code tabindex="0" aria-label="Pinebrief account handle">${handle}</code>
<p class="note">This automated account publishes public briefs only. It does not accept replies or direct messages.</p>
</aside>
</div>
</main>
<footer class="wrap">
<p>Pinebrief automatically checks listings and award details on Grants.gov before posting. Confirm eligibility and deadlines in the original notice before applying.</p>
<p>Pinebrief is independent and has no government affiliation or endorsement.</p>
</footer></body></html>`
  return new Response(html, { headers: {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; img-src ${site}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Link': `<${activity}>; rel="alternate"; type="application/activity+json"`,
  } })
}
