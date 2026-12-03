import {
  emptyBuckets, flagKeys, mapCues, mapDomains, modifierIds, packIds,
  type Bucket, type Flags, type PortableProfile,
} from './model.ts'

export const schemaVersion = 1
export const profileBytes = 21
const checksumOffset = 19
const fragmentPattern = /^#p=([A-Za-z0-9_-]{28})$/

export type DecodeResult =
  | { ok: true; profile: PortableProfile }
  | { ok: false; reason: 'format' | 'checksum' | 'schema' | 'data' }

export function crc16Ccitt(bytes: Uint8Array): number {
  let crc = 0xffff
  for (const byte of bytes) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit++) {
      crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff
    }
  }
  return crc
}

function inRange(value: number, max: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= max
}

export function encodeProfile(profile: PortableProfile): string {
  const { packId, domains, modifiers, flags, buckets } = profile
  const pack = packIds.indexOf(packId)
  if (pack === -1 || domains.length !== 7 || buckets.length !== 8 ||
      !Array.from(domains).every(domain => domain && inRange(domain.score, 100) &&
        inRange(domain.confidence, 100) && typeof domain.calibrated === 'boolean') ||
      !Array.from(buckets).every(bucket => inRange(bucket, 3)) ||
      !flagKeys.every(key => typeof flags[key] === 'boolean') ||
      !modifiers.every(id => modifierIds.includes(id))) {
    throw new RangeError('Invalid portable profile')
  }

  const bytes = new Uint8Array(profileBytes)
  const view = new DataView(bytes.buffer)
  bytes[0] = (schemaVersion << 4) | pack
  domains.forEach(({ score, confidence, calibrated }, index) => {
    bytes[1 + index] = score | (calibrated ? 0x80 : 0)
    bytes[8 + index] = confidence
  })
  let settings = 0
  modifierIds.forEach((id, index) => { if (modifiers.includes(id)) settings |= 1 << index })
  flagKeys.forEach((key, index) => { if (flags[key]) settings |= 1 << (10 + index) })
  view.setUint16(15, settings)

  const portableBuckets = flags.telemetryOptIn && !flags.atMode ? buckets : emptyBuckets
  view.setUint16(17, portableBuckets.reduce<number>((word, bucket, index) => word | (bucket << (2 * index)), 0))
  view.setUint16(checksumOffset, crc16Ccitt(bytes.subarray(0, checksumOffset)))

  return '#p=' + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_')
}

export function decodeProfile(fragment: string): DecodeResult {
  // A length check also rejects a trailing newline, which JavaScript's dollar anchor permits.
  const match = fragment.length === 31 ? fragmentPattern.exec(fragment) : null
  if (!match) return { ok: false, reason: 'format' }

  const bytes = Uint8Array.from(atob(match[1].replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0))
  if (bytes.length !== profileBytes) return { ok: false, reason: 'format' }
  const view = new DataView(bytes.buffer)
  if (view.getUint16(checksumOffset) !== crc16Ccitt(bytes.subarray(0, checksumOffset))) {
    return { ok: false, reason: 'checksum' }
  }
  const packId = packIds[bytes[0] & 0x0f]
  if (bytes[0] >>> 4 !== schemaVersion || packId === undefined) {
    return { ok: false, reason: 'schema' }
  }

  const settings = view.getUint16(15)
  const bucketWord = view.getUint16(17)
  const enabled = (bit: number) => (settings & (1 << bit)) !== 0
  const flags: Flags = {
    atMode: enabled(10),
    audioSkipped: enabled(11),
    telemetryOptIn: enabled(12),
    personaHidden: enabled(13),
  }
  const domains = mapDomains((_, index) => ({
    score: bytes[1 + index] & 0x7f,
    calibrated: (bytes[1 + index] & 0x80) !== 0,
    confidence: bytes[8 + index],
  }))

  if ((settings & 0xc000) !== 0 || domains.some(({ score, confidence }) => score > 100 || confidence > 100) ||
      (bucketWord !== 0 && (flags.atMode || !flags.telemetryOptIn))) {
    return { ok: false, reason: 'data' }
  }
  return {
    ok: true,
    profile: {
      packId, domains, flags,
      modifiers: modifierIds.filter((_, index) => enabled(index)),
      buckets: mapCues((_, index) => ((bucketWord >>> (2 * index)) & 3) as Bucket),
    },
  }
}

export function profileFragment(text: string): string | null {
  if (text.length > 2048) return null
  const input = text.trim()
  if (input.startsWith('#')) return input
  try {
    const url = new URL(input)
    if ((url.protocol === 'https:' || url.protocol === 'http:') &&
        !url.search && !url.username && !url.password) {
      return url.hash
    }
  } catch {
    // A pasted value is untrusted text and is never used for navigation.
  }
  return null
}

export function decodeProfileLink(text: string): DecodeResult {
  return decodeProfile(profileFragment(text) ?? '')
}
