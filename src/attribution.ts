import { sourceKey } from './logic.ts'

type Stage = 'activated' | 'monitor_limit' | 'solo_interest' | 'first_checkout' | 'first_entitlement'

// One conversion per stage and workspace. Keep a single channel name, never an arbitrary URL.
export function claimStage(storage: DurableObjectStorage, stage: Stage, incoming: unknown) {
  return storage.transaction(async tx => {
    if (await tx.get(stage)) return null
    const saved = await tx.get('acquisition_source')
    const source = sourceKey(saved ?? incoming)
    if (!saved) await tx.put('acquisition_source', source)
    await tx.put(stage, Date.now())
    return stage + '_' + source
  })
}
