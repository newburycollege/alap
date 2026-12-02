import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'

const base = process.env.BASE_PATH ?? '/alap/'
const routes = [
  ['', 'Understand what helps you learn.'],
  ['assess/', 'Strategy Check-In'],
  ['profile/', 'Learning Profile'],
  ['tutor/', 'Tutor Workspace'],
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
    await page.getByRole('link', { name: 'Explore the check-in' }).click()
    assert.equal(page.url(), new URL('assess/', baseUrl).href)
    assert.equal(await page.getByRole('link', { name: 'For learners' }).getAttribute('aria-current'), 'page')
    await page.getByRole('link', { name: 'See what a profile covers' }).click()
    assert.equal(page.url(), new URL('profile/', baseUrl).href)
    await page.getByRole('link', { name: 'For tutors' }).click()
    assert.equal(page.url(), new URL('tutor/', baseUrl).href)
  })
})

test('display preferences update live and persist only after opt-in', async () => {
  await withPage({ colorScheme: 'light', reducedMotion: 'no-preference' }, async page => {
    await openRoute(page)
    const open = page.getByRole('button', { name: 'Display settings', exact: true })
    const root = page.locator('html')
    const dialog = page.getByRole('dialog')
    const disableStorage = dialog.getByLabel('Disable local browser storage')
    await open.focus()
    await page.keyboard.press('Enter')
    assert.equal(await dialog.isVisible(), true)
    assert.equal(await page.locator(':focus').getAttribute('id'), 'surface')
    assert.equal(await disableStorage.isChecked(), true)
    await dialog.getByLabel('Colour theme').selectOption('cream')
    assert.equal(await root.getAttribute('data-surface'), 'cream')
    await dialog.getByLabel('Reading font').selectOption('lexend')
    assert.equal(await root.getAttribute('data-typeface'), 'lexend')
    assert.ok(await page.evaluate(() => document.fonts.load('16px Lexend').then(fonts => fonts.length)))
    await dialog.getByLabel('Reduce motion').check()
    const transition = () => open.evaluate(element => getComputedStyle(element).transitionDuration)
    assert.match(await transition(), /^0s(?:, 0s)*$/)
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), [])

    await disableStorage.uncheck()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await open.evaluate(element => document.activeElement === element), true)
    await openRoute(page, 'profile/')
    assert.equal(await root.getAttribute('data-surface'), 'cream')
    assert.equal(await root.getAttribute('data-typeface'), 'lexend')
    assert.match(await transition(), /^0s(?:, 0s)*$/)

    await open.click()
    await disableStorage.check()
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
        ['light', 'rgb(250, 250, 250)'],
        ['cream', 'rgb(250, 246, 238)'],
        ['grey', 'rgb(240, 242, 245)'],
        ['dark', 'rgb(31, 31, 31)'],
      ]) {
        await open.click()
        await dialog.getByLabel('Colour theme').selectOption(theme)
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
    await page.getByText('This profile link could not be read.', { exact: false }).waitFor()
    assert.equal(await page.locator('img[src="x"]').count(), 0)
    await page.getByText('Enter seven scores manually', { exact: true }).click()
    await page.getByLabel('Learning context').selectOption('sla-core')
    const inputs = page.getByRole('spinbutton')
    assert.equal(await inputs.count(), 7)
    for (let index = 0; index < 7; index++) await inputs.nth(index).fill(String(20 + index * 10))
    await page.getByRole('button', { name: 'Create profile link', exact: true }).click()
    const heading = page.getByRole('heading', { name: 'Profile for Spanish language learning' })
    await heading.waitFor()
    assert.equal(await heading.evaluate(element => document.activeElement === element), true)
    assert.equal(await page.getByText('20 of 100 (adjusted by you)').count(), 1)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), true)
    const link = await page.getByLabel('Shareable profile link').inputValue()
    assert.match(link, /#p=[A-Za-z0-9_-]{28}$/)
    assert.equal(page.url(), link)
    await page.getByLabel('ALAP profile link').fill('#p=invalid')
    await page.getByRole('button', { name: 'Open profile', exact: true }).click()
    await page.getByText('This profile link could not be read.', { exact: false }).waitFor()
    assert.equal(await heading.isVisible(), true)
    assert.equal(page.url(), link)

    await page.getByRole('button', { name: 'Hide link from address bar', exact: true }).click()
    assert.equal(page.url(), new URL('profile/', baseUrl).href)
    assert.equal(await heading.isVisible(), true)
    await page.reload()
    assert.equal(await heading.isVisible(), false)
    await page.getByLabel('ALAP profile link').fill(link)
    await page.getByRole('button', { name: 'Open profile', exact: true }).click()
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
    await page.getByText('Enter seven scores manually', { exact: true }).click()
    for (const input of await page.getByRole('spinbutton').all()) await input.fill('50')
    await page.getByRole('button', { name: 'Create profile link', exact: true }).click()
    const share = page.getByLabel('Shareable profile link')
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
