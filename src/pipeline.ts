import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers'
import { isId } from './logic.ts'
import { radar } from './radar.ts'
import { indexGrants } from './semantic.ts'

type Job = {id: string, version: string}
const perMessage = 20
const perStep = perMessage * 10
const policy = {
  retries: {limit: 3, delay: '15 seconds', backoff: 'exponential'},
  timeout: '2 minutes',
} as const

// Keep the full notice and workspace data out of workflow checkpoints and queues.
function validJob(value: unknown): value is Job {
  return !!value && typeof value === 'object' && Object.keys(value).length === 2 &&
    'id' in value && isId(value.id) && 'version' in value && typeof value.version === 'string' &&
    value.version.length <= 128 && !!value.version.trim() && !/[\u0000-\u001f]/.test(value.version)
}

function validBody(value: unknown): value is Job[] {
  return Array.isArray(value) && value.length > 0 && value.length <= perMessage &&
    value.every(validJob) && new Set(value.map(job => job.id)).size === value.length
}

export async function kickoff(env: Env): Promise<string | null> {
  if (!env.PIPELINE || !env.EVENTS || !env.VECTORS || !env.AI) return null
  return (await env.PIPELINE.create({params:{}})).id
}

export class IndexWorkflow extends WorkflowEntrypoint<Env, Record<string, never>> {
  async run(_event: WorkflowEvent<Record<string, never>>, step: WorkflowStep) {
    if (!this.env.EVENTS || !this.env.VECTORS || !this.env.AI) return {queued:0, disabled:true}
    const jobs = await step.do('Collect changed grant IDs', policy, async () => {
      const pending: Job[] = await (await radar(this.env)).vectorJobs()
      if (pending.length > 1000 || !pending.every(validJob)) throw new Error('Invalid grant indexing plan')
      return [...new Map(pending.map(j => [j.id,j])).values()]
    })
    // At most 10 small messages per checkpoint, even with the longest version strings.
    for (let start = 0; start < jobs.length; start += perStep) {
      await step.do('Enqueue grant index group ' + start, policy, async () => {
        const group = jobs.slice(start, start+perStep)
        const messages: MessageSendRequest<Job[]>[] = []
        for (let i = 0; i < group.length; i += perMessage) {
          messages.push({body:group.slice(i,i+perMessage), contentType:'json'})
        }
        await this.env.EVENTS.sendBatch(messages)
        return messages.length
      })
    }
    return {queued: jobs.length, messages: Math.ceil(jobs.length/perMessage)}
  }
}

export async function consume(batch: MessageBatch<unknown>, env: Env): Promise<void> {
  // Process sequentially. Each message is acknowledged independently.
  for (const message of batch.messages) {
    const jobs = message.body
    if (!validBody(jobs)) {
      console.warn({event:'invalid_vector_jobs'})
      message.ack()
      continue
    }
    try {
      if (!env.AI || !env.VECTORS) throw new Error('Index bindings unavailable')
      const agent = await radar(env)
      // Exclude expired, updated or already-indexed records before spending AI capacity.
      const items = await agent.vectorItems(jobs)
      if (items.length) {
        await indexGrants(env,items)
        const written = new Set(items.map(g => g.id))
        await agent.vectorDone(jobs.filter(job => written.has(job.id)))
      }
      message.ack()
    } catch {
      // Unconfirmed versions remain eligible for the next scheduled sweep.
      const retry = message.attempts <= 3
      console.warn({event:retry?'vector_retry':'vector_deferred',attempt:message.attempts,count:jobs.length})
      if (retry) message.retry({delaySeconds:30 * 2 ** (message.attempts-1)})
      else message.ack()
    }
  }
}
