import test from 'node:test'
import assert from 'node:assert/strict'
import type { Grant } from '../src/grants.ts'
import { calendar, grantPage, rss, sitemap, topicPage, topics } from '../src/pages.ts'

const site = 'https://pinebrief.example'
const g: Grant = {
  id: '42', number: 'FOREST-27', agency: 'Forest Service', code: 'USDA-FS',
  open: '2026-12-31', close: '2027-01-02', ceiling: 250000, floor: 50000,
  url: 'https://www.grants.gov/search-results-detail/42', title: 'Parks & Recreation',
  summary: 'A competitive award.', categories: ['Natural Resources'],
  eligibility: ['County governments', 'Schools'], costShare: false,
}
const hostile = {
  ...g, title: '"></title><script>alert("bad")</script>', summary: ']]><img onerror="bad">\u0001',
  number: 'A&B', categories: ['</p><form>'], eligibility: ['</li><svg>'], url: 'javascript:alert(1)',
}

test('public grant pages use canonical URLs, preserve source dates and offer both workspace actions', async () => {
  const res = grantPage(site, g)
  assert.match(res.headers.get('Content-Type')!, /^text\/html/)
  assert.match(res.headers.get('Content-Security-Policy')!, /style-src 'unsafe-inline'/)
  const html = await res.text()
  assert.ok(html.includes('rel="canonical" href="https://pinebrief.example/grants/42"'))
  assert.ok(html.includes('href="/?monitor=42"'))
  assert.ok(html.includes('href="/?grant=42"'))
  assert.ok(html.includes('href="' + g.url + '"'))
  assert.match(html, /Parks &amp; Recreation/)
  assert.match(html, /Jan 2, 2027/)
  assert.match(html, /\$50,000 – \$250,000/)
  assert.match(html, /Not required/)
  assert.match(html, /This product uses the Grants\.gov API/)
  const partial = await grantPage(site, { ...g, floor: null, close: '', costShare: null }).text()
  assert.match(partial, /Up to \$250,000/)
  assert.match(partial, /Deadline<\/dt><dd>Not listed/)
  assert.match(partial, /Cost sharing<\/dt><dd>Not listed/)
  const limited = await grantPage(site, { ...g, title: 'Invitation only', close: 'invalid' }).text()
  assert.match(limited, /Check invitation restrictions/)
})

test('untrusted grant fields cannot inject markup or external links into pages or feeds', async () => {
  const page = await grantPage(site, hostile).text()
  assert.doesNotMatch(page, /<script|<form|<svg|<img onerror|javascript:|\x01/)
  assert.ok(page.includes('href="' + g.url + '"'))
  assert.equal(grantPage(site, { ...g, id: '1"><img>' }).status, 404)
  const feed = rss(site, [hostile], 'M&A <rss>')
  assert.match(feed.headers.get('Content-Type')!, /^application\/rss\+xml/)
  assert.match(feed.headers.get('Cache-Control')!, /private/)
  assert.match(feed.headers.get('X-Robots-Tag')!, /noindex/)
  const xml = await feed.text()
  assert.match(xml, /<rss version="2.0"><channel>/)
  assert.match(xml, /M&amp;A &lt;rss&gt;/)
  assert.match(xml, /<guid isPermaLink="true">https:\/\/pinebrief\.example\/grants\/42<\/guid>/)
  assert.doesNotMatch(xml, /<script|<img|javascript:|\x01/)
  assert.ok(xml.includes('&amp;lt;img'))
})

test('sitemap excludes invalid identifiers and never publishes a feed token or private link', async () => {
  const res = sitemap(site + '/?private=token', ['42', '42', '', 'x', '02', '4&5', '12'])
  assert.match(res.headers.get('Content-Type')!, /^application\/xml/)
  const xml = await res.text()
  assert.deepEqual(Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1]),
    [site + '/', site + '/grants/42', site + '/grants/12'])
})

const synced = '2026-12-24T02:42:25.498Z'
const natural = Array.from({ length: 5 }, (_, i) => ({
  ...g, id: String(i + 1), close: i < 3 ? '2027-01-02' : i === 3 ? '2027-02-24' : '',
  costShare: i === 1 ? null : i === 2, ceiling: i < 2 ? null : g.ceiling,
}))

test('fresh topic pages group deadlines, disclose missing terms and link to category monitors', async () => {
  const res = topicPage(site, 'natural-resources', [...natural, { ...g, categories: ['Health'] }], synced, false)
  const html = await res.text()
  assert.equal(res.headers.has('X-Robots-Tag'), false)
  assert.match(html, /Updated <time [^>]*>Dec 24, 2026 · 02:42 UTC/)
  assert.ok(html.includes('href="/?topic=natural-resources"'))
  assert.ok(html.includes('href="' + site + '/funding/natural-resources"'))
  assert.match(html, /January 2027 · 3/)
  assert.match(html, /February 2027 · 1/)
  assert.match(html, /Deadline not listed · 1/)
  assert.match(html, /Cost sharing is marked as required for 1 of 5 listings/)
  assert.match(html, /award ceiling is missing from 2 listings/)
  assert.match(html, /<dt>Cost sharing<\/dt><dd>Not listed/)
  assert.match(html, /<dt>Max award<\/dt><dd>Not listed/)
  for (const item of natural) {
    assert.ok(html.includes('href="/grants/' + item.id + '"'))
    assert.ok(html.includes('href="https://www.grants.gov/search-results-detail/' + item.id + '"'))
  }
  const map = await sitemap(site, [], ['natural-resources', 'natural-resources', 'x', '__proto__']).text()
  assert.deepEqual(Array.from(map.matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1]),
    [site + '/', site + '/funding/natural-resources'])
})

test('unknown topics return 404, while stale and thin snapshots explain gaps and prevent indexing', async () => {
  assert.equal(topicPage(site, '__proto__', [], synced, false).status, 404)
  assert.equal(topicPage(site, '../', [], synced, false).status, 404)
  const stale = topicPage(site, 'natural-resources', natural, synced, true)
  assert.equal(stale.headers.get('X-Robots-Tag'), 'noindex')
  assert.match(await stale.text(), /Updates are delayed/)
  const few = topicPage(site, 'research', [{ ...hostile, categories: [topics.research!] }], synced, false)
  assert.equal(few.headers.get('X-Robots-Tag'), 'noindex')
  const html = await few.text()
  assert.match(html, /Fewer than five/)
  assert.match(html, /Science and Technology and other Research and Development/)
  assert.doesNotMatch(html, /<script|<form|<svg|<img onerror|javascript:|\x01/)
})

test('iCalendar uses a stable UID, one all-day event per known deadline and safe UTF-8 folding', async () => {
  const title = 'A,B;C\\D\r\nBEGIN:VALARM\n' + '🐻山'.repeat(70)
  const event = { ...g, title, url: 'data:text/html,hello' }
  const res = calendar([event, { ...g, id: '43', close: '' }, { ...g, id: '44', close: '2027-02-30' }],
    'monitor\r\nATTENDEE:x')
  assert.match(res.headers.get('Content-Type')!, /^text\/calendar/)
  assert.match(res.headers.get('Cache-Control')!, /private/)
  const data = await res.text()
  assert.ok(data.endsWith('END:VCALENDAR\r\n'))
  for (const line of data.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75)
  const lines = data.replaceAll('\r\n ', '').split('\r\n')
  assert.equal(lines.filter(s => s === 'BEGIN:VEVENT').length, 1)
  assert.ok(lines.includes('UID:grants-gov-42@pinebrief'))
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20270102'))
  assert.ok(lines.includes('URL:' + g.url))
  assert.ok(lines.some(s => /^DTSTAMP:\d{8}T\d{6}Z$/.test(s)))
  assert.ok(lines.includes('SUMMARY:Grant deadline · A\\,B\\;C\\\\D\\nBEGIN:VALARM\\n' + '🐻山'.repeat(70)))
  assert.ok(!lines.some(s => s.startsWith('ATTENDEE:') || s === 'BEGIN:VALARM'))
})
