import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const espeak = process.env.ESPEAK_BIN ?? 'espeak-ng'
const speechArgs = process.env.ESPEAK_DATA_ROOT ? [`--path=${process.env.ESPEAK_DATA_ROOT}`] : []
const work = mkdtempSync(join(tmpdir(), 'alap-comparison-audio-'))
const audio = new URL('../public/audio/', import.meta.url)
const messages = JSON.parse(readFileSync(new URL('../src/assessment/announcements.json', import.meta.url), 'utf8'))

function speak(text, voice, speed, pitch, destination) {
  execFileSync(espeak, [...speechArgs, '-v', voice, '-s', String(speed), '-p', String(pitch), '-w', destination, text])
}

function encode(inputs, filters, name) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...inputs, ...filters, '-ac', '1', '-ar', '22050',
    '-codec:a', 'libmp3lame', '-b:a', '40k', '-map_metadata', '-1', fileURLToPath(new URL(name, audio))])
}

try {
  const background = [
    ['How many tables are outside? We can wait here for the delivery.', 'en-gb+f3', 179, 59],
    ['I think the garden opens in the morning. Let’s ask someone at the desk.', 'en-gb+m4', 159, 39],
    ['Could you pass that bag over when you have a chance? Thank you.', 'en-gb+f2', 193, 53],
  ].map(([text, voice, speed, pitch], index) => {
    const path = join(work, `voice-${index}.wav`)
    speak(text, voice, speed, pitch, path)
    return path
  })
  for (const [index, { script }] of messages.entries()) {
    const source = join(work, 'speaker.wav')
    speak(script, 'en-gb', 158, 47, source)
    const name = `compare-${index + 1}`
    encode(['-i', source], ['-af', 'volume=0.68'], `${name}-clear.mp3`)
    if (index >= 8) continue
    encode(['-i', source, ...background.flatMap(file => ['-stream_loop', '-1', '-i', file])], ['-filter_complex',
      '[1:a]adelay=230[v1];[2:a]adelay=540[v2];[3:a]adelay=910[v3];[0:a][v1][v2][v3]amix=inputs=4:duration=first:weights=0.68 0.22 0.2 0.18:normalize=0,alimiter=limit=0.92'], `${name}-voices.mp3`)
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}
