import type { DomainPack } from '../data/packs.ts'
import { cueIds, packIds, taskIds, type Bucket, type CueId, type Flags, type PackId, type TaskId } from '../profile/model.ts'
import type { CheckIn } from '../profile/score.ts'

export const draftKey = 'alap.check-in.v1'
export type Answer = Record<string, string | string[]>
export type CueBuckets = Partial<Record<CueId, Bucket>>

export interface Session {
  version: 1
  id: string
  packId: PackId
  step: number
  panel?: number
  atMode: boolean
  telemetryOptIn: boolean
  allowStorage: boolean
  reduceMotion: boolean
  answers: Partial<Record<TaskId, Answer>>
  buckets: CueBuckets
}

export function value(answer: Answer, key: string, fallback = ''): string {
  const current = answer[key]
  return typeof current === 'string' ? current : fallback
}

export function list(answer: Answer, key: string): string[] {
  const current = answer[key]
  return Array.isArray(current) ? current : []
}

export function readDraft(): Session | null {
  try {
    const raw = localStorage.getItem(draftKey)
    if (!raw || raw.length > 30000) return null
    const draft = JSON.parse(raw) as Session
    if (draft.version !== 1 || typeof draft.id !== 'string' || !packIds.includes(draft.packId) ||
      !Number.isInteger(draft.step) || draft.step < 0 || draft.step >= taskIds.length ||
      (draft.panel !== undefined && (!Number.isInteger(draft.panel) || draft.panel < 0 || draft.panel > 2)) ||
      typeof draft.atMode !== 'boolean' || typeof draft.telemetryOptIn !== 'boolean' ||
      draft.allowStorage !== true || typeof draft.reduceMotion !== 'boolean' ||
      typeof draft.answers !== 'object' || !draft.answers ||
      typeof draft.buckets !== 'object' || !draft.buckets) return null
    for (const [id, answer] of Object.entries(draft.answers)) {
      if (!(taskIds as readonly string[]).includes(id) || !answer || typeof answer !== 'object' ||
        !Object.values(answer).every(item => typeof item === 'string' && item.length < 100 ||
          Array.isArray(item) && item.length < 30 && item.every(entry => typeof entry === 'string' && entry.length < 100))) return null
    }
    for (const [id, bucket] of Object.entries(draft.buckets)) {
      if (!(cueIds as readonly string[]).includes(id) || ![0, 1, 2, 3].includes(bucket)) return null
    }
    return draft
  } catch {
    return null
  }
}

export function saveDraft(session: Session): boolean {
  if (!session.allowStorage) return false
  try {
    localStorage.setItem(draftKey, JSON.stringify(session))
    return true
  } catch {
    return false
  }
}

export function removeDraft(id?: string): boolean {
  try {
    if (id === undefined || readDraft()?.id === id) localStorage.removeItem(draftKey)
    return true
  } catch {
    return false
  }
}

export function checkIn(session: Session, pack: DomainPack, buckets: CueBuckets): CheckIn {
  const picks: Partial<Record<TaskId, string[]>> = {}
  for (const id of taskIds) {
    const answer = session.answers[id] ?? {}
    const strategy = value(answer, 'strategy')
    const evidence = [strategy]
    if (id === 'M03' && value(answer, 'glossSupport') === 'yes') evidence.push('glosses')
    if (id === 'M04') evidence.push(...list(answer, 'slots'), value(answer, 'structure'))
    if (id === 'M06') {
      const skipped = value(answer, 'skip') === 'yes'
      if (!skipped && value(answer, 'played')) evidence.push(value(answer, 'rate', 'rate-100'))
      evidence.push(...list(answer, 'comfort'))
      if (!skipped && ['quiet', 'babble'].every(clip => list(answer, 'heard').includes(clip)) && value(answer, 'masking') === 'drop') evidence.push('masking-drop')
      if (skipped) evidence.push('visual')
    }
    if (id === 'M07' && value(answer, 'applied') === 'yes') {
      evidence.push(...list(answer, 'profileReading').slice(0, 3))
    }
    if (id === 'M08' && value(answer, 'gist')) evidence.push('reveal-' + value(answer, 'reveal', '70'))
    if (id === 'M09') {
      evidence.push('helps-' + value(answer, 'helps'), 'avoid-' + value(answer, 'avoid'), value(answer, 'rapport'))
    }
    picks[id] = evidence.filter(key => Object.hasOwn(pack.scoring[id], key))
  }
  const audio = session.answers.M06 ?? {}
  const flags: Flags = {
    atMode: session.atMode,
    audioSkipped: value(audio, 'skip') === 'yes' || (!value(audio, 'played') && !list(audio, 'heard').length),
    telemetryOptIn: session.telemetryOptIn,
    personaHidden: false,
  }
  return {
    packId: session.packId, flags, choices: picks, cues: buckets,
    highGlossUptake: list(session.answers.M03 ?? {}, 'glosses').length >= 3,
  }
}
