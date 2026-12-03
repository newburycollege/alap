import assert from 'node:assert/strict'
import { setTimeout } from 'node:timers/promises'

const base = new URL(process.env.PAGES_URL)
if (!base.pathname.endsWith('/')) base.pathname += '/'
const revision = process.env.GITHUB_SHA
assert.match(revision ?? '', /^[a-f0-9]{40}$/)

async function get(path) {
  const url = new URL(path, base)
  assert.equal(url.origin, base.origin)
  assert.ok(url.pathname.startsWith(base.pathname), `Unexpected Pages path ${url.pathname}`)
  url.searchParams.set('build', revision)
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000) })
  assert.equal(response.status, 200, `${url.pathname} must be served by Pages`)
  return response
}

let available = false
for (let attempt = 0; attempt < 18; attempt++) {
  try {
    const marker = await get('build-revision.txt')
    if ((await marker.text()).trim() === revision) {
      available = true
      break
    }
  } catch (error) {
    console.log(`Waiting for the Pages CDN: ${error.message}`)
  }
  await setTimeout(5_000)
}
assert.ok(available, `Pages did not serve build ${revision}`)

for (const route of ['', 'assess/', 'profile/', 'tutor/']) {
  const response = await get(route)
  assert.match(response.headers.get('content-type') ?? '', /^text\/html/)
  const html = await response.text()
  assert.doesNotMatch(html, /<!-- shell:|<alap-icon|\/src\/assess\/page\.ts/)
  if (route === 'assess/') assert.match(html, /Let’s try a few ways to learn/)
  const css = html.match(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/)?.[1]
  const script = html.match(/<script\b[^>]*src="([^"]+)"/)?.[1]
  assert.ok(css && script, `${route || '/'} must link to the compiled JS and CSS`)
  const [styles, javascript] = await Promise.all([get(css), get(script)])
  assert.match(styles.headers.get('content-type') ?? '', /^text\/css/)
  assert.match(javascript.headers.get('content-type') ?? '', /javascript/)
  await Promise.all([styles.body?.cancel(), javascript.body?.cancel()])
  console.log(`Verified ${new URL(route, base).href} and its compiled assets`)
}

for (const file of ['compare-1-clear.mp3', 'compare-1-voices.mp3', 'compare-16-clear.mp3']) {
  const audio = await get(`audio/${file}`)
  assert.match(audio.headers.get('content-type') ?? '', /^audio\//)
  assert.ok((await audio.arrayBuffer()).byteLength > 0)
}

const illustration = await get('images/find-your-fit.webp')
assert.match(illustration.headers.get('content-type') ?? '', /^image\/webp/)
assert.ok((await illustration.arrayBuffer()).byteLength > 0)
console.log(`Live Pages build verified at ${revision}`)
