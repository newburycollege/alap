import { button, choiceGroup, details, element, labelledGroup, pressedButton, toggleValue, type Activity } from './ui.ts'

function mediaUrl(file: string): string {
  return import.meta.env.BASE_URL + 'audio/' + file
}

function player(ctx: Activity, name: string, onFirstPlay?: () => void, measureReplay = false) {
  const audio = element('audio')
  audio.preload = 'none'
  audio.preservesPitch = true
  let started = false
  let rate = 1
  let request = 0
  const group = element('div', undefined, 'audio-player')
  const row = element('div', undefined, 'choice-row')
  const play = button(`Play ${name}`, () => {
    if (!audio.paused) audio.pause()
    else void start(audio.ended)
  }, `play-${name.replaceAll(' ', '-')}`)
  const replay = button('Replay', () => { void start(true) })
  replay.setAttribute('aria-label', `Replay ${name}`)
  replay.disabled = true

  async function start(rewind: boolean) {
    const ticket = ++request
    if (rewind) audio.currentTime = 0
    try {
      await audio.play()
      if (ticket !== request) return
      if (rewind && started && measureReplay) ctx.record('replay')
      if (!started) onFirstPlay?.()
      started = true
      replay.disabled = false
    } catch (error) {
      if (ticket === request && !(error instanceof DOMException && error.name === 'AbortError')) {
        ctx.announce('The clip couldn’t play. You can read the words instead.')
      }
    }
  }

  function syncControls() {
    play.textContent = audio.paused || audio.ended ? `Play ${name}` : `Pause ${name}`
  }
  audio.addEventListener('play', syncControls)
  audio.addEventListener('pause', syncControls)
  audio.addEventListener('ended', syncControls)
  audio.addEventListener('loadedmetadata', () => { audio.playbackRate = rate })
  ctx.onLeave(() => {
    ++request
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  })

  row.append(play, replay)
  group.append(row, audio)
  return {
    audio, group,
    setSource(file: string) {
      ++request
      audio.pause()
      started = false
      replay.disabled = true
      audio.src = mediaUrl(file)
      audio.playbackRate = rate
      syncControls()
    },
    setRate(next: number) {
      rate = next
      audio.playbackRate = next
    },
  }
}

function transcript(ctx: Activity, audio: HTMLAudioElement, script: string, file: string, id: string): HTMLElement {
  const content = element('div', undefined, 'activity-list')
  const label = element('label', undefined, 'checkbox-row')
  const checkbox = element('input')
  checkbox.type = 'checkbox'
  checkbox.id = `captions-${id}`
  label.append(checkbox, document.createTextNode('Show captions'))
  const captions = element('p', undefined, 'captions')
  captions.lang = ctx.pack.language
  captions.hidden = true
  const track = element('track')
  track.kind = 'captions'
  track.srclang = ctx.pack.language
  track.label = 'Timed captions'
  track.src = mediaUrl(file.replace(/\.mp3$/, '.vtt'))
  audio.append(track)

  function synchronise() {
    const active = Array.from(track.track.activeCues ?? []).filter((cue): cue is VTTCue => cue instanceof VTTCue)
    const line = active.map(cue => cue.text).join(' ')
    captions.hidden = !checkbox.checked || !line || audio.ended
    if (captions.textContent !== line) captions.textContent = line
  }

  checkbox.addEventListener('change', () => {
    if (checkbox.checked) ctx.record('transcript')
    track.track.mode = checkbox.checked ? 'hidden' : 'disabled'
    synchronise()
  })
  track.track.addEventListener('cuechange', synchronise)
  track.addEventListener('error', () => {
    if (checkbox.checked) ctx.announce('Captions could not load. The transcript is available below.')
  })
  for (const event of ['play', 'ended', 'emptied']) audio.addEventListener(event, synchronise)
  const text = element('p', script)
  text.lang = ctx.pack.language
  const disclosure = details('Read the words', text)
  disclosure.addEventListener('toggle', () => {
    if (disclosure.open) ctx.record('transcript')
  })
  content.append(label, captions, disclosure)
  return content
}

export function listening(ctx: Activity) {
  const data = ctx.pack.tasks.M06
  const skipped = ctx.get('skip') === 'yes'
  const mode = pressedButton(skipped ? 'Listen instead' : 'Read instead', skipped, () =>
    ctx.change('skip', skipped ? '' : 'yes'), 'skip-audio')

  const comfort = labelledGroup('What helps you hear?')
  const comfortRow = element('div', undefined, 'choice-row')
  for (const option of data.acoustics.choices) {
    const selection = ctx.list('comfort')
    comfortRow.append(pressedButton(option.label, selection.includes(option.id), () =>
      ctx.change('comfort', toggleValue(selection, option.id)), `comfort-${option.id}`))
  }
  comfort.append(comfortRow)

  if (skipped) {
    const script = element('p', data.visual.script, 'practice-reading')
    script.lang = ctx.pack.language
    ctx.root.append(script, choiceGroup(ctx, 'visual-gist', 'What happened?', data.visual.gist), comfort, mode)
    return
  }

  if (ctx.panel === 0) {
    const speed = element('div', undefined, 'play-card')
    const check = choiceGroup(ctx, 'audio-gist', 'What did you hear?', data.speed.gist)
    check.hidden = ctx.get('played') !== 'yes'
    const clip = player(ctx, 'clip', () => {
      ctx.change('played', 'yes', false)
      check.hidden = false
    }, true)
    clip.setSource(data.speed.file)
    const initial = data.speeds.find(option => option.id === ctx.get('rate')) ?? data.speeds.find(option => option.value === 1)!
    clip.setRate(initial.value)
    const speedControls = labelledGroup('Speed')
    const speeds = element('div', undefined, 'choice-row')
    for (const rate of data.speeds) {
      speeds.append(pressedButton(rate.label, rate.id === initial.id, () => {
        if (ctx.get('rate', initial.id) !== rate.id && rate.value <= .85) ctx.record('slow')
        ctx.change('rate', rate.id, false)
        clip.setRate(rate.value)
        for (const control of speeds.querySelectorAll('button')) {
          control.setAttribute('aria-pressed', String(control.id === rate.id))
        }
      }, rate.id))
    }
    speedControls.append(speeds)
    const options = element('div', undefined, 'activity-list')
    options.append(speedControls, transcript(ctx, clip.audio, data.speed.script, data.speed.file, 'a'),
      choiceGroup(ctx, 'headphones', data.headphoneCheck, [
        { id: 'yes', label: 'Yes' }, { id: 'no', label: 'No or unsure' },
      ]))
    const listeningActions = element('div', undefined, 'choice-row')
    listeningActions.append(clip.group, mode)
    speed.append(listeningActions, details('Audio options', options))
    ctx.root.append(speed, check)
    return
  }

  const acoustic = element('div', undefined, 'play-card')
  const background = labelledGroup('Background sound')
  const choices = element('div', undefined, 'choice-row')
  let selected = data.acoustics.clips.find(clip => clip.id === ctx.get('background')) ?? data.acoustics.clips[0]
  const playerB = player(ctx, 'background clip', () => {
    const heard = ctx.list('heard')
    if (!heard.includes(selected.id)) ctx.change('heard', [...heard, selected.id], false)
  }, true)
  playerB.setSource(selected.file)
  for (const clip of data.acoustics.clips) {
    choices.append(pressedButton(clip.label, selected.id === clip.id, () => {
      if (selected.id === clip.id) return
      selected = clip
      ctx.change('background', clip.id, false)
      playerB.setSource(clip.file)
      for (const control of choices.querySelectorAll('button')) {
        control.setAttribute('aria-pressed', String(control.id === `background-${clip.id}`))
      }
    }, `background-${clip.id}`))
  }
  background.append(choices)
  const masking = choiceGroup(ctx, 'masking', 'How clear were the café voices?', [
    { id: 'same', label: 'About as clear' },
    { id: 'drop', label: 'Much harder to hear' },
  ])
  acoustic.append(background, playerB.group,
    details('Audio options', transcript(ctx, playerB.audio, data.acoustics.script, data.acoustics.clips[0].file, 'b')))
  ctx.root.append(acoustic, comfort, details('Compare quiet and café voices', masking), mode)
}

export function proofreading(ctx: Activity) {
  const task = ctx.pack.tasks.M10
  const reader = player(ctx, 'proofreading passage')
  reader.setSource(task.readAloudFile)
  const play = reader.group.querySelector('button')!
  const rename = () => { play.textContent = reader.audio.paused || reader.audio.ended ? 'Read aloud to me' : 'Pause reading' }
  for (const event of ['play', 'pause', 'ended']) reader.audio.addEventListener(event, rename)
  rename()

  const passage = labelledGroup('The note', 'proofread-note')
  const marked = ctx.list('marks')
  for (const [index, parts] of task.sentences.entries()) {
    const line = element('div', undefined, 'clause-row')
    line.setAttribute('role', 'group')
    line.setAttribute('aria-label', `Sentence ${index + 1}`)
    for (const part of parts) {
      const control = pressedButton(part.text.trim(), marked.includes(part.id), () =>
        ctx.change('marks', toggleValue(marked, part.id)), `clause-${part.id}`)
      control.lang = ctx.pack.language
      line.append(control)
    }
    passage.append(line)
  }
  const explanations = element('ul', undefined, 'plain-list')
  for (const part of task.sentences.flat()) {
    if (part.explanation) explanations.append(element('li', part.explanation))
  }
  ctx.root.append(reader.group, passage, details('Show possible changes', explanations),
    choiceGroup(ctx, 'strategy', 'What helps you check your work?', task.habits))
}
