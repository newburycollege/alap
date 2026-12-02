import { packs, type ConflictId, type ScoreEvidence, type Strategy } from '../data/packs.ts'
import { cues, modifierThresholds, personas } from '../data/scoring-model.ts'
import {
  cueIds, domainIds, mapCues, mapDomains, modifierIds, taskIds,
  type Bucket, type CueId, type DomainScore, type Flags, type ModifierId, type PackId,
  type PortableProfile, type TaskId,
} from './model.ts'

export interface CheckIn {
  packId: PackId
  flags: Flags
  choices: Partial<Record<TaskId, readonly string[]>>
  cues?: Partial<Record<CueId, Bucket>>
  highGlossUptake?: boolean
}

export const maximumPassiveWeight = 0.25

const compoundModifiers: Record<ConflictId, readonly ModifierId[]> = {
  'predictable-variety': ['TRANSITION-CUE', 'SPRINT-NOVELTY'],
  'chosen-sound': ['LOW-BABBLE'],
}

function roundScore(value: number): number {
  return Math.round(Math.max(0, Math.min(100, value)))
}

function selectedEvidence({ packId, choices, flags }: CheckIn) {
  return taskIds.flatMap(task => {
    return Array.from(new Set(choices[task] ?? [])).sort().flatMap(choice => {
      const available = packs[packId].scoring[task]
      if (!Object.hasOwn(available, choice)) {
        throw new RangeError(`Unrecognised scoring choice in ${task}`)
      }
      const evidence: ScoreEvidence = available[choice]
      return evidence.requiresAudio && flags.audioSkipped ? [] : [{ task, choice, evidence }]
    })
  })
}

export function confidenceRange({ score, confidence }: DomainScore): readonly [number, number] {
  const radius = Math.round(4 + 24 * (1 - confidence / 100))
  return [Math.max(0, score - radius), Math.min(100, score + radius)]
}

/** Produce the three display layers from the active scores and modifiers. */
export function describeProfile(profile: PortableProfile, sensationSeeking = false) {
  const { domains, flags, modifiers, packId } = profile
  const pack = packs[packId]
  const ranked = personas.map(persona => ({
    ...persona,
    distance: Math.hypot(...domains.map(({ score }, index) => score - persona.centroid[index])),
  })).sort((first, second) => first.distance - second.distance)
  const [first, second] = ranked
  const withStrategy = (persona: typeof first) => ({
    id: persona.id,
    title: persona.title,
    strategy: pack.playbooks.personas[persona.id],
  })

  const active = new Set(modifiers)
  const conflictIds: ConflictId[] = []
  if (active.has('TRANSITION-CUE') && active.has('SPRINT-NOVELTY')) conflictIds.push('predictable-variety')
  if (active.has('LOW-BABBLE') && sensationSeeking) conflictIds.push('chosen-sound')
  const conflicts = conflictIds.map(id => ({
    id,
    replaces: compoundModifiers[id],
    ...pack.playbooks.conflicts[id],
  }))
  const mediatedIds = new Set(conflicts.flatMap(conflict => conflict.replaces))
  const strategies = modifierIds.flatMap(id => {
    const strategy: Strategy | undefined = pack.playbooks.modifiers[id]
    return active.has(id) && strategy && !mediatedIds.has(id) ? [{ id, ...strategy }] : []
  })

  return {
    context: pack.context,
    persona: flags.personaHidden ? null : {
      primary: withStrategy(first),
      secondary: second.distance <= first.distance * 1.15 ? withStrategy(second) : null,
    },
    equaliser: mapDomains((id, index) => ({ id, ...domains[index], range: confidenceRange(domains[index]) })),
    strategies,
    conflicts,
  }
}

export function scoreCheckIn(input: CheckIn) {
  const { packId } = input
  const flags = { ...input.flags }
  const pack = packs[packId]
  const selections = selectedEvidence(input)
  const evidence = selections.map(selection => selection.evidence)
  const buckets = mapCues(id => {
    if (flags.atMode || !flags.telemetryOptIn || (flags.audioSkipped && id === 'TEL-03')) return 0
    const bucket = input.cues?.[id] ?? 0
    return bucket === 1 || bucket === 2 || bucket === 3 ? bucket : 0
  })
  const observations = cueIds.flatMap((id, index) => {
    const bucket = buckets[index]
    return bucket ? [{ id, bucket, ...cues[id] }] : []
  })
  const summary = mapDomains(id => {
    const signals = evidence.flatMap(signal => signal.domains?.[id] ?? [])
    const weight = signals.reduce((sum, signal) => sum + signal.weight, 0)
    const explicit = weight
      ? signals.reduce((sum, signal) => sum + signal.value * signal.weight, 0) / weight
      : 50
    const passive = observations.flatMap(({ bucket, domains }) => domains[id]?.[bucket - 1] ?? [])
    const passiveWeight = weight && passive.length && !signals.some(signal => signal.ergonomic) ? maximumPassiveWeight : 0
    const mean = passive.length ? passive.reduce((sum, value) => sum + value, 0) / passive.length : explicit
    const score = roundScore(explicit * (1 - passiveWeight) + mean * passiveWeight)

    // This describes evidence coverage and agreement within the activity, without a population norm.
    const divergence = weight
      ? Math.sqrt(signals.reduce((sum, signal) => sum + (signal.value - explicit) ** 2 * signal.weight, 0) / weight)
      : 0
    const disagreement = passiveWeight ? Math.abs(mean - explicit) * passiveWeight : 0
    const gate = flags.atMode ? 10 : 0
    const audio = flags.audioSkipped && (id === 'D3' || id === 'D5') ? 20 : 0
    const confidence = roundScore(28 + Math.min(weight, 10) * 6 - divergence - disagreement - gate - audio)

    return { domain: { score, confidence, calibrated: false }, hasEvidence: weight > 0, passiveWeight }
  })

  const modifiers = modifierIds.filter(id => {
    if (!pack.playbooks.modifiers[id]) return false
    if (evidence.some(signal => signal.modifiers?.includes(id))) return true
    if (evidence.some(signal => signal.excludes?.includes(id))) return false
    const thresholdReached = modifierThresholds[id].some(({ domain, atLeast, atMost }) => {
      const { domain: { score }, hasEvidence } = summary[domainIds.indexOf(domain)]
      return hasEvidence && score >= (atLeast ?? 0) && score <= (atMost ?? 100)
    })
    const glossCue = id === 'LEX-GLOSS' && flags.telemetryOptIn && !flags.atMode && input.highGlossUptake
    return thresholdReached || glossCue || observations.some(cue => cue.bucket === 3 && cue.strong === id)
  })

  const profile: PortableProfile = {
    packId, flags, modifiers, buckets,
    domains: mapDomains((_, index) => summary[index].domain),
  }

  return {
    profile,
    ...describeProfile(profile, evidence.some(signal => signal.sensationSeeking)),
    evidence: {
      choices: selections.map(({ task, choice, evidence }) => ({ task, choice, label: evidence.label })),
      observations: observations.map(({ id, bucket, label }) => ({ id, bucket, label })),
      passiveWeights: mapDomains((_, index) => summary[index].passiveWeight),
    },
  }
}
