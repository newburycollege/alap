import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const espeak = process.env.ESPEAK_BIN || 'espeak-ng'
const espeakPath = process.env.ESPEAK_DATA_ROOT ? [`--path=${process.env.ESPEAK_DATA_ROOT}`] : []
const workspace = mkdtempSync(join(tmpdir(), 'alap-audio-'))
const output = new URL('../public/audio/', import.meta.url)
mkdirSync(output, { recursive: true })

function speech(text, language, pitch, speed, destination) {
  execFileSync(espeak, [...espeakPath, '-v', language, '-p', String(pitch), '-s', String(speed), '-w', destination, text], {
    stdio: 'inherit',
  })
}

function encode(filename, args) {
  const path = new URL(filename, output)
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, '-ac', '1', '-ar', '22050',
    '-codec:a', 'libmp3lame', '-b:a', '40k', '-map_metadata', '-1', fileURLToPath(path)], { stdio: 'inherit' })
  if (statSync(path).size > 100_000) throw new Error(`Audio budget exceeded for ${filename}`)
  console.log(`${filename}: ${statSync(path).size} bytes`)
}

function duration(file) {
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', file], { encoding: 'utf8' }).trim())
}

function timedSpeech(script, language, pitch, speed, destination) {
  const sentences = script.match(/[^.!?]+[.!?]?\s*/gu)?.map(chunk => chunk.trim()).filter(Boolean) ?? [script]
  const files = sentences.map((line, index) => {
    const file = join(workspace, `sentence-${index}.wav`)
    speech(line, language, pitch, speed, file)
    return { file, line, seconds: duration(file) }
  })
  const listing = join(workspace, 'sentences.txt')
  // This list contains only generated basenames in the same temporary directory.
  writeFileSync(listing, files.map((_, index) => `file sentence-${index}.wav`).join('\n') + '\n')
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '1',
    '-i', listing, '-c', 'copy', destination], { stdio: 'inherit' })
  return files
}

function timestamp(seconds) {
  const ms = Math.round(seconds * 1000)
  const minutes = String(Math.floor(ms / 60_000)).padStart(2, '0')
  const position = String(Math.floor(ms / 1000) % 60).padStart(2, '0')
  return `00:${minutes}:${position}.${String(ms % 1000).padStart(3, '0')}`
}

function captions(file, sentences, tempo = 1) {
  let current = 0
  const timed = sentences.map(({ line, seconds }) => {
    const start = current
    current += seconds / tempo
    return `${timestamp(start)} --> ${timestamp(current)}\n${line}`
  })
  writeFileSync(new URL(file.replace(/\.mp3$/, '.vtt'), output), 'WEBVTT\n\n' + timed.join('\n\n') + '\n')
}

try {
  for (const [id, language] of [['core-adult', 'en-gb'], ['sla-core', 'es']]) {
    const { tasks } = JSON.parse(readFileSync(new URL(`../src/data/packs/${id}.json`, import.meta.url), 'utf8'))
    const speed = join(workspace, 'speed.wav')
    const clear = join(workspace, 'clear.wav')
    const review = join(workspace, 'review.wav')
    const babbleLines = language === 'es'
      ? ['¿Cuántas mesas hay junto a la ventana? Creo que podemos esperar aquí.',
        'La carta de hoy tiene dos platos. Después iremos a la plaza.',
        '¿Puedes dejar los vasos cerca de la puerta? Volveré en un momento.']
      : ['How many tables are there by the window? I think we can wait here.',
        'There are two dishes on the menu today. We can walk to the square afterwards.',
        'Can you leave the glasses near the door? I will be back in a minute.']
    const babblePaths = babbleLines.map((line, index) => {
      const path = join(workspace, `voice-${index}.wav`)
      speech(line, language, [32, 62, 49][index], [150, 188, 204][index], path)
      return path
    })

    const speedSentences = timedSpeech(tasks.M06.speed.script, language, 48, language === 'es' ? 211 : 165, speed)
    const acousticSentences = timedSpeech(tasks.M06.acoustics.script, language, 48, 165, clear)
    speech(tasks.M10.readAloudScript, language, 48, 152, review)

    const tempo = Number((duration(speed) / 9.1).toFixed(6))
    encode(tasks.M06.speed.file, ['-i', speed, '-af', `atempo=${tempo},volume=0.85`])
    captions(tasks.M06.speed.file, speedSentences, tempo)
    const [quiet, pink, babble] = tasks.M06.acoustics.clips
    captions(quiet.file, acousticSentences)
    encode(quiet.file, ['-i', clear, '-af', 'volume=0.75'])
    encode(pink.file, ['-i', clear, '-f', 'lavfi', '-i', 'anoisesrc=color=pink:amplitude=0.14:r=22050:seed=42',
      '-filter_complex', '[0:a][1:a]amix=inputs=2:duration=first:weights=0.75 1:normalize=0'])
    encode(babble.file, ['-i', clear, ...babblePaths.flatMap(path => ['-stream_loop', '-1', '-i', path]),
      '-filter_complex',
      '[1:a]adelay=180[b1];[2:a]adelay=550[b2];[3:a]adelay=890[b3];[0:a][b1][b2][b3]amix=inputs=4:duration=first:weights=0.75 0.29 0.24 0.21:normalize=0,alimiter=limit=0.9'])
    encode(tasks.M10.readAloudFile, ['-i', review, '-af', 'volume=0.8'])
  }
} finally {
  rmSync(workspace, { recursive: true, force: true })
}
