import assert from 'node:assert/strict'
import test from 'node:test'
import seed from '../src/seed.json' with {type: 'json'}
import { compare } from '../src/compare.ts'

const base = 'https://pinebrief.example'
const now = '2026-12-24T02:42:25.498Z'
const items = ['363753', '363737'].map(id => ({
  ...seed.items.find(g => g.id === id)!,
  close: '2099-04-05',
}))

test('side-by-side guide keeps grant terms and public sources paired regardless of order', async () => {
  const page = compare(base + '/?private=token', items, now, false, 'linkedin')
  assert.equal(page.status, 200)
  assert.equal(page.headers.has('X-Robots-Tag'), false)
  assert.match(page.headers.get('Content-Security-Policy')!, /default-src 'none'/)
  const html = await page.text()
  const cards = Array.from(html.matchAll(/<article [^>]+>([\s\S]*?)<\/article>/g), m => m[1])
  assert.equal(cards.length, 2)
  assert.match(cards[0], /Forest restoration/)
  assert.match(cards[0], /\$50,000 – \$600,000/)
  assert.match(cards[1], /partnership with equivalent characteristics/)
  assert.match(cards[1], /\$25,000 – \$250,000/)
  for (const [i, grant] of [...items].reverse().entries()) {
    assert.ok(cards[i].includes('href="' + grant.url + '"'))
    assert.ok(cards[i].includes('href="/?track=' + grant.id + '&amp;utm_source=linkedin&amp;utm_campaign=first10"'))
    assert.match(cards[i], /Apr 5, 2099/)
    assert.match(cards[i], /Not required/)
  }
  assert.ok(html.includes('href="/?offer=solo&amp;utm_source=linkedin&amp;utm_campaign=first10"'))
  assert.match(html, /Solo preview includes three monitors for \$19 per month/)
  assert.match(html, /@media print/)
  assert.match(html, /content:attr\(href\)/)
  assert.ok(html.includes('property="og:url" content="' + base + '/compare/great-lakes"'))
  assert.match(html, /This product uses the Grants\.gov API/)
  assert.doesNotMatch(html, /private=token/)
})

test('stale or expired opportunities cannot trigger upgrades or outdated tracking', async () => {
  const expired = items.map(g => ({ ...g, close: '2001-02-01' }))
  for (const page of [
    compare(base, expired, now, false),
    compare(base, items, now, true),
    compare(base, [], now, false),
    compare(base, items, 'invalid', false),
  ]) {
    const html = await page.text()
    assert.equal(page.headers.get('X-Robots-Tag'), 'noindex')
    assert.match(html, /class="warning"/)
    assert.doesNotMatch(html, /\?track=|offer=solo|Budget check/)
  }
  const missing = compare(base, [items[0], expired[1]], now, false)
  assert.equal(missing.headers.get('X-Robots-Tag'), 'noindex')
  const html = await missing.text()
  assert.match(html, /track=363753/)
  assert.doesNotMatch(html, /track=363737|offer=solo|\$600,000/)
})

test('source whitelist and official links prevent injection and private URL forwarding', async () => {
  const injected = items.map(g => ({...g, url:'javascript:alert(1)', number:'&<script>alert(1)</script>', costShare:null}))
  const html = await compare(base, [...injected, {...items[0], id:'92345'}], now, false, 'linkedin&private=secret').text()
  assert.doesNotMatch(html, /<script|javascript:|utm_source|secret|92345/)
  assert.match(html, /&amp;&lt;script&gt;/)
  assert.match(html, /Cost sharing<\/dt><dd>Not listed/)
  assert.match(html, /www\.grants\.gov\/search-results-detail\/363737/)
  for (const channel of ['linkedin', 'reddit', 'facebook', 'x', 'bluesky', 'fediverse', 'share']) {
    const page = await compare(base, items, now, false, channel).text()
    for (const action of ['track=363737','track=363753','offer=solo']) {
      assert.ok(page.includes('href="/?' + action + '&amp;utm_source=' + channel + '&amp;utm_campaign=first10"'))
    }
  }
  assert.throws(() => compare('javascript:alert(1)', items, now, false), /Invalid origin/)
})

test('live Solo offer shows pricing with a plan review step and hides preview copy', async () => {
  const html = await compare(base,items,now,false,'linkedin',true).text()
  assert.match(html,/Solo includes three monitors for \$19 per month/)
  assert.match(html,/View plans →/)
  assert.doesNotMatch(html,/Preview Solo|Solo preview/)
})
