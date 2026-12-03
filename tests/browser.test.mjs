import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { decodeProfile } from '../src/profile/codec.ts'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'

const base = process.env.BASE_PATH ?? '/alap/'
const routes = [
  ['', 'Find your way to learn.'],
  ['assess/', 'What are you learning?'],
  ['profile/', 'Your results'],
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
    await page.getByRole('link', { name: 'Start check-in' }).click()
    assert.equal(page.url(), new URL('assess/', baseUrl).href)
    assert.equal(await page.getByRole('link', { name: 'Check-in' }).getAttribute('aria-current'), 'page')
    await page.getByRole('link', { name: 'Example results', exact: true }).click()
    assert.ok(page.url().startsWith(new URL('profile/#p=', baseUrl).href))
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

test('malformed fragments recover locally and a manually entered profile reopens from its link', async () => {
  await withPage({ viewport: { width: 320, height: 800 } }, async page => {
    const external = []
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin === baseUrl.origin) return route.continue()
      external.push(url.href)
      return route.abort()
    })
    await openRoute(page, 'profile/#p=%3Cimg%20src=x%20onerror=alert(1)%3E')
    await page.getByText('That link didn’t open.', { exact: false }).waitFor()
    assert.equal(await page.locator('img[src="x"]').count(), 0)
    await page.getByText('Enter scores yourself', { exact: true }).click()
    await page.getByLabel('Learning context').selectOption('sla-core')
    const inputs = page.getByRole('spinbutton')
    assert.equal(await inputs.count(), 7)
    for (let index = 0; index < 7; index++) await inputs.nth(index).fill(String(20 + index * 10))
    await page.getByRole('button', { name: 'Make a results link', exact: true }).click()
    const heading = page.getByRole('heading', { name: 'What helps you learn' })
    await heading.waitFor()
    assert.equal(await heading.evaluate(element => document.activeElement === element), true)
    const bars = page.locator('.profile-bars > li')
    assert.equal(await bars.count(), 7)
    const markers = await bars.evaluateAll(rows => rows.map(row => {
      const plot = row.querySelector('.profile-bar-plot')
      return [getComputedStyle(plot, '::after').backgroundColor, plot.style.getPropertyValue('--score')]
    }))
    assert.equal(new Set(markers.map(([colour]) => colour)).size, 7)
    assert.deepEqual(markers.map(([, score]) => score), ['20%', '30%', '40%', '50%', '60%', '70%', '80%'])
    const summary = bars.first().locator('summary')
    await summary.focus()
    await page.keyboard.press('Enter')
    assert.equal(await summary.locator('..').getAttribute('open'), '')
    await page.getByText('Do you like to try it first or see the steps?', { exact: true }).filter({ visible: true }).waitFor()
    await page.getByText('20 of 100 (entered by you)', { exact: true }).waitFor()
    await page.keyboard.press('Space')
    assert.equal(await summary.locator('..').getAttribute('open'), null)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true)
    await page.getByText('Share these results', { exact: true }).click()
    const link = await page.getByLabel('Results link', { exact: true }).inputValue()
    assert.match(link, /#p=[A-Za-z0-9_-]{28}$/)
    assert.equal(page.url(), link)
    await page.getByLabel('Paste a results link').fill('#p=invalid')
    await page.getByRole('button', { name: 'Open results', exact: true }).click()
    await page.getByText('That link didn’t open.', { exact: false }).waitFor()
    assert.equal(await heading.isVisible(), true)
    assert.equal(page.url(), link)

    await page.getByRole('button', { name: 'Hide link in address bar', exact: true }).click()
    assert.equal(page.url(), new URL('profile/', baseUrl).href)
    assert.equal(await heading.isVisible(), true)
    await page.reload()
    assert.equal(await heading.isVisible(), false)
    await page.getByLabel('Paste a results link').fill(link)
    await page.getByRole('button', { name: 'Open results', exact: true }).click()
    await heading.waitFor()
    await page.reload()
    await heading.waitFor()
    assert.equal(page.url(), link)
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])
    assert.deepEqual(external, [])
  })
})

test('the actual SVG renders a Version 6 or smaller QR code that ZXing decodes', async () => {
  await withPage({}, async page => {
    await openRoute(page, 'profile/')
    await page.getByText('Enter scores yourself', { exact: true }).click()
    for (const input of await page.getByRole('spinbutton').all()) await input.fill('50')
    await page.getByRole('button', { name: 'Make a results link', exact: true }).click()
    await page.getByText('Share these results', { exact: true }).click()
    const share = page.getByLabel('Results link', { exact: true })
    await share.waitFor()
    const link = await share.inputValue()
    await page.getByRole('button', { name: 'Show QR code', exact: true }).click()

    const picture = page.getByRole('img', { name: 'QR code for this profile link', exact: true })
    await picture.waitFor()
    const image = await picture.evaluate(async svg => {
      const size = svg.viewBox.baseVal.width * 5
      const copy = svg.cloneNode(true)
      copy.setAttribute('width', String(size))
      copy.setAttribute('height', String(size))
      const blob = new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' })
      const url = URL.createObjectURL(blob)
      try {
        const image = new Image()
        image.src = url
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const context = canvas.getContext('2d')
        context.drawImage(image, 0, 0)
        const pixels = context.getImageData(0, 0, size, size).data
        return { size, bytes: Array.from(pixels) }
      } finally {
        URL.revokeObjectURL(url)
      }
    })

    const modules = image.size / 5
    assert.ok(modules <= 41 + 8)
    assert.deepEqual(image.bytes.slice(0, 4), [255, 255, 255, 255])
    const wasm = await readFile(new URL(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm')))
    prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer } })
    const decoded = await readBarcodes({
      data: new Uint8ClampedArray(image.bytes),
      width: image.size,
      height: image.size,
    }, { formats: ['QRCode'] })
    assert.equal(decoded.length, 1)
    assert.equal(decoded[0].text, link)
  })
})

const nextPart = page => page.getByRole('button', { name: 'Next part', exact: true }).click()

async function continueActivity(page) {
  const screen = page.locator('[data-task-screen]')
  const task = await screen.getAttribute('data-task')
  for (let panel = 0; panel < 3; panel++) {
    await page.getByRole('button', { name: /^Next(?: part)?$/, exact: true }).click()
    if (await screen.getAttribute('data-task') !== task) return
  }
  assert.fail(`Did not finish ${task}`)
}

const assessmentStep = (page, number) => page.getByText(`${number} of 10`, { exact: true }).waitFor()

async function completedCheckIn(page, packId) {
  await page.getByRole('button', { name: 'See my results', exact: true }).click()
  await page.waitForURL('**/profile/#p=*')
  const decoded = decodeProfile(new URL(page.url()).hash)
  assert.equal(decoded.ok, true)
  assert.equal(decoded.profile.packId, packId)
  await page.getByRole('heading', { name: 'What helps you learn' }).waitFor()
  return decoded.profile
}

test('the general check-in supports keyboard choices, local draft resume and a complete visual route', async () => {
  await withPage({ viewport: { width: 320, height: 800 } }, async page => {
    const external = []
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', request => {
      const url = new URL(request.request().url())
      if (url.origin === baseUrl.origin) return request.continue()
      external.push(url.href)
      return request.abort()
    })
    await openRoute(page, 'assess/')
    const storage = page.getByLabel('Let me save a draft')
    assert.equal(await storage.isVisible(), false, 'Optional setup stays out of the first view')
    await page.getByText('Access and privacy options', { exact: true }).click()
    assert.equal(await storage.isChecked(), false)
    await storage.check()
    await page.getByLabel('Leave timing out of my results', { exact: true }).check()
    assert.equal(await page.getByLabel('Use hints from my actions').isDisabled(), true)
    await page.getByRole('checkbox', { name: 'Reduce motion', exact: true }).check()
    await page.getByRole('button', { name: 'Start', exact: true }).click()

    await assessmentStep(page, 1)
    const stepLabel = await page.getByText('1 of 10', { exact: true }).boundingBox()
    assert.ok(stepLabel && stepLabel.y >= 0 && stepLabel.y < 800, 'Activity focus keeps the progress rail visible')
    assert.equal(await page.locator('html').getAttribute('data-motion'), 'reduced')
    assert.equal(await page.locator('#activity-heading').evaluate(heading => document.activeElement === heading), true)
    await page.locator('#diff-value').focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('#diff-value').getAttribute('aria-pressed'), 'true')
    await page.getByRole('button', { name: 'One bit at a time', exact: true }).click()
    await continueActivity(page)

    await assessmentStep(page, 2)
    await page.getByText('Show a hint', { exact: true }).first().click()
    await page.locator('#round-0-outline').focus()
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.locator(':focus').getAttribute('id'), 'round-0-draft')
    await page.keyboard.press('Enter')
    assert.equal(await page.locator('#round-0-draft').getAttribute('aria-pressed'), 'true')
    await continueActivity(page)

    await assessmentStep(page, 3)
    await page.locator('#word-copy').click()
    assert.equal(await page.locator('.cloze-blank').textContent(), 'copy')
    assert.equal(await page.locator('.cloze-sentence').count(), 1)
    await nextPart(page)
    await page.getByText('Choose from a list', { exact: true }).click()
    await page.getByLabel('Word for blank 2').selectOption('review')
    await nextPart(page)
    await page.locator('#word-save').click()
    await continueActivity(page)

    await assessmentStep(page, 4)
    await page.getByRole('button', { name: 'Get the basics', exact: true }).click()
    await page.getByRole('button', { name: 'Slot 1: place selected activity' }).click()
    await page.getByRole('button', { name: 'Mix it up', exact: true }).click()
    await page.getByRole('button', { name: 'Slot 2: place selected activity' }).click()
    await page.locator('#slot-1').locator('..').getByText('Move or remove', { exact: true }).click()
    await page.getByRole('button', { name: 'Move slot 2 up', exact: true }).focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Slot 1: Mix it up' }).waitFor()
    await page.getByRole('button', { name: 'Show me the plan first', exact: true }).click()
    await page.getByRole('button', { name: 'Pause', exact: true }).click()
    await page.getByText('Saved in this browser.', { exact: false }).waitFor()
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('alap.check-in.v1')))
    assert.deepEqual(saved.buckets, {})
    assert.deepEqual(saved.answers.M04.slots, ['sprint', 'overview', '', ''])
    await page.reload()
    await page.getByRole('button', { name: 'Resume saved check-in', exact: true }).click()
    await assessmentStep(page, 4)
    await page.getByRole('button', { name: 'Slot 1: Mix it up' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Show me the plan first', exact: true }).getAttribute('aria-pressed'), 'true')
    await continueActivity(page)

    await assessmentStep(page, 5)
    await page.getByRole('radio', { name: 'Favourite', exact: true }).click()
    await page.locator('.match-lines path').first().waitFor({ state: 'attached' })
    await page.getByRole('button', { name: 'Star, paired with Favourite' }).waitFor()
    await continueActivity(page)

    await assessmentStep(page, 6)
    await page.getByRole('button', { name: 'Read instead', exact: true }).click()
    await page.getByRole('button', { name: 'Bring a notebook', exact: true }).click()
    assert.equal(await page.locator('audio').count(), 0)
    await continueActivity(page)

    await assessmentStep(page, 7)
    await page.getByRole('button', { name: 'Warm', exact: true }).click()
    await page.getByRole('button', { name: 'Extra room', exact: true }).click()
    await page.getByRole('button', { name: 'Keep this look', exact: true }).click()
    assert.equal(await page.locator('html').getAttribute('data-surface'), 'cream')
    await continueActivity(page)

    await assessmentStep(page, 8)
    const passage = page.locator('.ambiguity-passage')
    assert.match(await passage.textContent(), /\[hidden word\]/)
    assert.doesNotMatch(await passage.textContent(), /booking/)
    await page.getByRole('button', { name: 'Reveal words' }).click()
    assert.match(await passage.textContent(), /booking/)
    await page.getByText('Use the slider', { exact: true }).click()
    const slider = page.getByRole('slider', { name: 'Words revealed' })
    await slider.focus()
    await page.keyboard.press('End')
    assert.doesNotMatch(await passage.textContent(), /\[hidden word\]/)
    assert.equal(await slider.getAttribute('aria-valuetext'), '100% of the context revealed')
    await page.getByRole('button', { name: 'Tell people about a room change', exact: true }).click()
    await continueActivity(page)

    await assessmentStep(page, 9)
    await page.getByRole('group', { name: 'Helps me most' }).getByRole('button', { name: /^Send me a hint/ }).click()
    await nextPart(page)
    await page.getByRole('group', { name: 'Makes it harder' }).getByRole('button', { name: /^Say it out loud/ }).click()
    await continueActivity(page)

    await assessmentStep(page, 10)
    await page.getByRole('button', { name: 'projet notes', exact: true }).click()
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: 'projet notes', exact: true }).getAttribute('aria-pressed'), 'false')
    await page.getByRole('button', { name: 'Use a list', exact: true }).click()
    const profile = await completedCheckIn(page, 'core-adult')
    assert.equal(profile.flags.atMode, true)
    assert.equal(profile.flags.audioSkipped, true)
    assert.deepEqual(profile.buckets, Array(8).fill(0))
    assert.ok(profile.modifiers.includes('TYPO-AIR'))
    assert.ok(profile.modifiers.includes('SAFE-REHEARSE'))
    await page.getByText('Keep the plan, mix up the tasks', { exact: false }).waitFor()
    assert.equal(await page.evaluate(() => localStorage.getItem('alap.check-in.v1')), null)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320)
    assert.deepEqual(external, [])
    assert.deepEqual(errors, [])
  })
})

test('the Spanish check-in plays real local audio with adjustable pitch-preserved speed', async () => {
  await withPage({}, async page => {
    const media = []
    page.on('response', response => {
      if (response.request().resourceType() === 'media' && response.ok()) media.push(new URL(response.url()).pathname)
    })
    await openRoute(page, 'assess/')
    await page.getByLabel('Spanish practice', { exact: true }).check()
    await page.getByText('Access and privacy options', { exact: true }).click()
    await page.getByLabel('Use hints from my actions').check()
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    await assessmentStep(page, 1)
    assert.equal(await page.locator('#diff-tilde').getAttribute('aria-label'), 'Pair 1. Left, A diamond. Right, A star.')
    await continueActivity(page)
    await continueActivity(page)
    await assessmentStep(page, 3)
    await page.getByRole('button', { name: 'English meaning of horario' }).click()
    await page.getByText('horario means timetable.', { exact: true }).waitFor()
    await continueActivity(page)
    await continueActivity(page)
    await continueActivity(page)
    await assessmentStep(page, 6)
    assert.equal(media.length, 0, 'Opening audio controls cannot play or fetch recordings')
    await page.getByText('Audio options', { exact: true }).click()
    await page.getByRole('button', { name: '0.85×', exact: true }).click()
    await page.getByLabel('Show captions', { exact: true }).first().check()
    await page.getByRole('button', { name: 'Play clip', exact: true }).click()
    await page.waitForFunction(() => {
      const audio = document.querySelector('audio')
      return audio && !audio.paused && audio.currentTime > 0 && Number.isFinite(audio.duration) &&
        audio.playbackRate === .85 && audio.preservesPitch
    })
    await page.locator('.captions').first().waitFor()
    await page.getByRole('button', { name: 'Pause clip', exact: true }).click()
    await nextPart(page)
    await page.getByRole('button', { name: 'Soft hiss', exact: true }).click()
    await page.getByRole('button', { name: 'Play background clip', exact: true }).click()
    await page.waitForFunction(() => Array.from(document.querySelectorAll('audio')).some(audio =>
      audio.currentSrc.endsWith('-pink.mp3') && audio.currentTime > 0))
    await page.getByRole('button', { name: 'Café voices', exact: true }).click()
    await page.getByRole('button', { name: 'Play background clip', exact: true }).click()
    await page.waitForFunction(() => Array.from(document.querySelectorAll('audio')).some(audio =>
      audio.currentSrc.endsWith('-babble.mp3') && audio.currentTime > 0))
    await continueActivity(page)
    for (let step = 7; step < 10; step++) {
      await assessmentStep(page, step)
      await continueActivity(page)
    }
    await assessmentStep(page, 10)
    await page.getByRole('button', { name: 'Read aloud to me', exact: true }).click()
    await page.waitForFunction(() => document.querySelector('audio')?.currentTime > 0)
    const profile = await completedCheckIn(page, 'sla-core')
    assert.equal(profile.flags.audioSkipped, false)
    assert.equal(profile.flags.telemetryOptIn, true)
    assert.ok(profile.buckets[2] > 0)
    assert.ok(profile.modifiers.includes('PACE-0.85'))
    assert.ok(media.some(path => path.endsWith('sla-core-m10-read-aloud.mp3')))
    assert.equal(await page.evaluate(() => localStorage.getItem('alap.check-in.v1')), null)
  })
})

test('drag and keyboard timeline placement produce identical shareable results', async () => {
  const results = []
  for (const drag of [true, false]) {
    await withPage({ viewport: { width: 1280, height: 1100 } }, async page => {
      await openRoute(page, 'assess/')
      await page.getByText('Access and privacy options', { exact: true }).click()
      await page.getByLabel('Leave timing out of my results', { exact: true }).check()
      await page.getByRole('button', { name: 'Start', exact: true }).click()
      for (let step = 1; step <= 3; step++) await continueActivity(page)
      await assessmentStep(page, 4)
      const tile = page.getByRole('button', { name: 'Get the basics', exact: true })
      const slot = page.getByRole('button', { name: 'Slot 1: place selected activity' })
      if (drag) {
        await tile.dragTo(slot)
      } else {
        await tile.focus()
        await page.keyboard.press('Enter')
        await slot.focus()
        await page.keyboard.press('Enter')
      }
      await page.getByRole('button', { name: 'Slot 1: Get the basics' }).waitFor()
      for (let step = 4; step < 10; step++) await continueActivity(page)
      results.push(await completedCheckIn(page, 'core-adult'))
    })
  }
  assert.deepEqual(results[0], results[1])
})
