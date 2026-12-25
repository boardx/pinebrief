import test from 'node:test'
import assert from 'node:assert/strict'
import seed from '../src/seed.json' with {type: 'json'}
import { DAY, dateKey } from '../src/logic.ts'
import { clientDraft, notifyIssue } from '../src/delivery.ts'

const grant = { ...seed.items.find(g => g.id === '363737')!, close: '2099-04-05' }

test('client draft downloads as a recipient-free plain message with internal milestones and official notice', async () => {
  const res = clientDraft(grant)
  assert.equal(res.headers.get('Content-Type'), 'message/rfc822')
  assert.equal(res.headers.get('Content-Disposition'), 'attachment; filename="pinebrief-363737.eml"')
  assert.match(res.headers.get('Cache-Control')!, /no-store/)
  const raw = await res.text()
  assert.doesNotMatch(raw, /(?<!\r)\n/)
  const header = raw.split('\r\n\r\n')[0]
  assert.doesNotMatch(header, /^(?:to|cc|bcc|reply-to|from|sender|resent-to):/im)
  assert.match(header, /^X-Unsent: 1$/m)
  assert.match(header, /^Content-Type: text\/plain; charset=UTF-8$/m)
  assert.ok(header.includes(grant.number))
  for (const s of [grant.title, grant.url, 'D-14 · 2099-03-22', 'D-7 · 2099-03-29', 'D-2 · 2099-04-03',
    '$50,000 – $600,000', 'Pinebrief generated', 'This product uses the Grants.gov API']) assert.ok(raw.includes(s),s)
})

test('eml ignores hostile URL and reference fields and cannot gain extra headers or attachments', async () => {
  const raw = await clientDraft({
    ...grant, title: '野生动物基金\r\nBcc: malware\r\n\r\nhttps://bad.example ' + '😇'.repeat(5000),
    number: 'A42\r\nTo: bad@example.com', url:'https://evil.example/', agency: 'Acme\r\nContent-Type: text/html',
  }).text()
  assert.doesNotMatch(raw, /^(?:Bcc|To):|^Content-Type: text\/html|evil\.example|bad\.example|bad@example/m)
  assert.match(raw, /野生动物基金/)
  assert.ok(raw.includes(grant.url))
  for (const line of raw.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 998)
  assert.equal(clientDraft({...grant,id:'1337\r\nFrom: fake'}).status,404)
})

test('expired, missing and invalid dates never create misleading deadlines', async () => {
  for (const close of ['', '2000-01-01', '2099-02-31', 'oops']) {
    const raw = await clientDraft({...grant,close,costShare:null,ceiling:null,floor:null}).text()
    assert.doesNotMatch(raw, /Listed deadline|D-\d|2000-01-01|2099-02-31/)
    assert.match(raw, /Cost sharing · Not listed/)
    assert.match(raw, /Award · Not listed/)
  }
  const close = dateKey(Date.now() + 4 * DAY)
  const raw = await clientDraft({...grant,close}).text()
  assert.match(raw, /D-2 ·/)
  assert.doesNotMatch(raw, /D-14 ·|D-7 ·/)
})

test('operations alert requires exact opt-in, single configured mailboxes and an active incident', async () => {
  const messages: EmailMessageBuilder[] = []
  const authorized = {
    ALERT_TO:'ops@example.org',ALERT_FROM:'status@notify.example.org',ALLOW_ALERTS:'true',
    EMAIL:{send:async (message:EmailMessageBuilder)=>{messages.push(message);return {messageId:'simulated'}}},
  }
  const problem = {stale:true, failures:2, total:803}
  const notify = (options:object, status=problem) => notifyIssue(options as Env,status)
  for(const patch of [
    {ALLOW_ALERTS:'True'},{ALLOW_ALERTS:true},{ALLOW_ALERTS:undefined},{EMAIL:undefined},
    {ALERT_TO:'ops@example.org,another@example.org'},{ALERT_TO:'ops@example.org\r\nBcc: other@example.org'},
    {ALERT_FROM:'invalid'},{ALERT_FROM:'status@localhost'},{ALERT_FROM:''},{ALERT_TO:''},
  ]) assert.equal(await notify({...authorized,...patch}),'disabled')
  assert.equal(await notify(authorized,{stale:false,failures:0,total:50}),'healthy')
  assert.equal(await notify(authorized,{...problem,total:NaN}),'disabled')
  assert.equal(messages.length,0)
  assert.equal(await notify(authorized),'accepted')
  assert.equal(messages.length,1)
  assert.equal(messages[0].to, authorized.ALERT_TO)
  assert.equal(messages[0].from, authorized.ALERT_FROM)
  assert.match(messages[0].text!, /803/)
  assert.match(messages[0].html!, /api\/health/)
  assert.equal(await notify({...authorized,EMAIL:{send:async()=>{throw Error('blocked')}}}),'failed')
})
