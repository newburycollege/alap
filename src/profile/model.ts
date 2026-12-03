export const packIds = ['core-adult', 'sla-core'] as const
export type PackId = typeof packIds[number]

export const domainIds = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7'] as const
export type DomainId = typeof domainIds[number]
export type Seven<T> = readonly [T, T, T, T, T, T, T]

export const taskIds = ['M01', 'M02', 'M03', 'M04', 'M05', 'M06', 'M07', 'M08', 'M09', 'M10'] as const
export type TaskId = typeof taskIds[number]

export const modifierIds = [
  'PRE-PLAN', 'LOW-BABBLE', 'PACE-0.85', 'TYPO-AIR', 'SAFE-REHEARSE',
  'FEEDBACK-WARM', 'CHUNK-4', 'TRANSITION-CUE', 'SPRINT-NOVELTY', 'LEX-GLOSS',
] as const
export type ModifierId = typeof modifierIds[number]

export const cueIds = ['TEL-01', 'TEL-02', 'TEL-03', 'TEL-04', 'TEL-05', 'TEL-06', 'TEL-07', 'TEL-08'] as const
export type CueId = typeof cueIds[number]
export type Bucket = 0 | 1 | 2 | 3
export type Eight<T> = readonly [T, T, T, T, T, T, T, T]
export const emptyBuckets: Eight<Bucket> = [0, 0, 0, 0, 0, 0, 0, 0]

export const flagKeys = ['atMode', 'audioSkipped', 'telemetryOptIn', 'personaHidden'] as const
export type Flags = Record<typeof flagKeys[number], boolean>

export interface DomainScore {
  score: number
  confidence: number
  calibrated: boolean
}

export interface PortableProfile {
  packId: PackId
  domains: Seven<DomainScore>
  modifiers: readonly ModifierId[]
  flags: Flags
  buckets: Eight<Bucket>
}

interface Domain {
  name: string
  lower: string
  upper: string
}

export const domains: Record<DomainId, Domain> = {
  D1: { name: 'Finding patterns', lower: 'Try it first', upper: 'See the steps first' },
  D2: { name: 'New information', lower: 'A few things at once', upper: 'One thing at a time' },
  D3: { name: 'Reading and listening', lower: 'Read at full pace', upper: 'Change the speed or format' },
  D4: { name: 'Staying focused', lower: 'Short, varied bursts', upper: 'Longer, steady stretches' },
  D5: { name: 'Where you learn', lower: 'Some activity around me', upper: 'Quiet, gentle lighting' },
  D6: { name: 'Speaking and getting help', lower: 'Talk it through on the spot', upper: 'Time to think first' },
  D7: { name: 'Study plans', lower: 'Make my own plan', upper: 'Use prompts and a plan' },
}

export function mapDomains<T>(map: (id: DomainId, index: number) => T): Seven<T> {
  return domainIds.map(map) as unknown as Seven<T>
}

export function mapCues<T>(map: (id: CueId, index: number) => T): Eight<T> {
  return cueIds.map(map) as unknown as Eight<T>
}
