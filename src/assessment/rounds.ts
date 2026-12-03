import { firstComparisons, pairCount, returnComparisons, retentionSources, type ComparisonId, type Condition, type Phase } from './design.ts'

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

export function buildRounds(seed: number, phase: Phase): Round[] {
  if (phase === 'return') {
    const original = buildRounds(seed, 'first')
    return returnComparisons.flatMap(id => {
      const source = retentionSources[id]
      return original.filter(round => round.id === source).reverse().map(round => ({
        ...round, id, optionSeed: (round.optionSeed ^ 0x9e3779b9) >>> 0,
      }))
    })
  }
  const random = seededRandom(seed)
  return firstComparisons.flatMap(id => {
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
}
