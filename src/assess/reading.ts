import type { DomainPack } from '../data/packs.ts'
import { value, type Answer } from './session.ts'
import { button, choiceGroup, details, element, labelledGroup, pressedButton, toggleValue, type Activity } from './ui.ts'

export function differences(ctx: Activity) {
  const task = ctx.pack.tasks.M01
  const group = labelledGroup('Compare the versions', 'activity-list')
  const selected = ctx.list('differences')
  for (const row of task.rows) {
    const active = selected.includes(row.id)
    const comparison = pressedButton('', active, () => ctx.change('differences', toggleValue(selected, row.id)), `diff-${row.id}`)
    comparison.classList.add('diff-card')
    const heading = element('span', row.label, 'diff-title')
    if (active) heading.append(element('span', '✓ Selected', 'small state-mark'))
    const versions = element('span', undefined, 'diff-versions')
    for (const [index, sample] of [row.first, row.second].entries()) {
      const line = element('span', undefined, 'diff-version')
      const label = element('span', task.comparisonLabels[index], 'small muted')
      const content = element('span', sample)
      content.lang = ctx.pack.language
      line.append(label, content)
      versions.append(line)
    }
    comparison.append(heading, versions)
    group.append(comparison)
  }
  ctx.root.append(group, choiceGroup(ctx, 'strategy', 'How did you compare the versions?', task.strategies))
}

export function oddOneOut(ctx: Activity) {
  const task = ctx.pack.tasks.M02
  task.rounds.forEach((round, index) => {
    const key = `round-${index}`
    const group = labelledGroup(`Round ${index + 1}`)
    const hint = details('Show rule hint', element('p', round.hint))
    hint.open = ctx.list('hints').includes(key)
    hint.addEventListener('toggle', () => {
      const opened = ctx.list('hints').includes(key)
      if (hint.open === opened) return
      if (hint.open && !ctx.get(key) && !ctx.list('hintCues').includes(key) && ctx.record('rule')) {
        ctx.change('hintCues', [...ctx.list('hintCues'), key], false)
      }
      ctx.change('hints', toggleValue(ctx.list('hints'), key), false)
    })
    const grid = element('div', undefined, 'odd-grid')
    const selected = round.options.some(option => option.id === ctx.get(key)) ? ctx.get(key) : ''
    const cards = round.options.map((option, position) => {
      const card = pressedButton(option.label, selected === option.id, () => ctx.change(key, option.id), `${key}-${option.id}`)
      card.lang = ctx.pack.language
      card.tabIndex = selected ? Number(selected === option.id) - 1 : -Number(position !== 0)
      card.addEventListener('keydown', event => {
        const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }
        if (!(event.key in moves) && event.key !== 'Home' && event.key !== 'End') return
        event.preventDefault()
        const target = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1
          : (position + moves[event.key] + cards.length) % cards.length
        for (const [index, option] of cards.entries()) option.tabIndex = index === target ? 0 : -1
        cards[target].focus()
      })
      return card
    })
    grid.append(...cards)
    group.append(grid, hint)
    ctx.root.append(group)
  })
  ctx.root.append(choiceGroup(ctx, 'strategy', 'What would help on another round?', task.strategies))
}

interface ReadingPreferences {
  spacing: number
  surface: string
  colour: string
  width: number
  typeface: string
}

function readingPreferences(pack: DomainPack, answer: Answer): ReadingPreferences {
  const { presets } = pack.tasks.M07
  const selected = <T>(key: keyof typeof presets, options: readonly { id: string; value: T }[], fallback: T): T =>
    options.find(option => option.id === value(answer, key))?.value ?? fallback
  return {
    spacing: selected('spacing', presets.spacing, 1.5),
    surface: presets.surface.find(option => option.id === value(answer, 'surface'))?.id ?? 'surface-light',
    colour: selected('surface', presets.surface, '#FAFAFA'),
    width: selected('width', presets.width, 68),
    typeface: selected('typeface', presets.typeface, 'system'),
  }
}

export function applyReadingPreferences(pack: DomainPack, answer: Answer) {
  const prefs = readingPreferences(pack, answer)
  const root = document.documentElement
  root.dataset.surface = prefs.surface.replace(/^surface-/, '')
  root.dataset.typeface = prefs.typeface
  root.style.setProperty('--reading-spacing', String(prefs.spacing))
  root.style.setProperty('--reading-width', `${prefs.width}ch`)
}

export function typography(ctx: Activity) {
  const task = ctx.pack.tasks.M07
  const reading = element('div', undefined, 'practice-reading')
  const paragraph = element('p', task.reading)
  paragraph.lang = ctx.pack.language
  reading.append(paragraph)
  const defaults = { spacing: 'spacing-150', surface: 'surface-light', width: 'width-68', typeface: 'system' } as const
  const groups = [
    ['spacing', 'Line spacing'],
    ['surface', 'Background'],
    ['width', 'Line length'],
    ['typeface', 'Reading font'],
  ] as const

  function updatePreview() {
    const preferences = readingPreferences(ctx.pack, ctx.answer)
    reading.style.setProperty('--sample-colour', preferences.colour)
    reading.style.setProperty('--sample-ink', preferences.surface === 'surface-dark' ? '#fafafa' : '#242424')
    reading.style.setProperty('--sample-spacing', String(preferences.spacing))
    reading.style.setProperty('--sample-length', `${preferences.width}ch`)
    reading.dataset.sampleFont = preferences.typeface
    for (const [key] of groups) {
      for (const option of task.presets[key]) {
        const control = controls.querySelector(`#${key}-${option.id}`)
        control?.setAttribute('aria-pressed', String(ctx.get(key, defaults[key]) === option.id))
      }
    }
  }

  const controls = element('div', undefined, 'reading-controls')
  for (const [key, label] of groups) {
    const group = labelledGroup(label)
    const row = element('div', undefined, 'choice-row')
    for (const option of task.presets[key]) {
      row.append(pressedButton(option.label, false, () => {
        ctx.change(key, option.id, false)
        updatePreview()
      }, `${key}-${option.id}`))
    }
    group.append(row)
    controls.append(group)
  }
  const apply = button('Apply to my profile', () => {
    const selected = Object.fromEntries(groups.map(([key]) => [key, ctx.get(key, defaults[key])]))
    const delta = groups.filter(([key]) => selected[key] !== defaults[key]).length
    ctx.record('layout', delta)
    ctx.changes({ applied: 'yes', profileReading: groups.map(([key]) => selected[key]), ...selected }, false)
    applyReadingPreferences(ctx.pack, selected)
    ctx.announce('Reading settings applied.')
  }, 'apply-reading')
  ctx.root.append(reading, controls, apply)
  updatePreview()
}

export function ambiguity(ctx: Activity) {
  const task = ctx.pack.tasks.M08
  const passage = element('p', undefined, 'practice-reading ambiguity-passage')
  passage.lang = ctx.pack.language
  const revealLabel = element('label', 'Context revealed')
  revealLabel.htmlFor = 'context-reveal'
  const range = element('input')
  range.id = revealLabel.htmlFor
  range.type = 'range'
  range.min = '0'
  range.max = String(task.revealSteps.length - 1)
  range.step = '1'
  const level = element('output')
  level.htmlFor = range.id
  const decrease = button('Reveal less', () => step(Number(range.value) - 1), 'less-context')
  const increase = button('Reveal more', () => step(Number(range.value) + 1), 'more-context')
  const controls = element('div', undefined, 'reveal-controls')
  controls.append(decrease, range, increase)
  const glossary = element('dl', undefined, 'plain-list')

  function updateDisplay() {
    const chosen = Math.max(0, task.revealSteps.indexOf(Number(ctx.get('reveal', '70'))))
    const percent = task.revealSteps[chosen]
    range.value = String(chosen)
    range.setAttribute('aria-valuetext', `${percent}% of the context revealed`)
    level.textContent = `${percent}%`
    passage.replaceChildren(...task.passage.map(segment =>
      document.createTextNode(!segment.revealAt || percent >= segment.revealAt ? segment.text : '[hidden word]')))
    decrease.disabled = chosen === 0
    increase.disabled = chosen === task.revealSteps.length - 1
    decrease.textContent = chosen > 0 ? `−${percent - task.revealSteps[chosen - 1]}%` : '−10%'
    increase.textContent = chosen < task.revealSteps.length - 1 ? `+${task.revealSteps[chosen + 1] - percent}%` : '+10%'
    decrease.setAttribute('aria-label', 'Reveal less context')
    increase.setAttribute('aria-label', 'Reveal more context')
    glossary.replaceChildren()
    if (percent === 100) {
      for (const segment of task.passage) {
        if (segment.gloss) glossary.append(element('dt', segment.text), element('dd', segment.gloss))
      }
    }
    glossary.hidden = !glossary.childElementCount
  }

  function step(index: number) {
    const target = task.revealSteps[index]
    if (target === undefined || Number(ctx.get('reveal', '70')) === target) return
    ctx.record('reveal')
    ctx.change('reveal', String(target), false)
    updateDisplay()
  }

  range.addEventListener('input', () => step(Number(range.value)))
  const header = element('div', undefined, 'reveal-label')
  header.append(revealLabel, level)
  ctx.root.append(header, controls, passage, glossary,
    choiceGroup(ctx, 'gist', 'What is the main idea?', task.gist),
    choiceGroup(ctx, 'strategy', 'How did this activity feel?', task.reactions))
  updateDisplay()
}

export function feedback(ctx: Activity) {
  const task = ctx.pack.tasks.M09
  ctx.root.append(element('p', task.slip, 'practice-reading'))
  const icons = ['↗', '✎', '⇄', '◷']
  task.previews.forEach((preview, index) => {
    const panel = details(preview.label, element('p', preview.message))
    const icon = element('span', icons[index], 'feedback-icon')
    icon.setAttribute('aria-hidden', 'true')
    panel.querySelector('summary')?.prepend(icon)
    ctx.root.append(panel)
  })
  ctx.root.append(
    choiceGroup(ctx, 'helps', 'Helps me improve most', task.previews),
    choiceGroup(ctx, 'avoid', 'Would make it harder to keep going', task.previews),
    pressedButton(task.qualifier.label, ctx.get('rapport') === task.qualifier.id, () =>
      ctx.change('rapport', ctx.get('rapport') ? '' : task.qualifier.id), 'feedback-rapport'),
  )
}
