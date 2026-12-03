import type { DomainPack } from '../data/packs.ts'
import type { TaskId } from '../profile/model.ts'
import type { CueEvent } from './cues.ts'
import { list, value, type Answer } from './session.ts'

export interface Activity {
  readonly pack: DomainPack
  readonly id: TaskId
  readonly answer: Answer
  readonly panel: number
  readonly root: HTMLElement
  get(key: string, fallback?: string): string
  list(key: string): string[]
  change(key: string, next: string | string[], render?: boolean): void
  changes(update: Answer, render?: boolean): void
  record(event: CueEvent, amount?: number): boolean
  announce(message: string): void
  onLeave(cleanup: () => void): void
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K, text?: string, className?: string,
): HTMLElementTagNameMap[K] {
  const item = document.createElement(tag)
  if (text !== undefined) item.textContent = text
  if (className) item.className = className
  return item
}

export function button(label: string, action: (event: MouseEvent) => void, id?: string): HTMLButtonElement {
  const item = element('button', label, 'button button-secondary')
  item.type = 'button'
  if (id) item.id = id
  item.addEventListener('click', action)
  return item
}

export function labelledGroup(label: string, className?: string): HTMLFieldSetElement {
  const group = element('fieldset', undefined, className)
  group.append(element('legend', label))
  return group
}

export function details(label: string, content: Node): HTMLDetailsElement {
  const disclosure = element('details', undefined, 'activity-details')
  disclosure.append(element('summary', label), content)
  return disclosure
}

export function pressedButton(label: string, pressed: boolean, action: (event: MouseEvent) => void, id: string) {
  const item = button(label, action, id)
  item.setAttribute('aria-pressed', String(pressed))
  return item
}

export function toggleValue(current: readonly string[], key: string): string[] {
  return current.includes(key) ? current.filter(item => item !== key) : [...current, key]
}

export function choiceGroup(
  ctx: Activity, key: string, label: string, options: readonly { id: string; label: string }[], fallback = '',
) {
  const group = labelledGroup(label)
  const row = element('div', undefined, 'choice-row')
  for (const option of options) {
    const pressed = ctx.get(key, fallback) === option.id
    row.append(pressedButton(option.label, pressed, () => ctx.change(key, option.id), `${key}-${option.id}`))
  }
  group.append(row)
  return group
}

export function selectField(
  id: string, label: string, options: readonly { id: string; label: string }[], current: string,
  onChange: (value: string) => void, emptyLabel = 'Choose an option',
) {
  const field = element('div', undefined, 'field')
  const title = element('label', label)
  title.htmlFor = id
  const control = element('select')
  control.id = id
  control.name = id
  control.append(new Option(emptyLabel, ''), ...options.map(option => new Option(option.label, option.id)))
  control.value = options.some(option => option.id === current) ? current : ''
  control.addEventListener('change', () => onChange(control.value))
  field.append(title, control)
  return field
}

export function accuracy(pack: DomainPack, id: TaskId, answer: Answer): number | null {
  switch (id) {
    case 'M02': {
      const rounds = pack.tasks.M02.rounds
      return rounds.every((_, index) => value(answer, `round-${index}`))
        ? rounds.filter((round, index) => value(answer, `round-${index}`) === round.answer).length / rounds.length : null
    }
    case 'M03': {
      const gaps = pack.tasks.M03.passage
      return gaps.every(gap => value(answer, gap.gap))
        ? gaps.filter(gap => value(answer, gap.gap) === gap.answer).length / gaps.length : null
    }
    case 'M08': return value(answer, 'gist') ? Number(value(answer, 'gist') === pack.tasks.M08.answer) : null
    case 'M10': {
      const marks = list(answer, 'marks')
      const clauses = pack.tasks.M10.sentences.flat()
      if (!marks.length) return null
      const truePositives = clauses.filter(clause => clause.slip && marks.includes(clause.id)).length
      return 2 * truePositives / (marks.length + clauses.filter(clause => clause.slip).length)
    }
    default: return null
  }
}
