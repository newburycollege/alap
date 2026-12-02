import type { PersonaId } from './packs.ts'
import type { CueId, DomainId, ModifierId, Seven } from '../profile/model.ts'

interface Persona {
  id: PersonaId
  title: string
  centroid: Seven<number>
}

export const personas: readonly Persona[] = [
  { id: 'systems', title: 'Systems Architect', centroid: [86, 55, 44, 82, 55, 70, 49] },
  { id: 'explorer', title: 'Pattern Explorer', centroid: [19, 34, 42, 22, 43, 28, 32] },
  { id: 'rhythmic', title: 'Rhythmic Builder', centroid: [69, 87, 59, 55, 57, 57, 87] },
  { id: 'acoustic', title: 'Acoustic Navigator', centroid: [48, 50, 91, 49, 61, 37, 53] },
  { id: 'deep-dive', title: 'Deep-Dive Specialist', centroid: [61, 50, 56, 91, 88, 83, 52] },
  { id: 'dynamic', title: 'Dynamic Catalyst', centroid: [53, 58, 48, 50, 47, 79, 80] },
]

interface CueRule {
  label: string
  domains: Partial<Record<DomainId, readonly [number, number, number]>>
  strong?: ModifierId
}

export const cues: Record<CueId, CueRule> = {
  'TEL-01': { label: 'Complex activities took longer than simpler activities in this check-in', domains: { D2: [58, 71, 84] }, strong: 'CHUNK-4' },
  'TEL-02': { label: 'Choices were revised before continuing', domains: { D2: [55, 66, 76], D7: [54, 61, 70] } },
  'TEL-03': { label: 'Audio was replayed, slowed or followed with text', domains: { D3: [59, 72, 86] }, strong: 'PACE-0.85' },
  'TEL-04': { label: 'Reading settings were changed', domains: {} },
  'TEL-05': { label: 'Rule hints were opened before trying examples', domains: { D1: [57, 70, 85] } },
  'TEL-06': { label: 'Pace or accuracy changed towards the end of this check-in', domains: { D4: [44, 34, 24] }, strong: 'SPRINT-NOVELTY' },
  'TEL-07': { label: 'Pauses or transitions were used during the check-in', domains: { D7: [55, 62, 70] } },
  'TEL-08': { label: 'Extra context was revealed, adjusted or read through glosses', domains: { D1: [55, 66, 77], D6: [55, 62, 69] } },
}

interface ModifierThreshold {
  domain: DomainId
  atLeast?: number
  atMost?: number
}

export const modifierThresholds: Record<ModifierId, readonly ModifierThreshold[]> = {
  'PRE-PLAN': [{ domain: 'D1', atLeast: 70 }, { domain: 'D6', atLeast: 65 }],
  'LOW-BABBLE': [{ domain: 'D5', atLeast: 65 }],
  'PACE-0.85': [{ domain: 'D3', atLeast: 65 }],
  'TYPO-AIR': [{ domain: 'D3', atLeast: 65 }],
  'SAFE-REHEARSE': [{ domain: 'D6', atLeast: 70 }],
  'FEEDBACK-WARM': [{ domain: 'D6', atLeast: 65 }],
  'CHUNK-4': [{ domain: 'D2', atLeast: 70 }],
  'TRANSITION-CUE': [{ domain: 'D4', atLeast: 75 }],
  'SPRINT-NOVELTY': [{ domain: 'D4', atMost: 30 }],
  'LEX-GLOSS': [{ domain: 'D2', atLeast: 60 }],
}
