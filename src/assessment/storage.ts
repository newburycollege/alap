import { comparisons, pairCount, practiceComparisons } from './design.ts'
import { buildEvidenceProfile, maxActions, maxTimedSeconds, type TrialResult } from './evidence.ts'
import { buildRounds, type Round } from './rounds.ts'
import { getCard } from './stimuli.ts'

// Keep the existing storage address so earlier drafts can resume in place.
export const draftKey = 'alap.assessment.v2.draft'
const earlierVisitKey = 'alap.assessment.v2.return'
const practiceCards = practiceComparisons.length * pairCount * 2

export interface Progress {
  ready: boolean
  question: number
  answers: (number | null)[]
  studyPage: number
  references: number
  changes: number
  plays: number
  heard: boolean
  readInstead: boolean
  interrupted: boolean
  adapted: boolean
}

interface SavedSettings {
  seed: number
  timing: boolean
  keepDisplay: boolean
}

export interface Session extends SavedSettings {
  version: 3
  results: (TrialResult | null)[]
  progress: Progress | null
}

interface EarlierSession extends SavedSettings {
  version: 2
  phase: 'first' | 'return'
  first: (TrialResult | null)[]
  later: (TrialResult | null)[]
  progress: Progress | null
}

const finiteInteger = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max

function validSettings(settings: SavedSettings) {
  return finiteInteger(settings.seed, 0xffffffff) && typeof settings.timing === 'boolean' && typeof settings.keepDisplay === 'boolean'
}

function validResults(plan: readonly Round[], results: (TrialResult | null)[], timing: boolean) {
  return Array.isArray(results) && results.length <= plan.length && results.every((value, index) => {
    const comparison = comparisons[plan[index].id]
    return value === null || Boolean(value && finiteInteger(value.correct, comparison.items) && finiteInteger(value.actions, maxActions) &&
      (value.seconds === null || (timing && comparison.time && finiteInteger(value.seconds, maxTimedSeconds))))
  })
}

function validProgress(progress: Progress | null, round: Round | undefined) {
  if (progress === null) return true
  if (!progress || !round) return false
  const card = getCard(round)
  return [progress.ready, progress.heard, progress.readInstead, progress.interrupted, progress.adapted].every(value => typeof value === 'boolean') &&
    Array.isArray(progress.answers) && progress.answers.length === card.questions.length &&
    progress.answers.every((answer, index) => answer === null || finiteInteger(answer, card.questions[index].options.length - 1)) &&
    finiteInteger(progress.question, card.questions.length - 1) && finiteInteger(progress.studyPage, Math.max(0, (card.study?.length ?? 1) - 1)) &&
    [progress.references, progress.changes, progress.plays].every(value => finiteInteger(value, maxActions + 1))
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw && raw.length <= 18000 ? JSON.parse(raw) as T : null
  } catch {
    return null
  }
}

export function readSession(): Session | null {
  const value = read<Session | EarlierSession>(draftKey)
  if (!value || !validSettings(value)) return null
  const plan = buildRounds(value.seed)
  if (value.version === 3) {
    return validResults(plan, value.results, value.timing) && validProgress(value.progress, plan[value.results.length]) ? value : null
  }
  if (value.version !== 2 || value.phase !== 'first' || !validResults(plan.slice(0, practiceCards), value.first, value.timing) ||
      !validProgress(value.progress, plan.slice(0, practiceCards)[value.first.length])) return null
  return { version: 3, seed: value.seed, timing: value.timing, keepDisplay: value.keepDisplay, results: value.first, progress: value.progress }
}

export function readEarlierVisit() {
  const value = read<EarlierSession>(earlierVisitKey)
  if (!value || value.version !== 2 || value.phase !== 'return' || !validSettings(value)) return null
  const plan = buildRounds(value.seed, 'earlier-visit')
  if (!validResults(plan.slice(0, practiceCards), value.first, value.timing) || value.first.length !== practiceCards ||
      !validResults(plan.slice(practiceCards), value.later, value.timing)) return null
  return buildEvidenceProfile(plan, [...value.first, ...value.later], value.later.length ? 'earlier-visit' : 'none')
}

export function writeSession(session: Session): boolean {
  try {
    localStorage.setItem(draftKey, JSON.stringify(session))
    return true
  } catch {
    return false
  }
}

function remove(key: string): boolean {
  try {
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}

export function removeSession(seed: number): boolean {
  return readSession()?.seed === seed && remove(draftKey)
}

export function removeEarlierVisit(): boolean {
  return remove(earlierVisitKey)
}
