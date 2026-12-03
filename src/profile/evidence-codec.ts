import { comparisonIds, comparisons, isRecall, pairCount } from '../assessment/design.ts'
import { direction, findingKinds, maxActions, outcomeMargin, type EvidenceProfile, type Finding } from '../assessment/evidence.ts'
import { crc16Ccitt, decodeProfile, profileFragment } from './codec.ts'

const version = 0x20
const recallFlags: Record<EvidenceProfile['recall'], number> = { none: 0, 'earlier-visit': 1, 'same-session': 4 }
const checksumOffset = 1 + comparisonIds.length * 3
const bytesLength = checksumOffset + 2
const tokenLength = Math.ceil(bytesLength * 4 / 3)
const pattern = new RegExp(`^#p=([A-Za-z0-9_-]{${tokenLength}})$`)

function inRange(value: number, limit: number) {
  return Number.isInteger(value) && value >= 0 && value <= limit
}

function validFinding(finding: Finding, index: number) {
  if (!findingKinds.includes(finding.kind) || !inRange(finding.pairs, pairCount) ||
      finding.correct.length !== 2 || finding.actions.length !== 2) return false
  if (!finding.correct.every(value => inRange(value, comparisons[comparisonIds[index]].items * finding.pairs)) ||
      !finding.actions.every(value => inRange(value, maxActions * finding.pairs))) return false
  if (finding.pairs === 0) return finding.kind === 'untried'
  if (finding.pairs < pairCount) return finding.kind === 'partial'
  if (finding.kind === 'untried' || finding.kind === 'partial') return false
  const result = direction(finding.kind)
  if (!result) return true
  if (result.measure === 'outcome') {
    const items = comparisons[comparisonIds[index]].items
    return finding.correct[result.condition] >= Math.ceil(items * pairCount * 2 / 3) &&
      finding.correct[result.condition] - finding.correct[1 - result.condition] >= outcomeMargin(items)
  }
  if (finding.correct[0] !== finding.correct[1]) return false
  if (result.measure === 'actions') return finding.actions[1 - result.condition] - finding.actions[result.condition] >= 3
  return comparisons[comparisonIds[index]].time
}

function validProfile({ findings, recall, example }: EvidenceProfile) {
  return Object.hasOwn(recallFlags, recall) && typeof example === 'boolean' && findings.length === comparisonIds.length &&
    findings.every((finding, index) => validFinding(finding, index) && (recall !== 'none' || !isRecall(comparisonIds[index]) || finding.pairs === 0))
}

export function encodeEvidenceProfile(profile: EvidenceProfile): string {
  if (!validProfile(profile)) throw new RangeError('Invalid evidence profile')
  const bytes = new Uint8Array(bytesLength)
  const view = new DataView(bytes.buffer)
  bytes[0] = version | recallFlags[profile.recall] | (Number(profile.example) << 1)
  profile.findings.forEach(({ kind, pairs, correct, actions }, index) => {
    const offset = 1 + 3 * index
    const state = pairs < pairCount ? pairs : findingKinds.indexOf(kind) + 2
    const word = state | (correct[0] << 4) | (correct[1] << 9) | (actions[0] << 14) | (actions[1] << 18)
    bytes[offset] = word >>> 16
    bytes[offset + 1] = word >>> 8
    bytes[offset + 2] = word
  })
  view.setUint16(checksumOffset, crc16Ccitt(bytes.subarray(0, checksumOffset)))
  return '#p=' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function decodeEvidenceProfile(fragment: string): EvidenceProfile | null {
  if (fragment.length !== tokenLength + 3) return null
  const match = pattern.exec(fragment)
  if (!match) return null
  const bytes = Uint8Array.from(atob(match[1].replaceAll('-', '+').replaceAll('_', '/')), character => character.charCodeAt(0))
  const view = new DataView(bytes.buffer)
  if ((bytes[0] & 0xf8) !== version || view.getUint16(checksumOffset) !== crc16Ccitt(bytes.subarray(0, checksumOffset))) return null
  const result: EvidenceProfile = {
    recall: bytes[0] & 4 ? 'same-session' : bytes[0] & 1 ? 'earlier-visit' : 'none', example: Boolean(bytes[0] & 2),
    findings: comparisonIds.map((_, index) => {
      const offset = 1 + 3 * index
      const word = (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2]
      const state = word & 15
      return {
        kind: state === 0 ? 'untried' : state < pairCount ? 'partial' : findingKinds[state - 2],
        pairs: Math.min(state, pairCount), correct: [(word >>> 4) & 31, (word >>> 9) & 31], actions: [(word >>> 14) & 15, (word >>> 18) & 15],
      }
    }),
  }
  return validProfile(result) && encodeEvidenceProfile(result) === fragment ? result : null
}

export function decodeResultsLink(input: string) {
  const fragment = profileFragment(input)
  if (fragment === null) return null
  const evidence = decodeEvidenceProfile(fragment)
  if (evidence) return { format: 'evidence' as const, profile: evidence }
  const legacy = decodeProfile(fragment)
  if (legacy.ok) return { format: 'legacy' as const, profile: legacy.profile }
  return null
}
