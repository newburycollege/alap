import assert from 'node:assert/strict'
import test from 'node:test'
import { packs } from '../src/data/packs.ts'
import { crc16Ccitt, decodeProfile, decodeProfileLink, encodeProfile } from '../src/profile/codec.ts'
import { cueIds, domainIds, emptyBuckets, flagKeys, modifierIds, packIds, taskIds } from '../src/profile/model.ts'
import { createQrGraphic, maximumQrVersion, quietZone } from '../src/profile/qr.ts'
import { describeProfile, maximumPassiveWeight, scoreCheckIn } from '../src/profile/score.ts'

const flags = { atMode: false, audioSkipped: false, telemetryOptIn: false, personaHidden: false }
const fullCues = Object.fromEntries(cueIds.map(id => [id, 3]))
const choices = {
  M01: ['piece'],
  M02: ['explicit'],
  M03: ['one-gap'],
  M04: ['structure', 'example', 'sprint', 'reset'],
  M05: ['example'],
  M06: ['rate-085', 'quiet'],
  M07: ['spacing-150', 'surface-cream', 'width-68'],
  M08: ['reveal-95', 'hint'],
  M09: ['helps-private', 'avoid-public'],
  M10: ['checklist'],
}
const sample = { packId: 'core-adult', flags, choices }

function random(seed) {
  let state = seed
  return max => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor(state / 2 ** 32 * (max + 1))
  }
}

const bytesFrom = fragment => Buffer.from(fragment.slice(3), 'base64url')
const fragmentFrom = bytes => '#p=' + bytes.toString('base64url')

test('1,000 seeded profiles round-trip through the exact 21-byte format', () => {
  const pick = random(123456789)
  for (let trial = 0; trial < 1000; trial++) {
    const profile = {
      packId: packIds[pick(1)],
      domains: domainIds.map(() => ({ score: pick(100), confidence: pick(100), calibrated: Boolean(pick(1)) })),
      flags: Object.fromEntries(flagKeys.map(key => [key, Boolean(pick(1))])),
      modifiers: modifierIds.filter(() => pick(1)),
      buckets: cueIds.map(() => pick(3)),
    }
    const fragment = encodeProfile(profile)
    assert.match(fragment, /^#p=[A-Za-z0-9_-]{28}$/)
    const bytes = bytesFrom(fragment)
    assert.equal(bytes.length, 21)

    const buckets = !profile.flags.telemetryOptIn || profile.flags.atMode ? emptyBuckets : profile.buckets
    assert.deepEqual(decodeProfile(fragment), { ok: true, profile: { ...profile, buckets } })

    const index = pick(20)
    bytes[index] ^= 1 << pick(7)
    assert.deepEqual(decodeProfile(fragmentFrom(bytes)), { ok: false, reason: 'checksum' })
  }
})

test('checksum, byte order, bit layout and strict rejection remain interoperable', () => {
  assert.equal(crc16Ccitt(Buffer.from('123456789')), 0x29b1)
  const profile = {
    packId: 'sla-core',
    domains: domainIds.map((_, index) => ({ score: index * 10, confidence: 90 - index * 10, calibrated: index % 2 === 0 })),
    flags: { ...flags, audioSkipped: true, telemetryOptIn: true },
    modifiers: ['PRE-PLAN', 'LEX-GLOSS'],
    buckets: [0, 1, 2, 3, 0, 1, 2, 3],
  }
  const fragment = encodeProfile(profile)
  const bytes = bytesFrom(fragment)
  assert.deepEqual([...bytes.subarray(0, 19)], [
    0x11, 0x80, 10, 0x94, 30, 0xa8, 50, 0xbc, 90, 80, 70, 60, 50, 40, 30, 0x1a, 0x01, 0xe4, 0xe4,
  ])

  for (const malformed of [
    '#p=<img onerror=alert(1)>', '#p=%3Cscript%3E', fragment + '=', fragment + '\n', '#p=' + 'A'.repeat(27),
    'https://newburycollege.github.io/alap/profile/?p=' + fragment.slice(3),
    'javascript:alert(1)' + fragment, 'https://user:password@example.org/' + fragment,
    'https://example.org/?a=1' + fragment, 'X'.repeat(3000),
  ]) {
    assert.equal(decodeProfile(malformed).ok, false, malformed)
    if (malformed !== fragment + '\n') assert.equal(decodeProfileLink(malformed).ok, false, malformed)
  }
  const link = new URL('https://newburycollege.github.io/alap/profile/')
  link.hash = fragment
  assert.deepEqual(decodeProfileLink(link.href), { ok: true, profile })
  assert.deepEqual(decodeProfileLink('  ' + link.href + '  '), { ok: true, profile })

  for (const [offset, value, reason] of [[0, 0x21, 'schema'], [0, 0x1f, 'schema'], [1, 101, 'data'], [8, 101, 'data'], [15, 0xda, 'data'], [15, 0x0c, 'data']]) {
    const modified = Buffer.from(bytes)
    modified[offset] = value
    modified.writeUInt16BE(crc16Ccitt(modified.subarray(0, 19)), 19)
    assert.deepEqual(decodeProfile(fragmentFrom(modified)), { ok: false, reason })
  }

  assert.throws(() => encodeProfile({ ...profile, buckets: [0, 1, 2, 3, 0, 1, 2, 4] }), RangeError)
  assert.throws(() => encodeProfile({ ...profile, domains: profile.domains.slice(0, 6) }), RangeError)
})

test('both packs supply ten playable activities, validated effects and in-scope copy', () => {
  const banned = /\b(?:ADHD|autism|dyslexia|disorder|diagnosis|diagnose|symptom checker|triage|risk score|clinically proven|screening test|self[- ]assessment)\b/i
  for (const id of packIds) {
    const pack = packs[id]
    assert.equal(pack.schemaVersion, 1)
    assert.equal(pack.id, id)
    assert.deepEqual(Object.keys(pack.tasks), taskIds)
    assert.deepEqual(Object.keys(pack.scoring), taskIds)
    assert.doesNotMatch(JSON.stringify(pack), banned)

    const { M01, M02, M03, M04, M05, M06, M07, M08, M09, M10 } = pack.tasks
    assert.equal(M01.rows.filter(row => row.differs).length, 3)
    assert.equal(M02.rounds.length, 2)
    for (const { options, answer } of M02.rounds) {
      assert.equal(options.length, 4)
      assert.ok(options.some(option => option.id === answer))
    }
    assert.equal(M03.passage.length, 3)
    assert.equal(M03.bank.length, 5)
    for (const { answer } of M03.passage) assert.ok(M03.bank.some(option => option.id === answer))
    assert.equal(M04.slots.length, 4)
    assert.equal(M04.tiles.length, 6)
    assert.deepEqual(M05.rounds.map(round => round.prompts.length), [3, 5])
    for (const { prompts, meanings, pairs } of M05.rounds) {
      assert.equal(new Set(Object.values(pairs)).size, prompts.length)
      for (const prompt of prompts) assert.ok(meanings.some(meaning => meaning.id === pairs[prompt.id]))
    }
    assert.deepEqual(M06.speeds.map(option => option.value), [.75, .85, 1, 1.15])
    assert.deepEqual(M06.acoustics.clips.map(option => option.id), ['quiet', 'pink', 'babble'])
    assert.ok(M06.speed.gist.some(option => option.id === M06.speed.answer))
    assert.ok(M06.visual.gist.some(option => option.id === M06.visual.answer))
    assert.ok(M07.reading.split(/\s+/).length >= 85)
    assert.deepEqual(M08.revealSteps, [70, 80, 90, 95, 100])
    assert.ok(M08.gist.some(option => option.id === M08.answer))
    assert.equal(M09.previews.length, 4)
    assert.equal(M10.sentences.length, 4)
    assert.equal(M10.sentences.flat().filter(part => part.slip).length, 3)

    for (const task of taskIds) {
      const content = pack.tasks[task]
      assert.ok(content.instructions && content.why)
      for (const effect of Object.values(pack.scoring[task])) {
        assert.ok(effect.label)
        for (const [domain, { value, weight }] of Object.entries(effect.domains ?? {})) {
          assert.ok(domainIds.includes(domain))
          assert.ok(Number.isInteger(value) && value >= 0 && value <= 100)
          assert.ok(Number.isFinite(weight) && weight > 0)
        }
        for (const modifier of [...(effect.modifiers ?? []), ...(effect.excludes ?? [])]) {
          assert.ok(modifierIds.includes(modifier))
          assert.ok(pack.playbooks.modifiers[modifier])
        }
      }
    }
    assert.equal(Object.hasOwn(pack.playbooks.modifiers, 'LEX-GLOSS'), id === 'sla-core')
    assert.doesNotMatch(JSON.stringify(scoreCheckIn({ ...sample, packId: id })), banned)
  }
})

test('assistive input and opt-out produce exact score equality at any timing buckets', () => {
  for (const gated of [
    { ...flags, atMode: true, telemetryOptIn: true },
    { ...flags, atMode: false, telemetryOptIn: false },
  ]) {
    const shorter = scoreCheckIn({ ...sample, flags: gated, cues: { 'TEL-01': 1, 'TEL-06': 1 } })
    const longer = scoreCheckIn({ ...sample, flags: gated, cues: fullCues })
    assert.deepEqual(shorter, longer)
    assert.deepEqual(longer.profile.buckets, emptyBuckets)
    assert.deepEqual(longer.evidence.observations, [])
    assert.deepEqual(longer.evidence.passiveWeights, Array(7).fill(0))
  }
})

test('passive cues contribute at most one quarter and respect direct choices', () => {
  const learner = {
    ...sample,
    choices: { M01: ['shape'], M06: ['rate-115', 'no-difference'], M09: ['helps-public'] },
    cues: fullCues,
  }
  const without = scoreCheckIn(learner)
  const withCues = scoreCheckIn({ ...learner, flags: { ...flags, telemetryOptIn: true } })

  assert.equal(withCues.evidence.passiveWeights[0], maximumPassiveWeight)
  assert.equal(withCues.profile.domains[0].score, Math.round(25 * .75 + ((85 + 77) / 2) * .25))
  assert.ok(withCues.evidence.passiveWeights.every(weight => weight <= maximumPassiveWeight))
  assert.equal(withCues.evidence.observations.length, 8)
  assert.equal(withCues.profile.domains[2].score, without.profile.domains[2].score)
  assert.equal(withCues.profile.domains[4].score, without.profile.domains[4].score)
  assert.equal(withCues.profile.domains[5].score, without.profile.domains[5].score)
  assert.equal(withCues.profile.modifiers.includes('PACE-0.85'), false)
  assert.equal(withCues.profile.modifiers.includes('LOW-BABBLE'), false)
  assert.throws(() => scoreCheckIn({ ...sample, choices: { M01: ['__proto__'] } }), RangeError)
})

test('audio skip keeps valid scores and widens relative confidence for sound domains', () => {
  const wanted = { ...sample, choices: { ...choices, M06: ['quiet', 'visual'] } }
  const withAudio = scoreCheckIn(wanted)
  const withoutAudio = scoreCheckIn({ ...wanted, flags: { ...flags, audioSkipped: true } })
  const width = ({ range: [min, max] }) => max - min
  for (const index of [2, 4]) {
    assert.equal(withAudio.profile.domains[index].score, withoutAudio.profile.domains[index].score)
    assert.ok(withoutAudio.profile.domains[index].confidence < withAudio.profile.domains[index].confidence)
    assert.ok(width(withoutAudio.equaliser[index]) > width(withAudio.equaliser[index]))
  }
  assert.deepEqual(decodeProfile(encodeProfile(withoutAudio.profile)), { ok: true, profile: withoutAudio.profile })
})

test('compound strategies replace conflicting bullets and persist when representable on the wire', () => {
  const result = scoreCheckIn({ ...sample, choices: { ...choices, M06: ['quiet', 'chosen-sound', 'rate-085'] } })
  assert.ok(result.profile.modifiers.includes('SPRINT-NOVELTY') && result.profile.modifiers.includes('TRANSITION-CUE'))
  assert.ok(result.conflicts.some(({ title }) => title === 'Predictable Container, Varied Content'))
  assert.ok(result.conflicts.some(({ id }) => id === 'chosen-sound'))
  assert.ok(!result.strategies.some(({ id }) => ['SPRINT-NOVELTY', 'TRANSITION-CUE', 'LOW-BABBLE'].includes(id)))
  assert.ok(describeProfile(result.profile).conflicts.some(({ id }) => id === 'predictable-variety'))
  assert.equal(describeProfile({ ...result.profile, flags: { ...flags, personaHidden: true } }).persona, null)
  assert.deepEqual(
    scoreCheckIn({ ...sample, choices: { ...choices, M04: [...choices.M04].reverse() } }).profile,
    scoreCheckIn(sample).profile,
  )
  assert.equal(scoreCheckIn({ ...sample, packId: 'sla-core' }).profile.modifiers.includes('LEX-GLOSS'), true)
  assert.equal(scoreCheckIn(sample).profile.modifiers.includes('LEX-GLOSS'), false)
})

test('SVG graphics use four quiet modules and bounded QR versions', () => {
  const link = new URL('https://newburycollege.github.io/alap/profile/')
  link.hash = encodeProfile(scoreCheckIn(sample).profile)
  const qr = createQrGraphic(link)
  assert.ok(qr.version >= 1 && qr.version <= maximumQrVersion)
  assert.equal(qr.size, 21 + 4 * (qr.version - 1) + 2 * quietZone)
  assert.ok(qr.path.startsWith('M4 4h7'))
  assert.throws(() => createQrGraphic(new URL('https://example.org/#p=bad')), RangeError)
  const oversized = new URL('https://example.org/' + 'a'.repeat(200))
  oversized.hash = link.hash
  assert.throws(() => createQrGraphic(oversized), RangeError)
})
