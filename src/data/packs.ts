import coreAdult from './packs/core-adult.json' with { type: 'json' }
import slaCore from './packs/sla-core.json' with { type: 'json' }
import type { DomainId, ModifierId, PackId, TaskId } from '../profile/model.ts'

interface Option {
  id: string
  label: string
  glyph?: string
}

interface Task {
  title: string
  instructions: string
  why: string
}

interface GistCheck {
  script: string
  gist: readonly Option[]
  answer: string
}

interface Preset<T> extends Option {
  value: T
}

export type TaskContent = {
  M01: {
    comparisonLabels: readonly string[]
    rows: readonly { id: string; label: string; first: string; second: string; firstGlyph: string; secondGlyph: string; differs: boolean }[]
    strategies: readonly Option[]
  }
  M02: {
    rounds: readonly { options: readonly Option[]; answer: string; hint: string }[]
    strategies: readonly Option[]
  }
  M03: {
    passage: readonly { before: string; gap: string; after: string; answer: string }[]
    bank: readonly Option[]
    glosses: Readonly<Record<string, string>>
    strategies: readonly Option[]
  }
  M04: {
    slots: readonly string[]
    tiles: readonly Option[]
    structure: Option
  }
  M05: {
    rounds: readonly { prompts: readonly Option[]; meanings: readonly Option[]; pairs: Readonly<Record<string, string>> }[]
    strategies: readonly Option[]
  }
  M06: {
    headphoneCheck: string
    speeds: readonly Preset<number>[]
    speed: GistCheck & { file: string }
    acoustics: {
      script: string
      clips: readonly { id: string; label: string; file: string }[]
      choices: readonly Option[]
    }
    visual: GistCheck
  }
  M07: {
    reading: string
    presets: {
      spacing: readonly Preset<number>[]
      surface: readonly Preset<string>[]
      width: readonly Preset<number>[]
      typeface: readonly Preset<string>[]
    }
  }
  M08: {
    revealSteps: readonly number[]
    passage: readonly { text: string; revealAt?: number; gloss?: string }[]
    gist: readonly Option[]
    answer: string
    reactions: readonly Option[]
  }
  M09: {
    slip: string
    previews: readonly { id: string; label: string; message: string }[]
    qualifier: Option
  }
  M10: {
    sentences: readonly (readonly { id: string; text: string; slip: boolean; explanation?: string }[])[]
    habits: readonly Option[]
    readAloudFile: string
    readAloudScript: string
  }
}

export interface ScoreEvidence {
  label: string
  domains?: Partial<Record<DomainId, { value: number; weight: number; ergonomic?: boolean }>>
  modifiers?: readonly ModifierId[]
  excludes?: readonly ModifierId[]
  sensationSeeking?: boolean
  requiresAudio?: boolean
}

export interface Strategy {
  title: string
  personal: string
  tutor: string
  avoid: string
}

export type PersonaId = 'systems' | 'explorer' | 'rhythmic' | 'acoustic' | 'deep-dive' | 'dynamic'
export type ConflictId = 'predictable-variety' | 'chosen-sound'

export interface DomainPack {
  schemaVersion: number
  id: PackId
  context: string
  language: string
  tasks: { [Id in TaskId]: Task & TaskContent[Id] }
  scoring: Readonly<Record<TaskId, Readonly<Record<string, ScoreEvidence>>>>
  playbooks: {
    personas: Readonly<Record<PersonaId, string>>
    modifiers: Readonly<Partial<Record<ModifierId, Strategy>>>
    conflicts: Readonly<Record<ConflictId, Strategy>>
  }
}

export const packs: Readonly<Record<PackId, DomainPack>> = {
  'core-adult': coreAdult as DomainPack,
  'sla-core': slaCore as DomainPack,
}
