import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { decodeEvidenceProfile } from '../src/profile/evidence-codec.ts'
import { buildRounds } from '../src/assessment/rounds.ts'
import { comparisons, isRecall } from '../src/assessment/design.ts'
import { getCard } from '../src/assessment/stimuli.ts'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'

const base = process.env.BASE_PATH ?? '/alap/'
const routes = [
  ['', 'Find your way to learn.'],
  ['assess/', 'Let’s try a few ways to learn.'],
  ['profile/', 'Your learning profile'],
  ['tutor/', 'For tutors'],
]
let browser
let server
let baseUrl

before(async () => {
  server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } })
  const { port } = server.httpServer.address()
  baseUrl = new URL(base, `http://127.0.0.1:${port}`)
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE })
})

after(async () => {
  await browser?.close()
  await server?.close()
})

async function withPage(options, run) {
  const context = await browser.newContext(options)
  try {
    await run(await context.newPage())
  } finally {
    await context.close()
  }
}

async function openRoute(page, route = '') {
  const response = await page.goto(new URL(route, baseUrl).href)
  assert.equal(response?.status(), 200, `Physical route ${route || '/'}`)
  await page.getByRole('button', { name: 'Display settings', exact: true }).waitFor()
}

test('all four routes load directly with the policy, local assets and clean copy', async () => {
  await withPage({ colorScheme: 'light' }, async page => {
    const external = []
    const problems = []
    await page.route('**/*', request => {
      const url = new URL(request.request().url())
      if (url.origin === baseUrl.origin) return request.continue()
      external.push(url.href)
      return request.abort()
    })
    page.on('pageerror', error => problems.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error') problems.push(message.text())
    })
    page.on('response', response => {
      if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`)
    })

    for (const [route, heading] of routes) {
      await openRoute(page, route)
      const main = page.getByRole('main')
      assert.equal(await main.getByRole('heading', { level: 1, name: heading }).count(), 1)
      assert.equal(await page.locator('html').getAttribute('lang'), 'en-GB')
      if (route === '') {
        assert.equal(await page.locator('.hero-illustration img').evaluate(img => img.decode().then(() => img.naturalWidth > 0)), true)
      }
      const copy = await page.evaluate(() => {
        const content = document.body.cloneNode(true)
        content.querySelector('#privacy details')?.remove()
        return [document.title, document.querySelector('meta[name="description"]').content, content.textContent].join('\n')
      })
      assert.doesNotMatch(copy, /\b(?:ADHD|autism|dyslexia|disorder|diagnosis|diagnose|symptom checker|triage|risk score|clinically proven|screening test|self[- ]assessment)\b/i)
      assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
    }
    assert.deepEqual(external, [])
    assert.deepEqual(problems, [])
  })
})

test('learner and tutor links use the configured base and the skip link moves focus', async () => {
  await withPage({}, async page => {
    await openRoute(page)
    await page.keyboard.press('Tab')
    assert.equal(await page.locator(':focus').textContent(), 'Skip to content')
    await page.keyboard.press('Enter')
    assert.equal(await page.locator(':focus').getAttribute('id'), 'main-content')
    await page.getByRole('link', { name: 'Start activities' }).click()
    assert.equal(page.url(), new URL('assess/', baseUrl).href)
    assert.equal(await page.getByRole('link', { name: 'Activities' }).getAttribute('aria-current'), 'page')
    await page.getByRole('link', { name: 'Example profile', exact: true }).click()
    assert.equal(page.url(), new URL('profile/#example', baseUrl).href)
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'For tutors' }).click()
    assert.equal(page.url(), new URL('tutor/', baseUrl).href)
  })
})

test('display preferences update live and persist only after opt-in', async () => {
  await withPage({ colorScheme: 'light', reducedMotion: 'no-preference' }, async page => {
    await openRoute(page)
    const open = page.getByRole('button', { name: 'Display settings', exact: true })
    const root = page.locator('html')
    const dialog = page.getByRole('dialog')
    const remember = dialog.getByLabel('Remember my display settings')
    await open.focus()
    await page.keyboard.press('Enter')
    assert.equal(await dialog.isVisible(), true)
    assert.equal(await page.locator(':focus').getAttribute('name'), 'surface')
    assert.equal(await remember.isChecked(), false)
    await dialog.getByRole('radio', { name: 'Warm', exact: true }).check()
    assert.equal(await root.getAttribute('data-surface'), 'cream')
    await dialog.getByLabel('Reading font').selectOption('lexend')
    assert.equal(await root.getAttribute('data-typeface'), 'lexend')
    assert.ok(await page.evaluate(() => document.fonts.load('16px Lexend').then(fonts => fonts.length)))
    await dialog.getByLabel('Reduce motion').check()
    const transition = () => open.evaluate(element => getComputedStyle(element).transitionDuration)
    assert.match(await transition(), /^0s(?:, 0s)*$/)
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])

    await remember.check()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await open.evaluate(element => document.activeElement === element), true)
    await openRoute(page, 'profile/')
    assert.equal(await root.getAttribute('data-surface'), 'cream')
    assert.equal(await root.getAttribute('data-typeface'), 'lexend')
    assert.match(await transition(), /^0s(?:, 0s)*$/)

    await open.click()
    await remember.uncheck()
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
    await dialog.getByRole('button', { name: 'Reset display' }).click()
    assert.equal(await root.getAttribute('data-surface'), 'system')
    assert.equal(await root.getAttribute('data-typeface'), 'system')
    await dialog.getByRole('button', { name: 'Done' }).click()
    assert.match(await transition(), /0\.15s/)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    assert.match(await transition(), /^0s(?:, 0s)*$/)
  })
})

test('routes and display settings reflow at 320px with 44px targets in all themes', async () => {
  await withPage({ viewport: { width: 320, height: 750 }, colorScheme: 'light' }, async page => {
    const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth === innerWidth)

    async function checkTargets() {
      return page.evaluate(() => Array.from(document.querySelectorAll('a[href], button, select, summary, .checkbox-row'))
        .filter(element => element.getClientRects().length)
        .filter(element => {
          const rect = element.getBoundingClientRect()
          return rect.width < 44 || rect.height < 44
        })
        .map(element => element.textContent.trim()))
    }

    for (const [route] of routes) {
      await openRoute(page, route)
      const open = page.getByRole('button', { name: 'Display settings', exact: true })
      const dialog = page.getByRole('dialog')
      for (const [theme, canvas] of [
        ['Light', 'rgb(250, 250, 250)'],
        ['Warm', 'rgb(250, 246, 238)'],
        ['Grey', 'rgb(240, 242, 245)'],
        ['Dark', 'rgb(31, 31, 31)'],
      ]) {
        await open.click()
        await dialog.getByRole('radio', { name: theme, exact: true }).check()
        assert.equal(await page.locator('html').evaluate(element => getComputedStyle(element).backgroundColor), canvas)
        assert.equal(await noOverflow(), true, `${route}: settings overflow in ${theme}`)
        assert.deepEqual(await checkTargets(), [])
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
        assert.equal(await noOverflow(), true, `${route}: page overflow in ${theme}`)
      }
      await page.emulateMedia({ forcedColors: 'active' })
      assert.equal(await page.evaluate(() => matchMedia('(forced-colors: active)').matches), true)
      assert.equal(await noOverflow(), true, `${route}: forced-colours overflow`)
      assert.deepEqual(await checkTargets(), [])
      await page.emulateMedia({ forcedColors: 'none' })
    }
  })
})

test('embedded views link to the same route and preserve its fragment', async () => {
  await withPage({}, async page => {
    await openRoute(page)
    const source = new URL('profile/#p=example', baseUrl).href
    await page.evaluate(url => {
      const frame = document.createElement('iframe')
      frame.title = 'Embedded profile'
      frame.src = url
      document.body.append(frame)
    }, source)
    const fullTab = page.frameLocator('iframe').getByRole('link', { name: 'Open in full tab' })
    await fullTab.waitFor()
    assert.equal(await fullTab.getAttribute('href'), source)
    assert.equal(await fullTab.getAttribute('target'), '_blank')
  })
})

test('profiles open from example, portable and earlier links and recover from malformed input', async () => {
  await withPage({ viewport: { width: 320, height: 800 } }, async page => {
    await openRoute(page, 'profile/#p=%3Cimg%20src=x%20onerror=alert(1)%3E')
    await page.getByText('That link didn’t open.', { exact: false }).waitFor()
    assert.equal(await page.locator('img[src="x"]').count(), 0)
    await page.getByRole('link', { name: 'See an example profile' }).click()
    await page.getByText('Example profile', { exact: true }).waitFor()
    const cards = page.locator('[data-finding]')
    assert.equal(await cards.count(), 12)
    const sample = cards.locator('summary').first()
    await sample.focus()
    await page.keyboard.press('Enter')
    assert.ok(await cards.first().getAttribute('open') !== null)
    await cards.first().getByText('System sans-serif', { exact: true }).waitFor()
    await page.keyboard.press('Space')
    assert.equal(await cards.first().getAttribute('open'), null)
    for (const theme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: theme })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true)
    }
    const tones = await cards.evaluateAll(nodes => nodes.map(node => getComputedStyle(node).getPropertyValue('--domain-ink').trim()))
    assert.equal(new Set(tones).size, 7)
    await page.getByText('Share this profile', { exact: true }).click()
    const link = await page.getByLabel('Profile link', { exact: true }).inputValue()
    const profile = decodeEvidenceProfile(new URL(link).hash)
    assert.ok(profile?.example)
    assert.equal(profile.findings[6].correct[0], 16)
    await page.getByRole('link', { name: 'Open another profile' }).click()
    await page.getByLabel('Paste a profile link').fill(link)
    await page.getByRole('button', { name: 'Open profile', exact: true }).click()
    assert.equal(page.url(), link)
    await page.getByText('Share this profile', { exact: true }).click()
    await page.getByRole('button', { name: 'Hide link in address bar' }).click()
    assert.equal(page.url(), new URL('profile/', baseUrl).href)
    await page.getByText('Example profile', { exact: true }).waitFor()
    await page.goto(new URL('profile/#p=EDhTPDlSVUpAVSU3Ik1OCfsAAH6T', baseUrl).href)
    await page.getByRole('heading', { name: 'Earlier ALAP profile' }).waitFor()
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
  })
})

test('the actual shared-profile SVG QR stays within version 6 and decodes to the full results link', async () => {
  await withPage({}, async page => {
    await openRoute(page, 'profile/#example')
    await page.getByText('Share this profile', { exact: true }).click()
    const link = await page.getByLabel('Profile link', { exact: true }).inputValue()
    await page.getByRole('button', { name: 'Show QR code', exact: true }).click()
    const picture = page.getByRole('img', { name: 'QR code for this profile link', exact: true })
    const image = await picture.evaluate(async svg => {
      const units = svg.viewBox.baseVal.width
      const size = units * 6
      const clone = svg.cloneNode(true)
      clone.setAttribute('width', String(size))
      clone.setAttribute('height', String(size))
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }))
      const bitmap = new Image()
      bitmap.src = url
      await bitmap.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const context = canvas.getContext('2d')
      context.drawImage(bitmap, 0, 0)
      URL.revokeObjectURL(url)
      return { units, size, rgba: [...context.getImageData(0, 0, size, size).data] }
    })
    assert.ok(image.units <= 49, 'Version 6 with its 4-module quiet zone fits in 49 modules')
    const reader = await readFile(new URL(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm')))
    prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(reader).buffer } })
    const decoded = await readBarcodes({ data: new Uint8ClampedArray(image.rgba), width: image.size, height: image.size }, { formats: ['QRCode'] })
    assert.deepEqual(decoded.map(barcode => barcode.text), [link])
  })
})

const seed = 2272026
const plan = buildRounds(seed)
const draftKey = 'alap.assessment.v2.draft'
const earlierVisitKey = 'alap.assessment.v2.return'

async function startAssessment(page) {
  await page.addInitScript(value => {
    const random = Crypto.prototype.getRandomValues
    Crypto.prototype.getRandomValues = function (array) {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = value
        return array
      }
      return random.call(this, array)
    }
  }, seed)
  await openRoute(page, 'assess/')
  assert.equal(await page.getByRole('radio').count(), 0, 'One entry for all learners')
  await page.getByRole('button', { name: 'Start activities' }).click()
  await page.locator('[data-work]').waitFor()
}

async function prepareCard(page, round, { realAudio = false, transcript = false } = {}) {
  const card = getCard(round)
  const area = page.locator('[data-card]')
  assert.equal(await area.getAttribute('data-variant'), round.id)
  if (card.audio && transcript) await area.getByRole('button', { name: 'Read instead' }).click()
  else if (card.audio) {
    await area.getByRole('button', { name: 'Play message' }).click()
    const audio = page.locator('[data-round-audio]')
    await page.waitForFunction(() => {
      const player = document.querySelector('[data-round-audio]')
      return player && player.currentTime > 0 && player.readyState >= 2
    })
    assert.equal(await audio.evaluate(player => player.playbackRate), card.audio.rate)
    assert.equal(await audio.evaluate(player => player.preservesPitch), true)
    if (!realAudio) await audio.evaluate(player => { player.currentTime = Math.max(0, player.duration - .12) })
  }
  if (card.study && round.id === 'steps' && round.condition === 1) {
    for (let index = 1; index < card.study.length; index++) await area.getByRole('button', { name: 'Next step', exact: true }).click()
  }
  if (card.audio || card.note || card.study) await area.getByRole('button', { name: 'Ready', exact: true }).click()
  return card
}

async function completePicks(page, card, { start = 0, missed = false } = {}) {
  for (let index = start; index < card.questions.length; index++) {
    const question = card.questions[index]
    const target = missed && index < 2 ? (question.correct + 1) % question.options.length : question.correct
    await page.locator(`[data-choice="${target}"]`).click()
  }
  await page.getByRole('button', { name: 'Next card', exact: true }).click()
}

test('one universal journey completes the comparisons and recall before opening the profile', { timeout: 90_000 }, async () => {
  await withPage({ viewport: { width: 390, height: 844 }, colorScheme: 'light' }, async page => {
    const failures = []
    page.on('pageerror', error => failures.push(error.message))
    page.on('response', response => { if (response.status() >= 400) failures.push(response.url()) })
    await startAssessment(page)
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
    const first = await prepareCard(page, plan[0])
    const correct = page.locator(`[data-choice="${first.questions[0].correct}"]`)
    await correct.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
    await page.getByRole('button', { name: 'Save my place' }).click()
    await page.getByRole('link', { name: 'Return home', exact: true }).waitFor()
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), draftKey)
    assert.equal(saved.seed, seed)
    assert.equal(saved.progress.question, 1)
    await openRoute(page, 'assess/')
    await page.getByRole('button', { name: 'Resume activities' }).click()
    await page.getByText('Pick 2 of 3', { exact: true }).waitFor()
    await completePicks(page, first, { start: 1 })

    for (const round of plan.slice(1)) {
      const card = await prepareCard(page, round, { transcript: round.id === 'pace' && round.form === 2 })
      if (round.id === 'background' && round.condition === 0) {
        await page.getByRole('button', { name: 'Show note' }).click()
        await page.getByRole('button', { name: 'Hide reference' }).click()
      }
      if (isRecall(round.id)) {
        assert.equal(await page.getByRole('button', { name: 'Show reference' }).count(), 0)
        assert.equal(await page.getByRole('link', { name: 'Open my profile' }).count(), 0)
      }
      const missed = (round.id === 'sound' && round.condition === 1 && round.pair !== 3) ||
        (round.id === 'rule-recall' && round.condition === 0 && round.pair !== 0)
      await completePicks(page, card, { missed })
    }
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
    await page.getByRole('link', { name: 'Open my profile' }).click()
    const results = decodeEvidenceProfile(new URL(page.url()).hash)
    assert.equal(results.findings[1].kind, 'b-actions')
    assert.equal(results.findings[2].kind, 'a-outcome')
    assert.equal(results.findings[3].kind, 'partial', 'A transcript cannot contribute to a listening pair')
    assert.equal(results.findings[6].correct[0], 16)
    assert.equal(results.recall, 'same-session')
    assert.equal(results.findings[10].kind, 'b-outcome')
    assert.equal(results.findings[11].pairs, 4)
    await page.getByText('These puzzles checked what you could use after doing other activities in the same assessment.').waitFor()
    await page.locator('[data-finding="rule-recall"]').getByText('More details picked out', { exact: false }).waitFor()
    assert.deepEqual(failures, [])
  })
})

test('earlier local drafts resume inline and saved results still open', async () => {
  await withPage({}, async page => {
    await openRoute(page, 'assess/')
    const first = plan.filter(round => !isRecall(round.id)).map(round => ({ correct: comparisons[round.id].items, actions: 0, seconds: null }))
    const earlier = { version: 2, seed, timing: false, keepDisplay: false, first, later: [], progress: null }
    await page.evaluate(({ earlier, draft, saved }) => {
      localStorage.setItem(draft, JSON.stringify({ ...earlier, phase: 'first', readyAt: null }))
      localStorage.setItem(saved, JSON.stringify({ ...earlier, phase: 'return', readyAt: Date.now() + 24 * 60 * 60 * 1000 }))
    }, { earlier, draft: draftKey, saved: earlierVisitKey })
    await page.reload()
    const savedProfile = page.getByRole('link', { name: 'Open saved profile' })
    const savedHref = await savedProfile.getAttribute('href')
    const decoded = decodeEvidenceProfile(new URL(savedHref).hash)
    assert.equal(decoded.recall, 'none')
    assert.equal(decoded.findings[0].pairs, 4)
    await page.getByRole('button', { name: 'Resume activities' }).click()
    await page.getByRole('heading', { name: 'What stuck?' }).waitFor()
    assert.equal(await page.locator('[data-card]').getAttribute('data-variant'), 'rule-recall')
    await page.getByRole('button', { name: 'Skip activity', exact: true }).click()
    await page.getByRole('link', { name: 'Open my profile' }).click()
    const profile = decodeEvidenceProfile(new URL(page.url()).hash)
    assert.equal(profile.recall, 'same-session')
    assert.equal(profile.findings[0].pairs, 4)
    assert.equal(profile.findings[10].kind, 'untried')
    assert.notEqual(await page.evaluate(key => localStorage.getItem(key), earlierVisitKey), null)
  })
})

test('access options preserve reading settings, listening is user-initiated, and skipped areas stay blank', { timeout: 30_000 }, async () => {
  await withPage({ viewport: { width: 320, height: 740 }, forcedColors: 'active' }, async page => {
    await startAssessment(page)
    assert.equal(await page.locator('.reading-note').getAttribute('data-reader'), null)
    const button = page.getByRole('button', { name: 'Skip activity', exact: true })
    await button.click()
    const audio = page.locator('[data-round-audio]')
    assert.equal(await audio.evaluate(player => player.paused), true)
    const sound = plan.find(round => round.id === 'sound')
    const prepared = await prepareCard(page, sound, { realAudio: true })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true)
    await completePicks(page, prepared)
    for (let index = 0; index < 6; index++) await button.click()
    await page.getByRole('link', { name: 'Open my profile' }).click()
    const results = decodeEvidenceProfile(new URL(page.url()).hash)
    assert.ok(results.findings.every(finding => finding.kind === 'untried'))
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
  })
})
