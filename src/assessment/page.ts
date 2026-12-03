import { comparisons, isDisplay, retentionSources } from './design.ts'
import { buildEvidenceProfile, maxActions, maxTimedSeconds, type TrialResult } from './evidence.ts'
import { buildRounds, type Round } from './rounds.ts'
import { getCard, type Card, type Line } from './stimuli.ts'
import { draftKey, followupKey, pendingResults, readSession, removeSession, returnDelay, writeSession, type Progress, type Session } from './storage.ts'
import { encodeEvidenceProfile } from '../profile/evidence-codec.ts'
import '../styles/assessment.css'

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const setup = find('[data-setup]')
const work = find('[data-work]')
const form = find<HTMLFormElement>('[data-start-form]')
const root = find('[data-card]')
const paused = find('[data-pause-screen]')
const finished = find('[data-finished]')
const heading = find('[data-work] h2')
const meter = find<HTMLProgressElement>('[data-progress]')
const resultLink = find<HTMLAnchorElement>('[data-result-link]')
const saveReturn = find<HTMLButtonElement>('[data-keep-return]')
const displayControl = form.querySelector<HTMLInputElement>('[name="keepDisplay"]')!
const forceColors = matchMedia('(forced-colors: active)')

let session: Session
let plan: Round[] = []
let firstPlan: Round[] = []
let round: Round
let card: Card
let progress: Progress
let referenceOpen = false
let player: HTMLAudioElement | null = null
let audioError = ''
let startedAt: number | null = null
let saved: string | null = null
let displayAtStart = ''
let fontUsable = true
let starting = false

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const value = document.createElement(tag)
  if (text) value.textContent = text
  if (className) value.className = className
  return value
}

function button(label: string, action: () => void, kind = 'secondary') {
  const value = element('button', label, `button button-${kind}`)
  value.type = 'button'
  value.addEventListener('click', action)
  return value
}

function focus(target: HTMLElement) {
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'nearest' })
}

function say(text: string) { find('[data-status]').textContent = text }
function storageKey() { return session.phase === 'first' ? draftKey : followupKey }
function results() { return pendingResults(session) }
function resultUrl(hash: string) { return new URL('../profile/' + hash, location.href).href }

function showScreen(screen: HTMLElement) {
  for (const panel of [setup, work, paused, finished]) panel.hidden = panel !== screen
  document.body.dataset.assessment = screen === work ? 'active' : 'idle'
}

function existingValue(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

function saveCurrent(explicit = false) {
  const key = storageKey()
  if (!explicit && (saved === null || existingValue(key) !== saved)) return false
  if (!writeSession(key, session)) return false
  saved = JSON.stringify(session)
  return true
}

function dateLabel(date: number) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function refreshSetup() {
  const draft = readSession(draftKey)
  const earlier = readSession(followupKey)
  find('[data-draft-box]').hidden = draft === null
  find('[data-return-box]').hidden = earlier === null
  if (earlier?.readyAt) {
    const opensNow = Date.now() >= earlier.readyAt
    find<HTMLButtonElement>('[data-open-return]').disabled = !opensNow
    find('[data-return-note]').textContent = opensNow
      ? 'Your short return visit is ready.' : `Come back from ${dateLabel(earlier.readyAt)} to see what you remember.`
  }
}

function displaySignature() {
  const { surface, typeface } = document.documentElement.dataset
  const scheme = matchMedia('(prefers-color-scheme: dark)').matches
  return `${surface}/${typeface}/${scheme}/${forceColors.matches}`
}

function canCompareDisplay() {
  return !session.keepDisplay && !forceColors.matches && (round.id !== 'typeface' || fontUsable)
}

function formatNote(note: string) {
  const paper = element('p', note, 'reading-note')
  if (canCompareDisplay() && !progress.adapted) {
    paper.dataset.reader = round.id === 'typeface' && round.condition === 1 ? 'atkinson' : 'sans'
    paper.dataset.tint = round.id === 'background' && round.condition === 1 ? 'warm' : 'neutral'
  }
  return paper
}

function renderLine(line: Line) {
  const box = element('span', undefined, 'puzzle-line')
  if (line.label) box.append(element('span', line.label, 'puzzle-line-label'))
  if (!line.tiles?.length) return box
  const group = element('span', undefined, 'puzzle-tiles')
  for (const tile of line.tiles) {
    const token = element('span', undefined, 'puzzle-token')
    const drawn = element('span', undefined, 'puzzle-shape')
    drawn.dataset.shape = tile.shape
    if (tile.pattern) drawn.dataset.pattern = tile.pattern
    drawn.setAttribute('aria-hidden', 'true')
    token.append(drawn)
    if (tile.label) token.append(element('span', tile.label, 'visually-hidden'))
    group.append(token)
  }
  box.append(group)
  return box
}

function stopAudio() {
  if (!player) return
  player.pause()
  player.removeAttribute('src')
  player.load()
  player.remove()
  player = null
}

function initPlayer() {
  if (!card.audio) return
  const audio = element('audio')
  audio.hidden = true
  audio.preload = 'none'
  audio.src = `${import.meta.env.BASE_URL}audio/${card.audio.file}`
  audio.preservesPitch = true
  audio.playbackRate = card.audio.rate
  audio.defaultPlaybackRate = card.audio.rate
  audio.dataset.roundAudio = ''
  audio.addEventListener('ended', () => {
    if (player !== audio) return
    progress.heard = true
    saveCurrent()
    if (!work.hidden) draw('audio')
  })
  audio.addEventListener('error', () => {
    if (player !== audio || !audio.getAttribute('src')) return
    audioError = 'The audio didn’t play. Try again, read the message or skip this card.'
    if (!work.hidden) draw('audio')
  })
  player = audio
  work.append(audio)
}

async function play() {
  const audio = player
  if (!audio) return
  if (!audio.paused) {
    audio.pause()
    draw('audio')
    return
  }
  audioError = ''
  if (audio.error) audio.load()
  audio.currentTime = 0
  try {
    await audio.play()
    if (player !== audio) return
    progress.plays = Math.min(maxActions + 1, progress.plays + 1)
    saveCurrent()
  } catch {
    if (player !== audio) return
    audioError = 'The audio didn’t play. Try again, read the message or skip this card.'
  }
  if (!work.hidden) draw('audio')
}

function readMessage() {
  player?.pause()
  progress.readInstead = true
  referenceOpen = true
  saveCurrent()
  draw('reference')
}

function studyPanel() {
  const board = element('div', undefined, 'puzzle-study')
  if (card.note) board.append(formatNote(card.note))
  if (card.study) {
    const single = round.id === 'steps' && round.condition === 1
    for (const line of single ? [card.study[progress.studyPage]] : card.study) board.append(renderLine(line))
    if (single) {
      const nav = element('div', undefined, 'assessment-link-row')
      const previous = button('Previous step', () => moveStudy(-1), 'subtle')
      previous.disabled = progress.studyPage === 0
      const next = button('Next step', () => moveStudy(1), 'secondary')
      next.disabled = progress.studyPage === card.study.length - 1
      const position = element('span', `Step ${progress.studyPage + 1} of ${card.study.length}`, 'small muted')
      nav.append(previous, position, next)
      board.append(nav)
    }
  }
  board.tabIndex = -1
  board.dataset.reference = ''
  return board
}

function moveStudy(step: number) {
  progress.studyPage += step
  saveCurrent()
  draw('reference')
}

function toggleReference() {
  referenceOpen = !referenceOpen
  if (referenceOpen) progress.references = Math.min(maxActions, progress.references + 1)
  saveCurrent()
  draw(referenceOpen ? 'reference' : 'toggle')
}

function startPicks() {
  if (card.audio && !progress.heard && !progress.readInstead) return
  progress.ready = true
  referenceOpen = false
  saveCurrent()
  draw('question')
}

function drawAudio() {
  const panel = element('div', undefined, 'puzzle-sound')
  const playLabel = player && !player.paused ? 'Stop audio' : progress.plays ? 'Replay message' : 'Play message'
  const listen = button(playLabel, () => void play(), 'secondary')
  listen.dataset.audioControl = ''
  panel.append(listen)
  const text = button(progress.readInstead ? (referenceOpen ? 'Hide message' : 'Show message') : 'Read instead',
    progress.readInstead ? toggleReference : readMessage, 'subtle')
  text.dataset.toggleReference = ''
  panel.append(text)
  if (audioError) {
    const message = element('p', audioError, 'small')
    message.setAttribute('role', 'status')
    panel.append(message)
  }
  if (progress.readInstead && referenceOpen) {
    const transcript = element('p', card.audio!.transcript, 'puzzle-transcript')
    transcript.tabIndex = -1
    transcript.dataset.reference = ''
    panel.append(transcript)
  }
  return panel
}

function pick(answer: number) {
  const previous = progress.answers[progress.question]
  if (previous !== null && previous !== answer) progress.changes = Math.min(maxActions, progress.changes + 1)
  progress.answers[progress.question] = answer
  const last = progress.question === card.questions.length - 1
  if (!last) progress.question++
  saveCurrent()
  draw(last ? 'finish' : 'question')
}

function drawQuestion() {
  const current = card.questions[progress.question]
  const panel = element('div', undefined, `puzzle-question${current.options.some(option => (option.tiles?.length ?? 0) > 2) ? ' puzzle-question-wide' : ''}`)
  const prompt = element('h3', current.prompt, 'puzzle-prompt')
  prompt.tabIndex = -1
  prompt.dataset.question = ''
  prompt.id = 'current-prompt'
  const count = element('p', `Pick ${progress.question + 1} of ${card.questions.length}`, 'small muted puzzle-pick')
  panel.append(count, prompt)
  if (current.context) panel.append(element('p', current.context, 'puzzle-context'))
  for (const line of current.lines ?? []) panel.append(renderLine(line))
  const choices = element('div', undefined, 'puzzle-options')
  choices.setAttribute('role', 'group')
  choices.setAttribute('aria-labelledby', prompt.id)
  current.options.forEach((option, index) => {
    const node = button('', () => pick(index), 'secondary')
    node.classList.add('puzzle-option')
    node.dataset.choice = String(index)
    node.setAttribute('aria-pressed', String(progress.answers[progress.question] === index))
    node.append(renderLine(option), element('span', '✓', 'puzzle-check'))
    node.lastElementChild?.setAttribute('aria-hidden', 'true')
    choices.append(node)
  })
  panel.append(choices)
  const nav = element('div', undefined, 'assessment-link-row puzzle-nav')
  if (progress.question > 0) nav.append(button('Previous pick', () => {
    progress.question--
    saveCurrent()
    draw('question')
  }, 'subtle'))
  if (progress.answers[progress.question] !== null && progress.question < card.questions.length - 1) {
    nav.append(button('Next pick', () => {
      progress.question++
      saveCurrent()
      draw('question')
    }, 'subtle'))
  }
  panel.append(nav)
  if (progress.question === card.questions.length - 1) {
    const next = button('Next card', () => commit(), 'primary')
    next.dataset.commit = ''
    next.disabled = progress.answers.some(answer => answer === null)
    panel.append(next)
  }
  return panel
}

const focusSelectors = { audio: '[data-audio-control]', reference: '[data-reference]', toggle: '[data-toggle-reference]',
  question: '[data-question]', finish: '[data-commit]' } as const

function draw(target?: keyof typeof focusSelectors) {
  root.replaceChildren()
  root.dataset.variant = round.id
  const keepPlan = round.id === 'checklist' && round.condition === 1
  if (card.audio) root.append(drawAudio())
  if (card.note || card.study) {
    if (progress.ready && !keepPlan) {
      const label = referenceOpen ? 'Hide reference' : card.note ? 'Show note' : 'Show reference'
      const toggle = button(label, toggleReference, 'subtle')
      toggle.dataset.toggleReference = ''
      toggle.setAttribute('aria-expanded', String(referenceOpen))
      root.append(toggle)
    }
    if (!progress.ready || referenceOpen || keepPlan) root.append(studyPanel())
  }
  if (card.note && (!progress.ready || referenceOpen) && canCompareDisplay()) {
    root.append(button('Use my display', () => {
      session.keepDisplay = true
      progress.adapted = true
      saveCurrent()
      say('Your own display settings are on. Font and background results will use completed pairs only.')
      draw('reference')
    }, 'subtle'))
  }
  if (progress.ready) {
    root.append(drawQuestion())
  } else {
    const start = button('Ready', startPicks, 'primary')
    start.classList.add('puzzle-ready')
    start.dataset.ready = ''
    const moreSteps = round.id === 'steps' && round.condition === 1 && progress.studyPage < card.study!.length - 1
    start.hidden = moreSteps
    start.disabled = Boolean(card.audio && !progress.heard && !progress.readInstead)
    root.append(start)
  }
  if (target) {
    const nextFocus = root.querySelector<HTMLElement>(focusSelectors[target])
    if (nextFocus) focus(nextFocus)
  }
}

function canReturn(roundToCheck: Round) {
  const source = retentionSources[roundToCheck.id as keyof typeof retentionSources]
  return firstPlan.some((entry, index) => entry.id === source && entry.form === roundToCheck.form && session.first[index] !== null)
}

function enterCard() {
  stopAudio()
  if (session.phase === 'return') {
    while (results().length < plan.length && !canReturn(plan[results().length])) results().push(null)
  }
  const index = results().length
  if (index >= plan.length) {
    finish()
    return
  }
  round = plan[index]
  card = getCard(round)
  progress = session.progress ?? {
    ready: !card.study && !card.note && !card.audio, question: 0,
    answers: card.questions.map(() => null), studyPage: 0, references: 0, changes: 0, plays: 0, heard: false,
    readInstead: false, interrupted: false, adapted: isDisplay(round.id) && !canCompareDisplay(),
  }
  session.progress = progress
  referenceOpen = false
  displayAtStart = displaySignature()
  startedAt = session.timing && comparisons[round.id].time && !progress.interrupted && !document.hidden ? performance.now() : null
  audioError = ''
  initPlayer()
  showScreen(work)
  const { area, tone } = comparisons[round.id]
  const completed = plan.slice(0, index).filter(entry => comparisons[entry.id].area === area).length
  const total = plan.filter(entry => comparisons[entry.id].area === area).length
  const areas = [...new Set(plan.map(entry => comparisons[entry.id].area))]
  work.dataset.domainTone = tone
  meter.max = plan.length
  meter.value = index
  meter.setAttribute('aria-valuetext', `${index} of ${plan.length} cards finished`)
  find('[data-progress-label]').textContent = `Activity ${areas.indexOf(area) + 1} of ${areas.length} · Card ${completed + 1} of ${total}`
  heading.textContent = area
  find('[data-instructions]').textContent = card.instructions
  draw()
  focus(heading)
}

async function startSession(state: Session, snapshot: string | null) {
  if (starting || setup.hidden) return
  starting = true
  if (state.phase === 'first' && !state.keepDisplay && !forceColors.matches) {
    try { fontUsable = (await document.fonts.load('400 1rem "Atkinson Hyperlegible"')).length > 0 }
    catch { fontUsable = false }
  }
  if (state.progress) state.progress.interrupted = true
  session = state
  saved = snapshot
  firstPlan = buildRounds(session.seed, 'first')
  plan = session.phase === 'first' ? firstPlan : buildRounds(session.seed, 'return')
  enterCard()
  starting = false
}

function currentResult(): TrialResult | null {
  if (progress.answers.some(answer => answer === null)) return null
  if (card.audio && (!progress.heard || progress.readInstead)) return null
  if (isDisplay(round.id) && (progress.adapted || !canCompareDisplay() || displayAtStart !== displaySignature())) return null
  const measure = comparisons[round.id].measure
  const correct = card.questions.filter((question, index) => progress.answers[index] === question.correct).length
  const actions = measure === 'replays' ? Math.max(0, progress.plays - 1)
    : measure === 'references' ? progress.references : progress.changes
  const duration = startedAt === null ? null : Math.round((performance.now() - startedAt) / 1000)
  const seconds = duration !== null && !progress.interrupted && duration >= 1 && duration <= maxTimedSeconds ? duration : null
  return { correct, actions, seconds }
}

function commit() {
  results().push(currentResult())
  session.progress = null
  saveCurrent()
  enterCard()
}

function skip(area = false) {
  const current = comparisons[round.id].area
  do {
    results().push(null)
  } while (area && plan[results().length] && comparisons[plan[results().length].id].area === current)
  session.progress = null
  saveCurrent()
  enterCard()
}

function hasReturnPairs() {
  const trained = buildRounds(session.seed, 'return').filter(canReturn)
  return trained.some(candidate => trained.some(other => other.id === candidate.id && other.pair === candidate.pair &&
    other.condition !== candidate.condition))
}

function finish() {
  stopAudio()
  if (saved && existingValue(storageKey()) === saved) removeSession(storageKey(), session.seed)
  const profile = buildEvidenceProfile(firstPlan, session.first, session.phase === 'return' ? plan : [], session.later)
  resultLink.href = resultUrl(encodeEvidenceProfile(profile))
  const canSave = session.phase === 'first' && hasReturnPairs()
  saveReturn.hidden = !canSave
  saveReturn.disabled = false
  saveReturn.textContent = readSession(followupKey) ? 'Replace saved return visit' : 'Save a return visit'
  find('[data-finish-note]').textContent = canSave
    ? 'See what helped today. Save a short return visit if you’d like to see what sticks tomorrow.'
    : 'See where the rounds showed a pattern and where there’s more to try.'
  find('[data-finish-status]').textContent = ''
  showScreen(finished)
  focus(find('#finish-heading'))
}

function checkInterrupted() {
  if (!session || work.hidden || startedAt === null) return
  progress.interrupted = true
  startedAt = null
}

document.addEventListener('visibilitychange', () => { if (document.hidden) checkInterrupted() })
window.addEventListener('blur', checkInterrupted)
find<HTMLDialogElement>('[data-settings]').addEventListener('close', () => {
  if (work.hidden || !isDisplay(round.id) || displayAtStart === displaySignature()) return
  progress.adapted = true
  session.keepDisplay = true
  saveCurrent()
  draw()
})

form.addEventListener('submit', async event => {
  event.preventDefault()
  const choices = new FormData(form)
  const start = form.querySelector<HTMLButtonElement>('[type="submit"]')!
  start.disabled = true
  const keepDisplay = choices.has('keepDisplay') || forceColors.matches
  await startSession({ version: 2, seed: crypto.getRandomValues(new Uint32Array(1))[0], phase: 'first', timing: choices.has('timing'),
    keepDisplay, readyAt: null, first: [], later: [], progress: null }, null)
  start.disabled = false
})

find('[data-open-draft]').addEventListener('click', () => {
  const draft = readSession(draftKey)
  if (!draft) return refreshSetup()
  void startSession(draft, existingValue(draftKey))
})
find('[data-open-return]').addEventListener('click', () => {
  const followup = readSession(followupKey)
  if (!followup?.readyAt || followup.readyAt > Date.now()) return refreshSetup()
  void startSession(followup, existingValue(followupKey))
})
for (const [selector, key] of [['[data-delete-draft]', draftKey], ['[data-delete-return]', followupKey]] as const) {
  find(selector).addEventListener('click', () => {
    const current = readSession(key)
    if (current && removeSession(key, current.seed)) say('Saved activity removed.')
    else say('The browser couldn’t remove these saved activities.')
    refreshSetup()
    focus(find('#check-in-title'))
  })
}

find('[data-skip]').addEventListener('click', () => skip())
find('[data-skip-area]').addEventListener('click', () => skip(true))
find('[data-pause]').addEventListener('click', () => {
  checkInterrupted()
  player?.pause()
  const existing = readSession(storageKey())
  const save = find<HTMLButtonElement>('[data-save]')
  save.textContent = existing && saved !== existingValue(storageKey()) ? 'Replace saved draft' : 'Save my place'
  const alreadySaved = saveCurrent()
  save.hidden = alreadySaved
  find('[data-leave]').hidden = !alreadySaved
  find('[data-pause-note]').textContent = alreadySaved ? 'Your place is saved in this browser.' : 'Keep this tab open or save your place in this browser.'
  showScreen(paused)
  focus(find('#pause-heading'))
})
find('[data-resume]').addEventListener('click', () => {
  showScreen(work)
  draw()
  focus(heading)
})
find('[data-save]').addEventListener('click', () => {
  const stored = saveCurrent(true)
  find('[data-save]').hidden = stored
  find('[data-leave]').hidden = !stored
  find('[data-pause-note]').textContent = stored ? 'Saved here. You can come back in this browser.' : 'This browser couldn’t save your place. Keep this tab open to carry on.'
  focus(stored ? find('[data-leave]') : find('#pause-heading'))
})
saveReturn.addEventListener('click', () => {
  const readyAt = Date.now() + returnDelay
  const snapshot: Session = { ...session, phase: 'return', readyAt, later: [], progress: null }
  const stored = writeSession(followupKey, snapshot)
  saveReturn.hidden = stored
  find('[data-finish-status]').textContent = stored
    ? `Saved here. Return to the activities in this browser from ${dateLabel(readyAt)}.`
    : 'This browser couldn’t save a return visit. You can still open today’s profile.'
  if (stored) focus(resultLink)
})

try {
  if (localStorage.getItem('alap.check-in.v1')) {
    void import('./previous.ts').then(({ earlierProfile }) => {
      const hash = earlierProfile()
      if (!hash) return
      find<HTMLAnchorElement>('[data-legacy-link]').href = resultUrl(hash)
      find('[data-legacy-box]').hidden = false
    }).catch(() => {})
  }
} catch {
  // The activities can still run when the browser blocks storage.
}

const display = document.documentElement.dataset
displayControl.checked = forceColors.matches || Boolean(display.typeface && display.typeface !== 'system') ||
  Boolean(display.surface && display.surface !== 'system')
refreshSetup()
form.hidden = false
