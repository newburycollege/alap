import type { Bucket, CueId, TaskId } from '../profile/model.ts'
import type { CueBuckets } from './session.ts'

export type CueEvent = 'revision' | 'replay' | 'slow' | 'transcript' | 'layout' | 'rule' | 'pause' | 'recovery' | 'reveal' | 'gloss'

function band(amount: number): Bucket {
  return amount >= 3 ? 3 : amount === 2 ? 2 : amount > 0 ? 1 : 0
}

function median(values: readonly number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((first, second) => first - second)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export class LocalCues {
  private readonly counts: Partial<Record<CueEvent, number>> = {}
  private readonly latencies: Partial<Record<TaskId, number>> = {}
  private readonly visits: Partial<Record<TaskId, { duration: number; accuracy: number | null }>> = {}
  private started: number | null = null

  constructor(private readonly enabled: boolean, private readonly prior: CueBuckets = {}) {}

  enter() {
    if (this.enabled) this.started = performance.now()
  }

  interrupt() {
    this.started = null
  }

  action(task: TaskId) {
    if (!this.enabled || this.started === null || this.latencies[task] !== undefined) return
    this.latencies[task] = Math.max(250, performance.now() - this.started)
  }

  commit(task: TaskId, accuracy: number | null) {
    if (!this.enabled || this.started === null) return
    const duration = Math.max(1000, performance.now() - this.started)
    this.visits[task] = { duration, accuracy }
  }

  record(event: CueEvent, amount = 1) {
    if (!this.enabled) return false
    this.counts[event] = event === 'layout' ? amount : (this.counts[event] ?? 0) + amount
    return true
  }

  buckets(): CueBuckets {
    if (!this.enabled) return {}
    const count = (event: CueEvent) => this.counts[event] ?? 0
    const baseline = median((['M01', 'M02'] as const).flatMap(id => this.latencies[id] ?? []))
    const complex = median((['M03', 'M05', 'M10'] as const).flatMap(id => this.latencies[id] ?? []))
    const ratio = baseline && complex ? complex / baseline : 0
    const early = (['M02', 'M03', 'M04'] as const).flatMap(id => this.visits[id] ?? [])
    const late = (['M08', 'M09', 'M10'] as const).flatMap(id => this.visits[id] ?? [])
    const pace = early.length >= 2 && late.length >= 2
      ? median(late.map(item => item.duration)) / median(early.map(item => item.duration)) : 0
    const earlyAccuracy = early.flatMap(item => item.accuracy ?? [])
    const lateAccuracy = late.flatMap(item => item.accuracy ?? [])
    const drop = earlyAccuracy.length >= 2 && lateAccuracy.length >= 2
      ? median(earlyAccuracy) - median(lateAccuracy) : 0
    const drift = pace >= 2.5 || drop >= .35 ? 3 : pace >= 1.8 || drop >= .2 ? 2 : pace >= 1.4 || drop >= .1 ? 1 : 0
    const buckets: Record<CueId, Bucket> = {
      'TEL-01': band(ratio >= 3 ? 3 : ratio >= 2 ? 2 : ratio >= 1.5 ? 1 : 0),
      'TEL-02': band(count('revision')),
      'TEL-03': count('replay') >= 3 ? 3 : band(Math.min(2, count('replay') + count('slow') + count('transcript'))),
      'TEL-04': band(count('layout')),
      'TEL-05': band(count('rule')),
      'TEL-06': drift,
      'TEL-07': band(count('pause') + count('recovery')),
      'TEL-08': band(Math.max(count('reveal'), count('gloss'))),
    }
    for (const id of Object.keys(buckets) as CueId[]) {
      buckets[id] = Math.max(buckets[id], this.prior[id] ?? 0) as Bucket
    }
    return buckets
  }
}
