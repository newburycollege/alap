import { comparisonIds, comparisons } from '../assessment/design.ts'
import { compareTrials, type TrialResult } from '../assessment/evidence.ts'
import { buildRounds } from '../assessment/rounds.ts'

export function exampleProfile() {
  const rounds = [...buildRounds(23456, 'first'), ...buildRounds(23456, 'return')]
  const results = rounds.map(({ id, condition, pair }): TrialResult | null => {
    if (id === 'word-recall' && pair === 2) return null
    const items = comparisons[id].items
    if (id === 'sound' || id === 'switching') {
      return { correct: items - (condition === 1 && pair !== 3 ? 2 : 0), actions: condition, seconds: null }
    }
    if (id === 'checklist' || id === 'words' || id === 'rule-recall') {
      return { correct: items - (condition === 0 && pair !== 3 ? 2 : 0), actions: 1 - condition, seconds: null }
    }
    if (id === 'pace' || id === 'background' || id === 'rules') return { correct: items, actions: 1 - condition, seconds: null }
    return { correct: items, actions: id === 'steps' && pair % 2 === condition ? 1 : 0, seconds: null }
  })
  return { example: true, returned: true, findings: comparisonIds.map(id => compareTrials(id, rounds, results)) }
}
