import { writeFile } from 'node:fs/promises'
import { setTimeout as pause } from 'node:timers/promises'
import { listPosted, fetchDetail, type Grant } from '../src/grants.ts'

// Keep the newest notices and a mix of issuing offices for the cold-start directory.
const directory = await listPosted()
const syncedAt = new Date().toISOString()
const offices = new Map<string, number>()
const items: Grant[] = []
const candidates = directory.filter(item => {
  if (item.close && item.close < syncedAt.slice(0, 10)) return false
  const count = offices.get(item.code) ?? 0
  offices.set(item.code, count + 1)
  return count < 6
})

for (let i = 0; items.length < 40 && i < Math.min(50, candidates.length); i += 2) {
  const pair = candidates.slice(i, i + 2)
  const results = await Promise.allSettled(pair.map(fetchDetail))
  for (const [j, result] of results.entries()) {
    if (result.status === 'fulfilled') {
      if (result.value.summary) items.push(result.value)
    } else {
      const error = String(result.reason)
      if (/HTTP (403|429|503)/.test(error)) throw result.reason
      console.warn('Detail unavailable for', pair[j]?.id, error)
    }
  }
  console.log(`Loaded ${items.length} notices`)
  await pause(750)
}
if (items.length < 40) throw new Error('Insufficient detail coverage, preserving previous seed')
const seed = { syncedAt, items: items.slice(0, 40) }
await writeFile(new URL('../src/seed.json', import.meta.url), JSON.stringify(seed, null, 2) + '\n')
console.log(`Saved ${seed.items.length} of ${directory.length} posted opportunities at ${syncedAt}.`)
