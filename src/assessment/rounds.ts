import { isRecall, pairCount, practiceComparisons, recallComparisons, recallSources, type ComparisonId, type Condition } from './design.ts'
import type { TrialResult } from './evidence.ts'

export interface Round {
  id: ComparisonId
  pair: number
  form: number
  condition: Condition
  optionSeed: number
}

export function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let next = Math.imul(state ^ (state >>> 15), state | 1)
    next ^= next + Math.imul(next ^ (next >>> 7), next | 61)
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1))
    const item = copy[index]
    copy[index] = copy[swap]
    copy[swap] = item
  }
  return copy
}

export function buildRounds(seed: number, recallOrder: 'same-session' | 'earlier-visit' = 'same-session'): Round[] {
  const random = seededRandom(seed)
  const practice = practiceComparisons.flatMap(id => {
    const order = shuffle([0, 1, 2, 3], random)
    return Array.from({ length: pairCount }, (_, pair) => {
      // The four combinations balance first condition and form assignment independently.
      const cell = order[pair]
      const first = (cell % 2) as Condition
      const assigned = cell >= 2 ? 1 : 0
      return [first, (1 - first) as Condition].map(condition => ({
        id, pair, condition, form: pair * 2 + (condition ^ assigned), optionSeed: Math.floor(random() * 2 ** 32),
      }))
    }).flat()
  })
  const recall = recallComparisons.flatMap(id => {
    const trained = practice.filter(round => round.id === recallSources[id])
    // Keep the pair order for similar gaps between study and recall, reversing the cards in each pair.
    const ordered = recallOrder === 'earlier-visit' ? trained.reverse() : trained.map((_, index) => trained[index ^ 1])
    return ordered.map(round => ({ ...round, id, optionSeed: (round.optionSeed ^ 0x9e3779b9) >>> 0 }))
  })
  return [...practice, ...recall]
}

export function canPresentRound(plan: readonly Round[], results: readonly (TrialResult | null)[], index: number) {
  const { id, pair } = plan[index]
  if (!isRecall(id)) return true

  const source = recallSources[id]
  const start = plan.findIndex(round => round.id === source)
  const end = start + pairCount * 2
  const learned = plan.slice(start, end).every((round, offset) => round.pair !== pair || Boolean(results[start + offset]))
  const recallStart = plan.findIndex(round => round.id === id)
  const intervening = results.slice(end, recallStart).filter(result => result !== null)
  return learned && intervening.length >= 2
}
