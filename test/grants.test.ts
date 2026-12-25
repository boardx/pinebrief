import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test, { type TestContext } from 'node:test'
import { fetchDetail, listPosted, type Grant } from '../src/grants.ts'

const hit = {
  id: '363737', number: 'USDA-FS-2026-GLRI-FR', oppStatus: 'posted',
  title: 'Forest Restoration &amp; Wildlife', agencyCode: 'USDA-FS', agency: 'Forest Service',
  openDate: '12/22/2026', closeDate: '04/05/2027',
}
const page = { hitCount: 1, startRecord: 0, oppHits: [hit] }

test('the cold-start seed contains only unique, real-source details and no service credentials', async () => {
  const raw = await readFile(new URL('../src/seed.json', import.meta.url), 'utf8')
  const seed: { syncedAt: string, items: Grant[] } = JSON.parse(raw)
  assert.equal(new Date(seed.syncedAt).toISOString(), seed.syncedAt)
  assert.equal(seed.items.length, 40)
  assert.equal(new Set(seed.items.map(item => item.id)).size, seed.items.length)
  assert.doesNotMatch(raw, /"(?:token|accessKey|publisherUid|agencyContactEmail)"\s*:/)
  for (const item of seed.items) {
    assert.match(item.id, /^\d+$/)
    assert.equal(item.url, 'https://www.grants.gov/search-results-detail/' + item.id)
    assert.ok(item.summary.length > 0 && item.summary.length <= 2500)
    assert.doesNotMatch(item.summary, /<\/?(?:p|script|li|br|div|span)\b[^>]*>/i)
    assert.ok(item.floor === null || item.floor > 0)
    assert.ok(item.ceiling === null || item.ceiling > 0)
    assert.ok(!item.close || item.close >= seed.syncedAt.slice(0, 10))
  }
})

function mockAPI(t: TestContext, ...responses: unknown[]) {
  const calls: Array<{ url: string, body: Record<string, unknown> }> = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(init.method, 'POST')
    calls.push({ url, body: JSON.parse(String(init.body)) })
    const data = responses.shift()
    return data instanceof Response ? data : Response.json({ errorcode: 0, data })
  })
  return calls
}

test('posted listings page by actual result count and preserve official calendar dates', async t => {
  const calls = mockAPI(t, { ...page, hitCount: 2 }, {
    hitCount: 2, startRecord: 1,
    oppHits: [{ ...hit, id: '364471', agency: undefined, agencyName: 'USDA', closeDate: '' }],
  })
  const [one, two] = await listPosted()
  assert.equal(calls.length, 2)
  assert.deepEqual(calls.map(c => c.body.startRecordNum), [0, 1])
  assert.equal(calls[0]?.body.oppStatuses, 'posted')
  assert.equal(calls[0]?.url, 'https://api.grants.gov/v1/api/search2')
  assert.equal(one?.url, 'https://www.grants.gov/search-results-detail/363737')
  assert.equal(one?.title, 'Forest Restoration & Wildlife')
  assert.equal(one?.open, '2026-12-22')
  assert.equal(one?.close, '2027-04-05')
  assert.equal(two?.close, '')
  assert.equal(two?.agency, 'USDA')
})

test('reject empty, changed, duplicate, unposted, over-limit or mismatched pages', async t => {
  const first = { ...page, hitCount: 2 }
  mockAPI(t,
    { hitCount: 0, oppHits: [], startRecord: 0 },
    first, { ...first, startRecord: 1, hitCount: 3 },
    first, { ...first, startRecord: 1 },
    { ...page, oppHits: [{ ...hit, oppStatus: 'archived' }] },
    ...Array.from({ length: 8 }, (_, i) => ({
      hitCount: 9, startRecord: i, oppHits: [{ ...hit, id: String(i + 1) }],
    })),
    first, first,
  )
  await assert.rejects(listPosted, /Incomplete/)
  await assert.rejects(listPosted, /changed/)
  await assert.rejects(listPosted, /Duplicate/)
  await assert.rejects(listPosted, /Invalid/)
  await assert.rejects(listPosted, /pagination limit/)
  await assert.rejects(listPosted, /Incomplete/)
})

test('an upstream failure, oversized body or invalid JSON never becomes an empty catalogue', async t => {
  mockAPI(t,
    new Response('', { status: 429 }),
    new Response('x'.repeat(2 * 1024 * 1024 + 1)),
    new Response('{"token": "unexpected content'),
    Response.json({ errorcode: 1, data: page }),
    { ...page, errorMsgs: ['failed'] },
  )
  await assert.rejects(listPosted, /HTTP 429/)
  await assert.rejects(listPosted, /Oversized/)
  await assert.rejects(listPosted, { message: 'Invalid Grants.gov response' })
  await assert.rejects(listPosted, /failed/)
  await assert.rejects(listPosted, /reported errors/)
})

test('details strip markup, limit length and distinguish unknown awards from funding totals', async t => {
  const calls = mockAPI(t, page,
    { id: 363737, synopsis: {
      opportunityId: 363737,
      synopsisDesc: '<p>Forest <i>re</i>storation</p><p>&#x41; &amp; B&#8217;s</p><script>omit</script>',
      awardFloor: '0', awardCeiling: '$600,000', estimatedFunding: '5000000', costSharing: false,
      applicantTypes: [{ description: 'County governments' }, { description: 'County governments' }],
      fundingActivityCategories: [{ description: 'Natural Resources' }],
    } },
    { id: 363737, synopsis: { synopsisDesc: 'a'.repeat(2700), awardCeiling: 0, awardFloor: '-200' } },
    { id: 363737, synopsis: { opportunityId: 999 } },
  )
  const [record] = await listPosted()
  assert.ok(record)
  const full = await fetchDetail(record)
  assert.equal(calls[1]?.url, 'https://api.grants.gov/v1/api/fetchOpportunity')
  assert.deepEqual(calls[1]?.body, { opportunityId: 363737 })
  assert.equal(full.summary, 'Forest restoration A & B’s')
  assert.equal(record.summary, '')
  assert.equal(full.floor, null)
  assert.equal(full.ceiling, 600000)
  assert.equal(full.costShare, false)
  assert.deepEqual(full.eligibility, ['County governments'])
  assert.deepEqual(full.categories, ['Natural Resources'])
  const other = await fetchDetail(record)
  assert.equal(other.summary.length, 2500)
  assert.equal(other.floor, null)
  assert.equal(other.ceiling, null)
  assert.equal(other.costShare, null)
  await assert.rejects(() => fetchDetail(record), /Mismatched/)
})
