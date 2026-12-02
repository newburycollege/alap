import { button, choiceGroup, details, element, labelledGroup, pressedButton, selectField, type Activity } from './ui.ts'

export function cloze(ctx: Activity) {
  const task = ctx.pack.tasks.M03
  const bank = labelledGroup('Word bank')
  const chips = element('div', undefined, 'choice-row')
  for (const word of task.bank) {
    const chip = pressedButton(word.label, ctx.get('chip') === word.id, () => ctx.change('chip', word.id), `word-${word.id}`)
    chip.lang = ctx.pack.language
    chips.append(chip)
  }
  bank.append(chips)
  const passage = element('ol', undefined, 'cloze-passage')
  const glossKeys = Object.keys(task.glosses).sort((a, b) => b.length - a.length)
  const glossPattern = glossKeys.length
    ? new RegExp(`(${glossKeys.map(key => key.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gu') : null

  function appendText(target: HTMLElement, text: string) {
    const pieces = glossPattern ? text.split(glossPattern) : [text]
    for (const [index, piece] of pieces.entries()) {
      if (Object.hasOwn(task.glosses, piece)) {
        const trigger = button(piece, () => {
          const used = ctx.list('glosses')
          if (!used.includes(piece) && ctx.record('gloss')) ctx.change('glosses', [...used, piece], false)
          ctx.announce(`${piece}: ${task.glosses[piece]}`)
        }, `gloss-${target.dataset.gap}-${index}-${target.childElementCount}`)
        trigger.classList.add('gloss-button')
        trigger.setAttribute('aria-label', `English gloss for ${piece}`)
        target.append(trigger)
      } else target.append(document.createTextNode(piece))
    }
  }

  for (const [index, item] of task.passage.entries()) {
    const row = element('li')
    const sentence = element('div', undefined, 'cloze-sentence')
    sentence.lang = ctx.pack.language
    sentence.dataset.gap = item.gap
    const selected = task.bank.find(word => word.id === ctx.get(item.gap))
    const place = (word: string) => {
      ctx.change(item.gap, word)
      ctx.announce(word ? `Gap ${index + 1} updated.` : `Gap ${index + 1} cleared.`)
    }
    appendText(sentence, item.before)
    const gap = button(selected?.label ?? `Gap ${index + 1}`, () => {
      if (ctx.get('chip')) place(ctx.get('chip'))
      else ctx.announce('Select a word from the bank first, or use the list below.')
    }, `place-${item.gap}`)
    if (!selected) gap.lang = 'en-GB'
    gap.setAttribute('aria-label', `Place selected word in gap ${index + 1}${selected ? `, currently ${selected.label}` : ''}`)
    sentence.append(gap)
    appendText(sentence, item.after)
    const field = selectField(`select-${item.gap}`, `Word for gap ${index + 1}`, task.bank, selected?.id ?? '', place, 'Empty')
    for (const option of field.querySelectorAll('option')) if (option.value) option.lang = ctx.pack.language
    row.append(sentence, field)
    passage.append(row)
  }
  ctx.root.append(bank, passage, choiceGroup(ctx, 'strategy', 'How did you work through the passage?', task.strategies))
  if (glossKeys.length) {
    const picked = ctx.get('glossSupport') === 'yes'
    ctx.root.append(pressedButton('Keep English glosses available', picked, () =>
      ctx.change('glossSupport', picked ? '' : 'yes'), 'prefer-glosses'))
  }
}

export function timeline(ctx: Activity) {
  const task = ctx.pack.tasks.M04
  const allowed = new Set(task.tiles.map(tile => tile.id))
  const current = ctx.list('slots')
  const slots = task.slots.map((_, index) => allowed.has(current[index]) ? current[index] : '')
  const tiles = labelledGroup('Activity tiles')
  const tileRow = element('div', undefined, 'choice-row')
  for (const tile of task.tiles) {
    const option = pressedButton(tile.label, ctx.get('tile') === tile.id, () => ctx.change('tile', tile.id), `tile-${tile.id}`)
    option.draggable = true
    option.addEventListener('dragstart', event => {
      event.dataTransfer?.setData('text/plain', `alap-tile:${tile.id}`)
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
    })
    tileRow.append(option)
  }
  tiles.append(tileRow)
  const schedule = labelledGroup('Study timeline', 'activity-list')

  function place(index: number, tile: string) {
    if (!allowed.has(tile)) {
      ctx.announce('Select an activity tile first.')
      return
    }
    const next = [...slots]
    next[index] = tile
    ctx.change('slots', next)
    ctx.announce(`${task.tiles.find(item => item.id === tile)?.label} placed in slot ${index + 1}.`)
  }

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= slots.length || !slots[from]) return
    const next = [...slots]
    next[from] = slots[to]
    next[to] = slots[from]
    ctx.change('slots', next)
    document.getElementById(`slot-${to}`)?.focus()
    ctx.announce(`Activity moved to slot ${to + 1}.`)
  }

  for (const [index, label] of task.slots.entries()) {
    const slot = element('section', undefined, 'timeline-slot')
    slot.append(element('h3', label))
    const tile = task.tiles.find(option => option.id === slots[index])
    const placement = button(tile?.label ?? 'Place selected activity', () => place(index, ctx.get('tile')), `slot-${index}`)
    placement.setAttribute('aria-label', `Slot ${index + 1}: ${tile?.label ?? 'place selected activity'}`)
    placement.draggable = Boolean(tile)
    placement.addEventListener('dragstart', event => {
      if (tile) event.dataTransfer?.setData('text/plain', `alap-slot:${index}`)
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
    })
    slot.addEventListener('dragover', event => event.preventDefault())
    slot.addEventListener('drop', event => {
      event.preventDefault()
      const data = event.dataTransfer?.getData('text/plain') ?? ''
      if (data.startsWith('alap-tile:')) place(index, data.slice(10))
      const moveFrom = /^alap-slot:([0-3])$/.exec(data)
      if (moveFrom) move(Number(moveFrom[1]), index)
    })
    slot.append(placement)
    if (tile) {
      const actions = element('div', undefined, 'choice-row')
      const up = button('Move up', () => move(index, index - 1), `slot-up-${index}`)
      const down = button('Move down', () => move(index, index + 1), `slot-down-${index}`)
      const remove = button('Remove', () => {
        const next = [...slots]
        next[index] = ''
        ctx.change('slots', next)
        document.getElementById(`slot-${index}`)?.focus()
        ctx.announce(`Slot ${index + 1} cleared.`)
      }, `slot-remove-${index}`)
      up.setAttribute('aria-label', `Move slot ${index + 1} up`)
      down.setAttribute('aria-label', `Move slot ${index + 1} down`)
      remove.setAttribute('aria-label', `Remove activity from slot ${index + 1}`)
      up.disabled = index === 0
      down.disabled = index === slots.length - 1
      actions.append(up, down, remove)
      slot.append(actions)
    }
    schedule.append(slot)
  }

  ctx.root.append(tiles, schedule, pressedButton(task.structure.label, ctx.get('structure') === task.structure.id,
    () => ctx.change('structure', ctx.get('structure') ? '' : task.structure.id), 'predictable-agenda'))
}

export function matching(ctx: Activity) {
  const task = ctx.pack.tasks.M05
  const ns = 'http://www.w3.org/2000/svg'
  task.rounds.forEach((round, index) => {
    const roundKey = `match-${index}`
    const group = labelledGroup(`Round ${index + 1} of 2`)
    const board = element('div', undefined, 'match-board')
    const promptCol = element('div', undefined, 'match-column')
    const answersCol = element('div', undefined, 'match-column')
    const connector = document.createElementNS(ns, 'svg')
    connector.setAttribute('aria-hidden', 'true')
    connector.setAttribute('focusable', 'false')
    connector.classList.add('match-lines')

    const active = round.prompts.find(item => item.id === ctx.get(roundKey + '-prompt')) ?? round.prompts[0]
    const prompts = new Map<string, HTMLButtonElement>()
    const meanings = new Map<string, HTMLElement>()
    for (const option of round.prompts) {
      const control = pressedButton(option.label, active.id === option.id, () => ctx.change(roundKey + '-prompt', option.id), `${roundKey}-${option.id}`)
      control.lang = ctx.pack.language
      const paired = round.meanings.find(meaning => meaning.id === ctx.get(`${roundKey}-${option.id}`))
      if (paired) control.setAttribute('aria-label', `${option.label}, paired with ${paired.label}`)
      prompts.set(option.id, control)
      promptCol.append(control)
    }
    const pairControls = labelledGroup(`Meaning for ${active.label}`, 'match-pairs')
    for (const meaning of round.meanings) {
      const label = element('label', undefined, 'pair-option')
      const radio = element('input')
      radio.type = 'radio'
      radio.id = `${roundKey}-${meaning.id}`
      radio.name = roundKey
      radio.value = meaning.id
      radio.checked = ctx.get(`${roundKey}-${active.id}`) === meaning.id
      radio.addEventListener('change', () => {
        ctx.change(`${roundKey}-${active.id}`, meaning.id)
        ctx.announce(`${active.label} paired with ${meaning.label}.`)
      })
      label.append(radio, element('span', meaning.label))
      meanings.set(meaning.id, label)
      pairControls.append(label)
    }
    answersCol.append(pairControls)
    board.append(promptCol, connector, answersCol)
    const example = round.meanings.find(meaning => meaning.id === round.pairs[round.prompts[0].id])
    group.append(board, details('Worked example pair 1', element('p', `${round.prompts[0].label} means ${example?.label}.`)))
    ctx.root.append(group)
    const observer = new ResizeObserver(() => {
      const area = connector.getBoundingClientRect()
      if (!area.width || !area.height) return
      connector.setAttribute('viewBox', `0 0 ${area.width} ${area.height}`)
      const paths = []
      for (const [id, from] of prompts) {
        const to = meanings.get(ctx.get(`${roundKey}-${id}`))
        if (!to) continue
        const start = from.getBoundingClientRect()
        const end = to.getBoundingClientRect()
        const first = start.top + start.height / 2 - area.top
        const last = end.top + end.height / 2 - area.top
        const path = document.createElementNS(ns, 'path')
        const middle = area.width / 2
        path.setAttribute('d', `M0 ${first} C${middle} ${first} ${middle} ${last} ${area.width} ${last}`)
        paths.push(path)
      }
      connector.replaceChildren(...paths)
    })
    observer.observe(board)
    ctx.onLeave(() => observer.disconnect())
  })

  ctx.root.append(choiceGroup(ctx, 'strategy', 'What helps you start a matching activity?', task.strategies))
}
