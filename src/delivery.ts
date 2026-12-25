import type { Grant } from './grants.ts'
import { DAY, dateKey, isId } from './logic.ts'

declare global {
  interface Env {
    ALLOW_ALERTS?: string
    ALERT_FROM?: string
    ALERT_TO?: string
  }
}

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 })
const schedule = [
  [14, 'Confirm the lead applicant, geographic fit and partner commitments.'],
  [7, 'Review the budget, project narrative and required attachments.'],
  [2, 'Check signatures and upload the package early to allow time for corrections.'],
] as const

// One plain line per value. Keep even four-byte UTF-8 characters under the MIME line limit.
function plain(value: string, max = 175) {
  const cleaned = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/(?:\b(?:[a-z]+:\/\/|mailto:|www\.)\S+)/gi, '').replace(/\s+/g, ' ').trim()
  const letters = Array.from(cleaned)
  return letters.length > max ? letters.slice(0, max - 1).join('') + '…' : cleaned
}

function dates(close: string) {
  const today = dateKey()
  const due = Date.parse(close)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(close) || !Number.isFinite(due) || dateKey(due) !== close) {
    return ['The closing date is unavailable. Check the official notice before scheduling work.']
  }
  if (close < today) return ['The listed closing date has passed. Check for an extension in the official notice.']
  const milestones = schedule.flatMap(([days, task]) => {
    const date = dateKey(due - days * DAY)
    return date >= today ? [`D-${days} · ${date} · ${task}`] : []
  })
  return [
    'Listed deadline · ' + close + '. Confirm the exact time and time zone in the notice.',
    '',
    ...(milestones.length
      ? ['Suggested internal milestones from Pinebrief', ...milestones]
      : ['The deadline is close. Check the submission portal and cutoff time now.']),
  ]
}

/** No envelope or recipient fields. This file can only be downloaded, never sent from this handler. */
export function clientDraft(g: Grant): Response {
  if (!isId(g.id)) return new Response('Not found', { status: 404 })
  const reference = /^[a-z0-9][a-z0-9._-]{0,43}$/i.test(g.number) ? g.number : 'Grants.gov ' + g.id
  const amount = g.ceiling && g.floor && g.floor <= g.ceiling ? money.format(g.floor) + ' – ' + money.format(g.ceiling)
    : g.ceiling ? 'Up to ' + money.format(g.ceiling) : g.floor ? 'From ' + money.format(g.floor) : 'Not listed'
  const share = g.costShare === null ? 'Not listed' : g.costShare ? 'Required' : 'Not required'
  const lines = [
    'X-Unsent: 1',
    'Subject: Funding opportunity - ' + reference,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    'Hi,',
    '',
    'Could this opportunity support your project? Here are the key terms to review.',
    '',
    'Grant · ' + plain(g.title),
    'Agency · ' + (plain(g.agency || g.code) || 'Not listed') + ' · ' + reference,
    'Award · ' + amount,
    'Cost sharing · ' + share,
    'Applicant types · ' + (plain(g.eligibility.join(' / '), 200) || 'See the official notice'),
    '',
    ...dates(g.close),
    '',
    'Official notice',
    'https://www.grants.gov/search-results-detail/' + g.id,
    '',
    'Pinebrief generated this screening brief. The suggested dates are planning estimates. Verify eligibility, restrictions and any amendments in the agency notice.',
    '',
    'This product uses the Grants.gov API but is not endorsed or certified by the U.S. Department of Health and Human Services.',
    '',
  ]
  return new Response(lines.join('\r\n'), { headers: {
    'Content-Type': 'message/rfc822',
    'Content-Disposition': 'attachment; filename="pinebrief-' + g.id + '.eml"',
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer',
  } })
}

// Single mailbox only. A production binding should also restrict destination_address.
function mailbox(value?: string): value is string {
  return typeof value === 'string' && value.length <= 254 && !value.includes('..') &&
    /^[a-z0-9_+-](?:[a-z0-9._+-]{0,62}[a-z0-9_+-])?@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value)
}

/** Transactional operations signal only. A provider ID means API acceptance, not delivery. */
export async function notifyIssue(env: Env, status: {stale: boolean; failures: number; total: number}): Promise<string> {
  const { stale, failures, total } = status
  if (typeof stale !== 'boolean' || !Number.isSafeInteger(failures) || failures < 0 ||
      !Number.isSafeInteger(total) || total < 0) return 'disabled'
  if (!stale && failures === 0 && total > 0) return 'healthy'
  const { ALLOW_ALERTS, ALERT_FROM, ALERT_TO, EMAIL } = env as Env & {EMAIL?: SendEmail}
  if (ALLOW_ALERTS !== 'true' || !mailbox(ALERT_FROM) || !mailbox(ALERT_TO) || !EMAIL?.send) return 'disabled'
  const description = `Stale directory: ${stale ? 'yes' : 'no'}. Failed sync attempts: ${failures}. Listed grants: ${total}.`
  const url = 'https://pinebrief.boardx.us/api/health'
  try {
    const result = await EMAIL.send({
      from: ALERT_FROM, to: ALERT_TO, subject: 'Pinebrief directory health alert',
      text: description + '\n\nService status\n' + url,
      html: '<p>' + description + '</p><p><a href="' + url + '">Service status</a></p>',
    })
    return result.messageId ? 'accepted' : 'failed'
  } catch {
    return 'failed'
  }
}
