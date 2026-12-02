import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const dist = resolve('dist')
const base = process.env.BASE_PATH ?? '/alap/'
const readOutput = file => readFile(resolve(dist, file))
const manifest = JSON.parse(await readOutput('.vite/manifest.json'))
const entriesByFile = new Map(Object.values(manifest).map(entry => [entry.file, entry]))

async function initialJavaScript(file, visited) {
  if (visited.has(file)) return 0
  visited.add(file)

  const entry = entriesByFile.get(file)
  assert.ok(entry, `Build manifest does not contain ${file}`)
  let bytes = gzipSync(await readOutput(file)).byteLength
  for (const key of entry.imports ?? []) {
    bytes += await initialJavaScript(manifest[key].file, visited)
  }
  return bytes
}

const routes = ['index.html', 'assess/index.html', 'profile/index.html', 'tutor/index.html']
for (const route of routes) {
  const html = (await readOutput(route)).toString()
  const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)
  assert.ok(csp, `${route}: CSP is required`)
  assert.equal(csp[1], "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none';")
  assert.match(html, /<html lang="en-GB">/)
  assert.doesNotMatch(html, /<!-- shell:|<alap-icon|<script(?![^>]+\ssrc=)[^>]*>/)
  assert.ok(html.indexOf(csp[0]) < html.indexOf('<script'), `${route}: CSP must precede scripts`)

  const styles = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)]
  assert.ok(styles.length, `${route}: expected a compiled stylesheet`)
  for (const [, href] of styles) {
    assert.ok(href.startsWith(base), `${route}: stylesheet is outside ${base}`)
    await readOutput(href.slice(base.length))
  }

  const scripts = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(match => match[1])
  assert.ok(scripts.length, `${route}: expected a compiled entry`)
  const visited = new Set()
  let gzipBytes = 0
  for (const src of scripts) {
    assert.ok(src.startsWith(base), `${route}: script is outside ${base}`)
    gzipBytes += await initialJavaScript(src.slice(base.length), visited)
  }

  assert.ok(gzipBytes <= 150_000, `${route}: ${gzipBytes} B exceeds the initial gzip budget`)
  console.log(`${route}: ${gzipBytes} B initial JS (gzip)`)
}

async function directoryBytes(path) {
  let bytes = 0
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const child = resolve(path, entry.name)
    bytes += entry.isDirectory() ? await directoryBytes(child) : (await stat(child)).size
  }
  return bytes
}

const totalBytes = await directoryBytes(dist)
assert.ok(totalBytes <= 25_000_000, `Build is ${totalBytes} B, exceeding the published size budget`)
await readOutput('.nojekyll')
console.log(`Published tree: ${totalBytes} B`)

const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || entry.link) continue
  assert.match(entry.license ?? '', /^(MIT|Apache-2\.0|BSD-[23]-Clause)$/, `${path}: dependency licence must be MIT, Apache 2.0 or BSD`)
}
console.log('npm dependency licences verified')
