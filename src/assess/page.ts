import { packs } from '../data/packs.ts'
import { encodeProfile } from '../profile/codec.ts'
import { packIds, taskIds, type TaskId } from '../profile/model.ts'
import { scoreCheckIn } from '../profile/score.ts'
import { LocalCues, type CueEvent } from './cues.ts'
import { listening, proofreading } from './listening.ts'
import { cloze, matching, timeline } from './manipulation.ts'
import { ambiguity, applyReadingPreferences, differences, feedback, oddOneOut, typography } from './reading.ts'
import { checkIn, list, readDraft, removeDraft, saveDraft, value, type Answer, type Session } from './session.ts'
import { accuracy, type Activity } from './ui.ts'
import '../styles/assess.css'

const tasks: Record<TaskId, (activity: Activity) => void> = {
  M01: differences, M02: oddOneOut, M03: cloze, M04: timeline, M05: matching,
  M06: listening, M07: typography, M08: ambiguity, M09: feedback, M10: proofreading,
}

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const setup = find('[data-check-in-setup]')
const setupForm = find<HTMLFormElement>('[data-check-in-form]')
const setupHeading = find('#check-in-title')
const draftNotice = find('[data-draft-notice]')
const draftContext = find('[data-draft-context]')
const atControl = setupForm.querySelector<HTMLInputElement>('[name="atMode"]')!
const telemetryControl = setupForm.querySelector<HTMLInputElement>('[name="telemetry"]')!
const atNote = find('[data-at-note]')
const screen = find('[data-task-screen]')
const heading = find('#activity-heading')
const activity = find('[data-activity]')
const progress = find<HTMLProgressElement>('[data-progress]')
const why = find<HTMLDetailsElement>('[data-why]')
const undo = find<HTMLButtonElement>('[data-undo]')
const next = find<HTMLButtonElement>('[data-next]')
const pauseScreen = find('[data-pause-screen]')
const pauseNote = find('[data-pause-note]')
const saveNow = find<HTMLButtonElement>('[data-save-now]')
const exitPause = find<HTMLAnchorElement>('[data-exit-pause]')
const status = find('[data-check-in-status]')

let session: Session | undefined
let cues = new LocalCues(false)
let histories: Partial<Record<TaskId, Answer[]>> = {}
let cleanups: (() => void)[] = []
let freshRun = false
const root = document.documentElement
const initialDisplay = {
  surface: root.dataset.surface || 'system',
  typeface: root.dataset.typeface || 'system',
  motion: root.dataset.motion || 'system',
}

function announce(message: string) {
  status.textContent = message
}

function leaveActivity() {
  for (const cleanup of cleanups) cleanup()
  cleanups = []
}

function refreshDraft() {
  const draft = readDraft()
  draftNotice.hidden = !draft
  if (draft) draftContext.textContent = `${packs[draft.packId].context}, step ${draft.step + 1} of ${taskIds.length}.`
}

function focusHeading(element: HTMLElement, scrollTarget = element) {
  element.focus({ preventScroll: true })
  scrollTarget.scrollIntoView({ block: 'start' })
}

function restoreReadingPreferences() {
  if (!session) return
  const reading = session.answers.M07 ?? {}
  const values = list(reading, 'profileReading')
  if (value(reading, 'applied') !== 'yes' || values.length !== 4) {
    if (root.style.getPropertyValue('--reading-spacing')) {
      root.dataset.surface = initialDisplay.surface
      root.dataset.typeface = initialDisplay.typeface
      root.style.removeProperty('--reading-spacing')
      root.style.removeProperty('--reading-width')
    }
    return
  }
  const [spacing, surface, width, typeface] = values
  applyReadingPreferences(packs[session.packId], { spacing, surface, width, typeface })
}

function panelCount(id: TaskId, answer: Answer): number {
  if (id === 'M03') return 3
  if (id === 'M02' || id === 'M05' || id === 'M09') return 2
  if (id === 'M06' && value(answer, 'skip') !== 'yes') return 2
  return 1
}

function promptFor(id: TaskId, panel: number, instruction: string): string {
  if (id === 'M06' && panel === 1) return 'Try the sounds. Which makes the voice easier to hear?'
  if (id === 'M09' && panel === 1) return 'Which reply would make it harder to keep going?'
  return instruction
}

function renderActivity(focus = false) {
  if (!session) return
  const state = session
  const id = taskIds[state.step]
  const pack = packs[state.packId]
  const task = pack.tasks[id]
  const answer = state.answers[id] ?? (state.answers[id] = {})
  const panels = panelCount(id, answer)
  const panel = Math.min(state.panel ?? 0, panels - 1)
  state.panel = panel
  const previousFocus = !focus && activity.contains(document.activeElement) ? document.activeElement?.id : ''
  leaveActivity()
  setup.hidden = true
  pauseScreen.hidden = true
  screen.hidden = false
  document.body.dataset.checkIn = 'active'
  screen.dataset.task = id
  find('[data-step]').textContent = `${state.step + 1} of ${taskIds.length}`
  progress.value = state.step + 1
  heading.textContent = task.title
  find('[data-activity-instructions]').textContent = promptFor(id, panel, task.instructions)
  find('[data-activity-why]').textContent = task.why
  if (focus) why.open = false
  activity.replaceChildren()
  next.textContent = panel + 1 < panels ? 'Next part'
    : state.step === taskIds.length - 1 ? 'See my results' : 'Next'
  const history = histories[id] ?? (histories[id] = [])
  undo.hidden = !history.length

  function changes(update: Answer, render = true) {
    const changed = Object.entries(update).filter(([key, item]) => JSON.stringify(answer[key]) !== JSON.stringify(item))
    if (!changed.length) return
    const navigationKeys = ['tile', 'chip', 'hints', 'hintCues', 'played', 'heard', 'background', 'use-list']
    const selectionChanges = changed.filter(([key]) => !navigationKeys.includes(key) && !key.endsWith('-prompt'))
    if (selectionChanges.length) {
      cues.action(id)
      const revised = selectionChanges.some(([key, replacement]) => {
        const previous = answer[key]
        if (Array.isArray(previous) && Array.isArray(replacement)) {
          return previous.some((item, index) => Boolean(item) && item !== replacement[index])
        }
        return Boolean(previous)
      })
      if (revised) cues.record('revision')
      history.push(structuredClone(answer))
      undo.hidden = false
    }
    Object.assign(answer, Object.fromEntries(changed))
    if (render) renderActivity()
  }

  tasks[id]({
    id, pack, answer, panel, root: activity, announce,
    change: (key, item, render) => changes({ [key]: item }, render),
    changes, get: (key, fallback) => value(answer, key, fallback), list: key => list(answer, key),
    record: (event: CueEvent, amount?: number) => cues.record(event, amount),
    onLeave: cleanup => cleanups.push(cleanup),
  })
  if (focus) focusHeading(heading, screen)
  else if (previousFocus) document.getElementById(previousFocus)?.focus({ preventScroll: true })
}

function enterStep() {
  if (!session) return
  announce('')
  renderActivity(true)
  cues.enter()
}

function start(state: Session) {
  session = state
  histories = {}
  cues = new LocalCues(state.telemetryOptIn && !state.atMode, state.buckets)
  root.dataset.motion = state.reduceMotion ? 'reduced' : initialDisplay.motion
  restoreReadingPreferences()
  freshRun = false
  enterStep()
}

function showSetup() {
  leaveActivity()
  screen.hidden = true
  pauseScreen.hidden = true
  setup.hidden = false
  delete document.body.dataset.checkIn
  refreshDraft()
  focusHeading(setupHeading)
}

function writePause() {
  if (!session) return
  session.buckets = cues.buckets()
  const saved = saveDraft(session)
  pauseNote.textContent = saved
    ? 'Saved in this browser. Come back whenever you’re ready.'
    : session.allowStorage
      ? 'We couldn’t save here. Keep this tab open to carry on.'
      : 'Stay in this tab or save your place for later.'
  saveNow.hidden = saved
  exitPause.hidden = !saved
}

atControl.addEventListener('change', () => {
  telemetryControl.disabled = atControl.checked
  if (atControl.checked) telemetryControl.checked = false
  atNote.hidden = !atControl.checked
})

setupForm.addEventListener('submit', event => {
  event.preventDefault()
  const form = new FormData(setupForm)
  const packId = packIds.find(id => id === form.get('pack'))
  if (!packId) return
  const atMode = form.has('atMode')
  const telemetryOptIn = !atMode && form.has('telemetry')
  const allowStorage = form.has('saveDrafts')
  const reduceMotion = form.has('reduceMotion')
  if (freshRun && session?.packId === packId && session.atMode === atMode && session.telemetryOptIn === telemetryOptIn) {
    session.allowStorage = allowStorage
    session.reduceMotion = reduceMotion
    if (!allowStorage) removeDraft(session.id)
    root.dataset.motion = reduceMotion ? 'reduced' : initialDisplay.motion
    enterStep()
    freshRun = false
    return
  }
  const entropy = crypto.getRandomValues(new Uint32Array(4))
  start({
    version: 1, id: [...entropy].map(part => part.toString(16).padStart(8, '0')).join(''), packId,
    step: 0, atMode, telemetryOptIn, allowStorage, reduceMotion, answers: {}, buckets: {},
  })
})

find('[data-resume-draft]').addEventListener('click', () => {
  const draft = readDraft()
  if (draft) start(draft)
  else {
    refreshDraft()
    announce('This browser has no saved draft to resume.')
  }
})

find('[data-delete-draft]').addEventListener('click', () => {
  const deleted = removeDraft()
  refreshDraft()
  announce(deleted ? 'Saved draft discarded.' : 'The browser could not remove this draft.')
  if (deleted) setupForm.querySelector('button')?.focus()
})

find('[data-back]').addEventListener('click', () => {
  if (!session) return
  if (session.panel) {
    session.panel--
    announce('')
    renderActivity(true)
  } else if (session.step === 0) {
    cues.interrupt()
    freshRun = true
    showSetup()
  } else {
    session.step--
    const previous = taskIds[session.step]
    session.panel = panelCount(previous, session.answers[previous] ?? {}) - 1
    enterStep()
  }
})

undo.addEventListener('click', () => {
  if (!session) return
  const id = taskIds[session.step]
  const prior = histories[id]?.pop()
  if (!prior) return
  session.answers[id] = prior
  cues.record('revision')
  restoreReadingPreferences()
  renderActivity()
  if (undo.hidden) heading.focus({ preventScroll: true })
  announce('Last change undone.')
})

next.addEventListener('click', () => {
  if (!session) return
  const pack = packs[session.packId]
  const id = taskIds[session.step]
  const panel = session.panel ?? 0
  if (panel + 1 < panelCount(id, session.answers[id] ?? {})) {
    session.panel = panel + 1
    announce('')
    renderActivity(true)
    return
  }
  cues.commit(id, accuracy(pack, id, session.answers[id] ?? {}))
  if (session.step + 1 < taskIds.length) {
    session.step++
    session.panel = 0
    enterStep()
    return
  }
  const result = scoreCheckIn(checkIn(session, pack, cues.buckets()))
  removeDraft(session.id)
  leaveActivity()
  const url = new URL('../profile/', location.href)
  url.hash = encodeProfile(result.profile)
  location.assign(url)
})

find('[data-pause]').addEventListener('click', () => {
  cues.record('pause')
  cues.interrupt()
  leaveActivity()
  screen.hidden = true
  pauseScreen.hidden = false
  announce('')
  writePause()
  focusHeading(find('#pause-heading'))
})

saveNow.addEventListener('click', () => {
  if (!session) return
  session.allowStorage = true
  writePause()
  if (!saveNow.hidden) announce('The draft could not be saved.')
  else focusHeading(find('#pause-heading'))
})

find('[data-resume]').addEventListener('click', () => {
  cues.record('recovery')
  enterStep()
})

document.addEventListener('visibilitychange', () => {
  if (screen.hidden) return
  if (document.hidden) cues.interrupt()
  else cues.record('recovery')
})

refreshDraft()
setupForm.hidden = false
