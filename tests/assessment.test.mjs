import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import test from 'node:test'
import { comparisonIds, comparisons, firstComparisons, pairCount, retentionSources } from '../src/assessment/design.ts'
import { buildEvidenceProfile, compareTrials } from '../src/assessment/evidence.ts'
import { buildRounds, seededRandom } from '../src/assessment/rounds.ts'
import { getCard } from '../src/assessment/stimuli.ts'
import { decodeEvidenceProfile, decodeResultsLink, encodeEvidenceProfile } from '../src/profile/evidence-codec.ts'
import { exampleProfile } from '../src/profile/example.ts'
import { createQrGraphic, maximumQrVersion } from '../src/profile/qr.ts'

test('each of ten comparisons has fresh, balanced forms and a stable presentation order', async () => {
  const audioFiles = new Set()
  for (let seed = 0; seed < 40; seed++) {
    const plan = buildRounds(seed, 'first')
    assert.deepEqual(plan, buildRounds(seed, 'first'))
    assert.equal(plan.length, 80)
    for (const id of firstComparisons) {
      const subset = plan.filter(round => round.id === id)
      const cells = []
      const forms = new Set()
      for (let index = 0; index < subset.length; index += 2) {
        const [a, b] = subset.slice(index, index + 2)
        assert.equal(a.pair, b.pair)
        assert.equal(a.condition, 1 - b.condition)
        cells.push(`${a.condition}/${a.condition ^ (a.form % 2)}`)
        forms.add(a.form).add(b.form)
      }
      assert.equal(new Set(cells).size, 4, id)
      assert.equal(forms.size, 8, id)
      for (const round of subset) {
        const card = getCard(round)
        assert.equal(card.questions.length, comparisons[id].items, id)
        for (const question of card.questions) {
          assert.ok(question.prompt && question.options[question.correct], id)
          assert.equal(new Set(question.options.map(option => JSON.stringify(option))).size, 3, id)
        }
        if (card.audio) audioFiles.add(card.audio.file)
      }
    }
    for (const round of buildRounds(seed, 'return')) {
      const trained = plan.find(entry => entry.id === retentionSources[round.id] && entry.form === round.form)
      assert.equal(trained.condition, round.condition)
      assert.equal(trained.pair, round.pair)
      assert.notEqual(trained.optionSeed, round.optionSeed)
      const card = getCard(round)
      assert.equal(card.study, undefined)
      assert.equal(card.questions.length, comparisons[round.id].items)
      assert.notDeepEqual(card.questions, getCard(trained).questions)
    }
  }
  assert.equal(audioFiles.size, 24)
  await Promise.all([...audioFiles].map(file => access(new URL(`../public/audio/${file}`, import.meta.url))))
})

const reading = buildRounds(37, 'first').filter(round => round.id === 'typeface')
const findings = change => compareTrials('typeface', reading, reading.map(change))
const trial = (correct, actions = 0, seconds = null) => ({ correct, actions, seconds })

test('missing, weak or contradictory evidence cannot become a recommendation', () => {
  assert.equal(findings(() => null).kind, 'untried')
  const unmatched = findings(({ condition, pair }) => pair === 0 && condition === 0 ? null : trial(condition ? 1 : 3))
  assert.deepEqual(unmatched, { kind: 'partial', pairs: 3, correct: [9, 3], actions: [0, 0] })
  assert.equal(findings(({ condition }) => trial(condition)).kind, 'low')
  assert.equal(findings(({ condition }) => trial(condition + 2)).kind, 'mixed', 'A small spread stays descriptive')
  assert.equal(findings(({ condition, pair }) => trial(pair === 3 ? condition * 3 : (1 - condition) * 3)).kind, 'mixed')
  assert.equal(findings(({ condition }) => trial(condition ? 1 : 3)).kind, 'a-outcome')
  assert.equal(findings(({ condition, pair }) => trial(pair === 3 ? 3 : condition ? 3 : 1)).kind, 'b-outcome')
})

test('process evidence requires comparable outcomes across pairs', () => {
  assert.equal(findings(({ condition }) => trial(3, condition)).kind, 'a-actions')
  assert.equal(findings(({ condition }) => trial(2, condition)).kind, 'similar', 'Three correct details are needed for an easier-reading claim in each pair')
  assert.equal(findings(({ condition }) => trial(1, condition)).kind, 'low', 'Fast or low-effort guesses do not become a finding')
  assert.equal(findings(({ condition, pair }) => trial(pair === 3 ? 2 : 3, pair === 3 ? 3 - 3 * condition : condition)).kind, 'mixed')
  assert.equal(findings(({ condition, pair }) => trial(3, condition === pair % 2 ? 1 : 0)).kind, 'mixed')
  assert.equal(findings(({ condition }) => trial(condition === 1 ? 3 : 1, condition)).kind, 'b-outcome', 'The outcome takes priority over effort')
})

test('time is optional and needs usable comparisons with adequate outcomes', () => {
  assert.equal(findings(({ condition }) => trial(3, 0, condition ? 8 : 13)).kind, 'b-time')
  assert.equal(findings(({ condition }) => trial(3, 0, condition ? 9 : 10)).kind, 'similar')
  assert.equal(findings(({ condition, pair }) => trial(3, 0, pair === 3 ? null : condition ? 8 : 13)).kind, 'similar')
  assert.equal(findings(({ condition, pair }) => trial(3, pair === 2 ? condition : 0, condition ? 8 : 13)).kind, 'mixed')
  const listening = buildRounds(1, 'first').filter(round => round.id === 'sound')
  assert.equal(compareTrials('sound', listening, listening.map(({ condition }) => trial(3, 0, condition ? 8 : 13))).kind, 'similar')
})

test('profiles share twelve findings within QR budget, including sixteen correct picks', () => {
  const example = exampleProfile()
  const encoded = encodeEvidenceProfile(example)
  assert.match(encoded, /^#p=[a-z\d_-]{52}$/i)
  assert.deepEqual(decodeEvidenceProfile(encoded), example)
  assert.equal(example.findings[comparisonIds.indexOf('switching')].correct[0], 16)
  const url = new URL('https://newburycollege.github.io/alap/profile/' + encoded)
  assert.deepEqual(decodeResultsLink(url.href), { format: 'evidence', profile: example })
  assert.ok(createQrGraphic(url).version <= maximumQrVersion)
  assert.equal(decodeResultsLink('https://newburycollege.github.io/alap/profile/#p=EDhTPDlSVUpAVSU3Ik1OCfsAAH6T').format, 'legacy')
  for (const malformed of [encoded + '\n', encoded + '=', '#p=' + 'A'.repeat(52), encoded.replace(/^#p=./, '#p=A')]) {
    assert.equal(decodeEvidenceProfile(malformed), null)
  }
  for (const malformed of [url.href.replace('https:', 'javascript:'), url.href.replace('/#p=', '/?ref=x#p='),
    url.href.replace('https://', 'https://user@')]) {
    assert.equal(decodeResultsLink(malformed), null)
  }
})

test('every generated profile round-trips, including incomplete and unusually mixed results', () => {
  const random = seededRandom(6875)
  for (let seed = 0; seed < 200; seed++) {
    const plan = buildRounds(seed, 'first')
    const later = seed % 2 ? buildRounds(seed, 'return') : []
    const respond = ({ id, condition }) => {
      if (random() < seed % 10 / 20) return null
      const items = comparisons[id].items
      if (seed % 3 === 0) return trial(items, condition, condition ? 18 : 10)
      if (seed % 3 === 1) return trial(items, 0, condition ? 18 : 10)
      return trial(Math.floor(random() * (items + 1)), Math.floor(random() * 4))
    }
    const profile = buildEvidenceProfile(plan, plan.map(respond), later, later.map(respond))
    assert.deepEqual(decodeEvidenceProfile(encodeEvidenceProfile(profile)), profile)
    assert.equal(profile.returned, later.length > 0)
    assert.ok(profile.findings.every(finding => finding.pairs <= pairCount))
  }
})
