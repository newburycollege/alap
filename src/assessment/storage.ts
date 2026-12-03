import { comparisons, type Phase } from './design.ts'
import { maxActions, maxTimedSeconds, type TrialResult } from './evidence.ts'
import { buildRounds } from './rounds.ts'
import { getCard } from './stimuli.ts'

export const draftKey = 'alap.assessment.v2.draft'
export const followupKey = 'alap.assessment.v2.return'
export const returnDelay = 24 * 60 * 60 * 1000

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

export interface Session {
  version: 2
  seed: number
  phase: Phase
  timing: boolean
  keepDisplay: boolean
  readyAt: number | null
  first: (TrialResult | null)[]
  later: (TrialResult | null)[]
  progress: Progress | null
}

type StorageKey = typeof draftKey | typeof followupKey
const finiteInteger = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max

export function pendingResults(session: Session) {
  return session.phase === 'first' ? session.first : session.later
}

function validTrial(value: TrialResult | null, items: number, allowTime: boolean) {
  return value === null || Boolean(value && finiteInteger(value.correct, items) && finiteInteger(value.actions, maxActions) &&
    (value.seconds === null || (allowTime && finiteInteger(value.seconds, maxTimedSeconds))))
}

function validSession(session: Session, key: StorageKey): boolean {
  if (!session || session.version !== 2 || !finiteInteger(session.seed, 0xffffffff) ||
      (session.phase !== 'first' && session.phase !== 'return') || typeof session.timing !== 'boolean' ||
      typeof session.keepDisplay !== 'boolean' || !Array.isArray(session.first) || !Array.isArray(session.later)) return false
  if (session.phase === 'first' && (key !== draftKey || session.readyAt !== null || session.later.length !== 0)) return false
  if (session.phase === 'return' && (!finiteInteger(session.readyAt, 8.64e15) || session.readyAt < returnDelay)) return false
  const first = buildRounds(session.seed, 'first')
  const later = key === followupKey ? buildRounds(session.seed, 'return') : []
  if (key === followupKey && session.first.length !== first.length) return false
  for (const [plan, results] of [[first, session.first], [later, session.later]] as const) {
    if (results.length > plan.length || !results.every((result, index) => {
      const comparison = comparisons[plan[index].id]
      return validTrial(result, comparison.items, session.timing && comparison.time)
    })) return false
  }
  const progress = session.progress
  if (progress === null) return true
  const round = (key === followupKey ? later : first)[pendingResults(session).length]
  if (!progress || !round) return false
  const card = getCard(round)
  return [progress.ready, progress.heard, progress.readInstead, progress.interrupted, progress.adapted].every(value => typeof value === 'boolean') &&
    Array.isArray(progress.answers) && progress.answers.length === card.questions.length &&
    progress.answers.every((answer, index) => answer === null || finiteInteger(answer, card.questions[index].options.length - 1)) &&
    finiteInteger(progress.question, card.questions.length - 1) && finiteInteger(progress.studyPage, Math.max(0, (card.study?.length ?? 1) - 1)) &&
    [progress.references, progress.changes, progress.plays].every(value => finiteInteger(value, maxActions + 1))
}

export function readSession(key: StorageKey): Session | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw || raw.length > 18000) return null
    const value = JSON.parse(raw) as Session
    return validSession(value, key) ? value : null
  } catch {
    return null
  }
}

export function writeSession(key: StorageKey, session: Session): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(session))
    return true
  } catch {
    return false
  }
}

export function removeSession(key: StorageKey, seed: number): boolean {
  if (readSession(key)?.seed !== seed) return false
  try {
    localStorage.removeItem(key)
    return true
  } catch {
    return false
  }
}
