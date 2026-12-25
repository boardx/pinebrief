import test from 'node:test'
import assert from 'node:assert/strict'
import { guidePaths, founderGuide } from '../src/founder-guides.ts'
import { investors } from '../src/investors.ts'

test('founder guides are distinct, canonical and directly readable', () => {
  assert.ok(guidePaths.length >= 6)
  assert.equal(new Set(guidePaths).size,guidePaths.length)
  const titles = new Set()
  for(const path of guidePaths) {
    assert.match(path,/^\/guides\/[a-z0-9-]+$/)
    const html = founderGuide(path)!
    const title = html.match(/<h1>([^<]+)<\/h1>/)?.[1]
    assert.ok(title && !titles.has(title))
    titles.add(title)
    assert.ok(html.includes('rel="canonical" href="https://pinebrief.boardx.us'+path+'"'))
    assert.match(html,/<meta name="description"/)
    assert.doesNotMatch(html,/<script|<form|mailto:/i)
    assert.equal((html.match(/<li><p>/g)||[]).length,3)
    for (const [,link] of html.matchAll(/href="(\/guides\/[^"]+)"/g))assert.ok(guidePaths.includes(link))
  }
})

test('each comparison links three real profiles, official evidence and optional report', () => {
  for (const path of guidePaths) {
    const html = founderGuide(path)!
    const ids = [...html.matchAll(/href="\/investors\/([^"]+)"/g)].map(m=>m[1])
    assert.equal(new Set(ids).size,3)
    for (const id of ids) {
      const p = investors.find(r=>r.id === id)
      assert.ok(p)
      assert.ok(html.replaceAll('&amp;','&').includes('href="'+p.source+'"'))
      assert.ok(html.includes(p.checked))
    }
    assert.match(html,/href="\/network\/\?country=[A-Z]{2}"/)
    for(const link of ['/', '/report/', '/reports/sample'])assert.ok(html.includes('href="'+link+'"'))
    assert.match(html,/optional \$29 report covers 1–10/)
  }
})

test('unknown guide routes and injected paths are not rendered', () => {
  for(const path of ['/', '/guides/', '/guides/__proto__', guidePaths[0]+'/extra', '/guides/<img>'])
    assert.equal(founderGuide(path),null)
})
