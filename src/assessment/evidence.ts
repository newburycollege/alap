import { comparisonIds, comparisons, pairCount, type ComparisonId, type Condition } from './design.ts'
import type { Round } from './rounds.ts'

export interface TrialResult {
  correct: number
  actions: number
  seconds: number | null
}

export const findingKinds = [
  'untried', 'partial', 'mixed', 'similar', 'low',
  'a-outcome', 'b-outcome', 'a-actions', 'b-actions', 'a-time', 'b-time',
] as const
export type FindingKind = typeof findingKinds[number]
export type FindingMeasure = 'outcome' | 'actions' | 'time'

export interface Finding {
  kind: FindingKind
  pairs: number
  correct: [number, number]
  actions: [number, number]
}

export interface EvidenceProfile {
  findings: Finding[]
  returned: boolean
  example: boolean
}

export const maxActions = 3
export const maxTimedSeconds = 600
export const outcomeMargin = (items: number) => Math.ceil(items * pairCount * .375)
export const noFinding = (): Finding => ({ kind: 'untried', pairs: 0, correct: [0, 0], actions: [0, 0] })

export function direction(kind: FindingKind): { condition: Condition; measure: FindingMeasure } | null {
  if (!kind.startsWith('a-') && !kind.startsWith('b-')) return null
  const condition = kind.startsWith('a-') ? 0 : 1
  const measure = kind.slice(2) as FindingMeasure
  return { condition, measure }
}

function repeated(differences: number[]): Condition | null {
  const positive = differences.filter(value => value > 0).length
  const negative = differences.filter(value => value < 0).length
  if (positive >= 3 && negative === 0) return 1
  if (negative >= 3 && positive === 0) return 0
  return null
}

export function compareTrials(id: ComparisonId, rounds: readonly Round[], results: readonly (TrialResult | null)[]): Finding {
  type Pair = [TrialResult?, TrialResult?]
  const grouped: Pair[] = Array.from({ length: pairCount }, () => [])
  rounds.forEach(({ id: comparison, pair, condition }, index) => {
    const result = results[index]
    if (comparison === id && result) grouped[pair][condition] = result
  })
  const paired = grouped.filter((pair): pair is [TrialResult, TrialResult] => Boolean(pair[0] && pair[1]))
  if (!paired.length) return noFinding()

  const correct: [number, number] = [0, 0]
  const actions: [number, number] = [0, 0]
  for (const [a, b] of paired) {
    correct[0] += a.correct
    correct[1] += b.correct
    actions[0] += a.actions
    actions[1] += b.actions
  }
  const summary = (kind: FindingKind): Finding => ({ kind, pairs: paired.length, correct, actions })
  // A finding needs all four matched forms. This also requires both presentation orders.
  if (paired.length < pairCount) return summary('partial')

  const items = comparisons[id].items
  const adequate = Math.ceil(items * pairCount * 2 / 3)
  if (Math.max(...correct) < adequate) return summary('low')

  const outcomes = paired.map(([a, b]) => b.correct - a.correct)
  const outcome = repeated(outcomes)
  if (outcome !== null && correct[outcome] - correct[1 - outcome] >= outcomeMargin(items)) {
    return summary(outcome === 0 ? 'a-outcome' : 'b-outcome')
  }
  if (outcomes.some(value => value !== 0)) return summary('mixed')

  const eligible = paired.map(([a]) => a.correct >= Math.ceil(items * .75))
  const actionDifferences = paired.map(([a, b], index) => eligible[index] ? a.actions - b.actions : 0)
  const work = repeated(actionDifferences)
  if (work !== null && paired.every(([a, b]) => work === 0 ? a.actions <= b.actions : b.actions <= a.actions)) {
    return summary(work === 0 ? 'a-actions' : 'b-actions')
  }

  if (comparisons[id].time && paired.every(([a, b]) => a.seconds !== null && b.seconds !== null)) {
    const timeDifferences = paired.map(([a, b], index) => {
      const first = a.seconds!
      const second = b.seconds!
      const difference = first - second
      const meaningful = Math.max(2, Math.min(first, second) * .25)
      return eligible[index] && Math.abs(difference) >= meaningful ? difference : 0
    })
    const time = repeated(timeDifferences)
    // Fewer seconds and extra actions in the same condition are a trade-off.
    if (time !== null && actionDifferences.every(value => time === 0 ? value <= 0 : value >= 0)) {
      return summary(time === 0 ? 'a-time' : 'b-time')
    }
    if (timeDifferences.some(value => value !== 0)) return summary('mixed')
  }
  return summary(actionDifferences.some(value => value !== 0) ? 'mixed' : 'similar')
}

export function buildEvidenceProfile(first: readonly Round[], firstResults: readonly (TrialResult | null)[],
  later: readonly Round[] = [], laterResults: readonly (TrialResult | null)[] = []): EvidenceProfile {
  const rounds = [...first, ...later]
  const results = [...first.map((_, index) => firstResults[index] ?? null), ...later.map((_, index) => laterResults[index] ?? null)]
  return { findings: comparisonIds.map(id => compareTrials(id, rounds, results)), returned: later.length > 0, example: false }
}
