import announcements from './announcements.json' with { type: 'json' }
import { isAudio, isDisplay } from './design.ts'
import { seededRandom, shuffle, type Round } from './rounds.ts'

export interface Tile {
  label: string
  shape: string
  pattern?: string
}

export interface Line {
  label?: string
  tiles?: readonly Tile[]
}

export interface Question {
  prompt: string
  context?: string
  lines?: readonly Line[]
  options: readonly Line[]
  correct: number
}

export interface Card {
  instructions: string
  study?: readonly Line[]
  note?: string
  audio?: { file: string; transcript: string; rate: number }
  questions: readonly Question[]
}

const tiles: readonly Tile[] = [
  { shape: 'circle', label: 'Circle' }, { shape: 'square', label: 'Square' },
  { shape: 'triangle', label: 'Triangle' }, { shape: 'diamond', label: 'Diamond' },
  { shape: 'star', label: 'Star' },
]
const clockTimes = ['9 o’clock', '10 o’clock', '11 o’clock', '12 o’clock', '1 o’clock', '2 o’clock', '3 o’clock', '4 o’clock', '5 o’clock', '6 o’clock',
  'Half past 2', 'Half past 3', 'Half past 4', 'Half past 5', 'Half past 6']
const patterns = ['Plain', 'Dots', 'Lines']

function question(prompt: string, correct: Line, distractors: readonly Line[], random: () => number, extras: Pick<Question, 'context' | 'lines'> = {}): Question {
  const options = shuffle([correct, ...distractors], random)
  return { prompt, options, correct: options.indexOf(correct), ...extras }
}

function labels(...values: readonly string[]): Line[] {
  return values.map(label => ({ label }))
}

const noteTemplates = [
  'The book swap opens at {time} in {place}. Bring a {item} if you want to take part. The helpers will show you where to leave it.',
  'Your first workshop is at {time}. Meet the group in {place} and have a {item} ready. There will be a short break after the example.',
  'Meet in {place} at {time} for the safety brief. You’ll need a {item} during the practice round. Everything else will be ready when you arrive.',
  'We’re setting up in {place} at {time}. Bring a {item} to the table. The rest of the equipment is already there, next to the spare chairs.',
  'The practice group starts at {time} in {place}. You’ll need a {item} for the first round. Leave any other materials in your bag until the break.',
  'Please come to {place} at {time}. Bring a {item} to check in. The person at the desk will point you to a seat for the first activity.',
  'The open session is in {place} at {time}. Put a {item} in your bag before you leave. There’s a shelf inside where you can leave your things.',
  'We’ll be in {place} from {time}. Bring a {item} so you can follow along during the demonstration. There is space at the back for your coat.',
]
const notePlaces = [
  ['Room 2', 'Room 4', 'Room 1', 'Room 6'], ['Studio A', 'Studio B', 'Studio C', 'Studio D'],
  ['Lab 2', 'Lab 4', 'Lab 1', 'Lab 6'], ['Hall A', 'Hall B', 'Hall C', 'Hall D'],
  ['Room 5', 'Room 7', 'Room 8', 'Room 9'], ['Suite A', 'Suite B', 'Suite C', 'Suite D'],
  ['Studio 3', 'Studio 5', 'Studio 2', 'Studio 4'], ['Hall 2', 'Hall 4', 'Hall 6', 'Hall 8'],
]
const noteObjects = [
  ['book', 'bag', 'box', 'label'], ['pencil', 'ruler', 'marker', 'notebook'],
  ['folder', 'badge', 'ticket', 'card'], ['brush', 'cloth', 'glove', 'bottle'],
  ['clip', 'stamp', 'pen', 'clip board'], ['card', 'ticket', 'label', 'badge'],
  ['notepad', 'bottle', 'ruler', 'marker'], ['notebook', 'folder', 'pencil', 'pad'],
]

function factQuestions(time: string, place: string, item: string, times: readonly string[], places: readonly string[], objects: readonly string[], random: () => number): Question[] {
  const facts = [
    { prompt: 'What time?', answer: time, options: times },
    { prompt: 'Where do you go?', answer: place, options: places },
    { prompt: 'What should you bring?', answer: item, options: objects },
  ]
  return facts.map(({ prompt, answer, options }) => {
    const alternatives = shuffle(options.filter(value => value !== answer), random).slice(0, 2)
    return question(prompt, { label: answer }, labels(...alternatives), random)
  })
}

function readingCard(round: Round, random: () => number): Card {
  const index = round.pair + (round.id === 'background' ? 4 : 0)
  const variant = round.form % 2
  const time = clockTimes[(index + variant * 3) % 11]
  const places = notePlaces[index]
  const objects = noteObjects[index]
  const place = places[(index + variant) % places.length]
  const item = objects[(index + variant * 2) % objects.length]
  const note = noteTemplates[index].replace('{time}', time).replace('{place}', place).replace('{item}', item)
  return { instructions: 'Read the note. Then pick out three details.', note,
    questions: factQuestions(time, place, item, clockTimes.slice(0, 11), places, objects, random) }
}

const audioLocations = [
  ['Main hall', 'Side hall', 'West hall', 'East hall'], ['Front desk', 'Back desk', 'Help desk', 'Shop desk'],
  ['Room 6', 'Room 8', 'Room 7', 'Room 4'], ['East gate', 'West gate', 'North gate', 'South gate'],
  ['Upstairs room', 'Downstairs room', 'Front room', 'Back room'], ['Storage door', 'Loading door', 'Side door', 'Main door'],
  ['North entrance', 'South entrance', 'East entrance', 'West entrance'], ['Room 2', 'Room 9', 'Room 5', 'Room 8'],
]
const audioObjects = [
  ['Notebook', 'Pencil', 'Marker', 'Ruler'], ['Blue folder', 'Green folder', 'Red folder', 'Grey folder'],
  ['Small brush', 'Clean cloth', 'Spare glove', 'Empty tray'], ['Paper ticket', 'Printed map', 'Blank label', 'Spare badge'],
  ['Ruler', 'Marker', 'Pen', 'Pencil'], ['Spare cable', 'Spare battery', 'Spare bulb', 'Spare switch'],
  ['Blank card', 'Blank label', 'Paper envelope', 'Printed list'], ['Clipboard', 'Notepad', 'Folder', 'Workbook'],
]

function audioCard(round: Round, random: () => number): Card {
  const index = round.form + (round.id === 'pace' ? 8 : 0)
  const recording = announcements[index]
  const group = Math.floor(index / 2)
  const mix = round.id === 'sound' && round.condition === 1 ? 'voices' : 'clear'
  return {
    instructions: 'Listen to the message. Then pick out three details.',
    audio: { file: `compare-${index + 1}-${mix}.mp3`, transcript: recording.script,
      rate: round.id === 'pace' && round.condition === 1 ? .82 : 1 },
    questions: factQuestions(recording.time, recording.place, recording.item,
      clockTimes.filter(time => time.startsWith('Half') === recording.time.startsWith('Half')),
      audioLocations[group], audioObjects[group], random),
  }
}

const stations = ['Front table', 'Window shelf', 'Back desk']
const plans = [
  [0, 1, 2], [4, 2, 3], [1, 0, 3], [2, 3, 0], [4, 1, 0], [0, 3, 4], [2, 1, 4], [3, 0, 2],
  [1, 2, 4], [0, 4, 3], [4, 3, 1], [2, 4, 0], [3, 2, 1], [1, 3, 2], [4, 0, 2], [0, 2, 1],
]
function planCard(round: Round, random: () => number): Card {
  const plan = plans[round.form + (round.id === 'checklist' ? 8 : 0)].map(index => tiles[index])
  return {
    instructions: 'See which tile goes at each stop. Then make the delivery.',
    study: stations.map((stop, index) => ({ label: stop, tiles: [plan[index]] })),
    questions: stations.map((stop, index) => question(`What goes on the ${stop.toLowerCase()}?`, { tiles: [plan[index]] },
      plan.filter((_, item) => item !== index).map(tile => ({ tiles: [tile] })), random)),
  }
}

function sortingCard(round: Round, random: () => number): Card {
  const shapes = shuffle(tiles.slice(0, 3), random)
  const textures = shuffle(patterns, random)
  const firstGroup = round.form % 2
  const keys = round.condition === 0 ? [0, 0, 1, 1] : [0, 1, 0, 1]
  const shapeOptions = shapes.map(tile => ({ tiles: [tile] }))
  const textureOptions = textures.map(label => ({
    label, tiles: [{ shape: 'square', label: '', pattern: label.toLowerCase() }],
  }))
  return {
    instructions: 'Look at the tile. Match its shape or its pattern.',
    questions: keys.map((key, index) => {
      const shape = shapes[index % 3]
      const texture = textures[(index + round.pair) % 3]
      const lines = [{ tiles: [{ ...shape, label: `${shape.label}, ${texture.toLowerCase()}`, pattern: texture.toLowerCase() }] }]
      return key === firstGroup
        ? { prompt: 'Match the shape', lines, options: shapeOptions, correct: shapes.indexOf(shape) }
        : { prompt: 'Match the pattern', lines, options: textureOptions, correct: textures.indexOf(texture) }
    }),
  }
}

const machines = ['Cedar', 'Birch', 'Ash', 'Beech', 'Hazel', 'Oak', 'Willow', 'Alder']
const machineMoves = [[0, 1], [3, 4], [1, 2], [2, 3], [0, 2], [2, 4], [0, 3], [1, 4]]
const positions = ['first', 'second', 'third', 'fourth', 'last']
function moveTiles(input: readonly Tile[], [first, second]: readonly number[]): Tile[] {
  const output = [...input]
  output[first] = input[second]
  output[second] = input[first]
  return output
}

function ruleCard(round: Round, random: () => number): Card {
  const returning = round.id === 'rule-recall'
  const move = machineMoves[round.form]
  const machine = `${machines[round.form]} machine`
  const sample = tiles
  const alternatives = machineMoves.filter(candidate => candidate !== move)
  const rows = [
    [1, 4, 3, 0, 2], [2, 3, 0, 4, 1], [4, 0, 2, 1, 3],
    [1, 3, 4, 2, 0], [3, 2, 1, 0, 4], [2, 0, 1, 3, 4],
  ]
  const start = returning ? 3 : 0
  return {
    instructions: returning ? 'Use the rule you learned for this machine.' : 'See how the machine changes the tiles. Then try it on new tiles.',
    study: returning ? undefined : round.condition === 0
      ? [{ label: machine }, { label: `Swap the ${positions[move[0]]} and ${positions[move[1]]} tiles. Leave the others in place.` }]
      : [{ label: machine }, { label: 'Tiles in', tiles: sample }, { label: 'Tiles out', tiles: moveTiles(sample, move) }],
    questions: rows.slice(start, start + 3).map(row => {
      const input = row.map(index => tiles[index])
      return question('Which tiles come out?', { tiles: moveTiles(input, move) },
        shuffle(alternatives, random).slice(0, 2).map(option => ({ tiles: moveTiles(input, option) })), random,
        { context: machine, lines: [{ label: 'Tiles in', tiles: input }] })
    }),
  }
}

const wordForms = [
  ['zalven', 'tervik', 'esh'], ['mokvel', 'sarnek', 'iv'], ['rimdak', 'vespin', 'om'], ['telnuk', 'dovren', 'ak'],
  ['kedvar', 'nulpek', 'iv'], ['jovtek', 'melvun', 'esh'], ['bastik', 'neldum', 'ak'], ['wunvek', 'gorzal', 'om'],
]
const wordObjects = [[0, 1], [2, 3], [1, 2], [3, 4], [4, 0], [2, 1], [0, 3], [4, 2]]

function wordCard(round: Round, random: () => number): Card {
  const returning = round.id === 'word-recall'
  const [first, second, ending] = wordForms[round.form]
  const [one, two] = wordObjects[round.form].map(index => tiles[index])
  const other = tiles.find(tile => tile !== one && tile !== two)!
  const examples = [[first, one], [second, two], [first + ending, one]] as const
  const study = examples.map(([word, tile], index) => {
    const quantity = index === 2 ? 2 : 1
    return round.condition === 0
      ? { label: `${word} means ${quantity === 1 ? 'one' : 'two'} ${tile.label.toLowerCase()}${quantity === 2 ? 's' : ''}` }
      : { label: word, tiles: Array<Tile>(quantity).fill(tile) }
  })
  const questions = returning ? [
    question(`Which word means one ${one.label.toLowerCase()}?`, { label: first }, labels(second, first + ending), random,
      { lines: [{ tiles: [one] }] }),
    question(`Which word means one ${two.label.toLowerCase()}?`, { label: second }, labels(first, second + ending), random,
      { lines: [{ tiles: [two] }] }),
    question(`What does “${second + ending}” mean?`, { tiles: [two, two] }, [{ tiles: [two] }, { tiles: [one, one] }], random),
  ] : [
    question(`What does “${first}” mean?`, { tiles: [one] }, [{ tiles: [two] }, { tiles: [other] }], random),
    question(`What does “${second}” mean?`, { tiles: [two] }, [{ tiles: [one] }, { tiles: [other] }], random),
    question(`Which word means two ${two.label.toLowerCase()}s?`, { label: second + ending }, labels(first + ending, second), random,
      { lines: [{ tiles: [two, two] }] }),
  ]
  return {
    instructions: returning ? 'Use what you remember about these words.' : 'Learn the words. Look at what changes when there are two.',
    study: returning ? undefined : study,
    questions,
  }
}

function feedbackCard(round: Round, random: () => number): Card {
  return {
    instructions: 'One tile is wrong on each route. Use the note to fix it.',
    questions: [0, 1, 2].map((_, index) => {
      const target = shuffle(tiles, random).slice(0, 3)
      const wrongStep = (index + round.form) % 3
      const draft = [...target]
      draft[wrongStep] = tiles.find(tile => !target.includes(tile))!
      const hint = round.condition === 0 ? 'Compare the route with the plan.' : `The ${positions[wrongStep]} tile needs to change.`
      return question('Which tile is missing from the route?', { tiles: [target[wrongStep]] },
        target.filter((_, position) => position !== wrongStep).map(tile => ({ tiles: [tile] })), random,
        { context: hint, lines: [{ label: 'The plan', tiles: target }, { label: 'The route', tiles: draft }] })
    }),
  }
}

export function getCard(round: Round): Card {
  const random = seededRandom(round.optionSeed)
  const id = round.id
  if (isDisplay(id)) return readingCard(round, random)
  if (isAudio(id)) return audioCard(round, random)
  if (id === 'steps' || id === 'checklist') return planCard(round, random)
  if (id === 'switching') return sortingCard(round, random)
  if (id === 'rules' || id === 'rule-recall') return ruleCard(round, random)
  if (id === 'words' || id === 'word-recall') return wordCard(round, random)
  return feedbackCard(round, random)
}
