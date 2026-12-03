export const pairCount = 4

export const comparisonIds = [
  'typeface', 'background', 'sound', 'pace', 'steps', 'checklist',
  'switching', 'rules', 'words', 'feedback', 'rule-recall', 'word-recall',
] as const
export type ComparisonId = typeof comparisonIds[number]
export type Condition = 0 | 1
export type Measure = 'references' | 'replays' | 'changes'

interface Comparison {
  name: string
  area: string
  tone: string
  conditions: readonly [string, string]
  next: readonly [string, string]
  measure: Measure
  time: boolean
  items: number
  description: string
}

export const comparisons: Record<ComparisonId, Comparison> = {
  typeface: {
    name: 'Reading font', area: 'Read a note', tone: 'D1', conditions: ['System sans-serif', 'Atkinson Hyperlegible'],
    next: ['Try your usual sans-serif font for a longer set of notes.', 'Try Atkinson Hyperlegible for notes or handouts.'],
    measure: 'references', time: true, items: 3,
    description: 'Find details in short notes. The font changes while the size, spacing and background stay the same.',
  },
  background: {
    name: 'Reading background', area: 'Read a note', tone: 'D1', conditions: ['Neutral background', 'Warm background'],
    next: ['Try a neutral background when you have a lot to read.', 'Try a warm background for a page of new material.'],
    measure: 'references', time: true, items: 3,
    description: 'Find details in short notes with two background colours. The font stays the same.',
  },
  sound: {
    name: 'Background voices', area: 'Listen for details', tone: 'D3', conditions: ['Quiet recording', 'Background voices'],
    next: ['Start with a clear recording or move to a quieter spot when listening.', 'Try low background voices during a listening task and check whether you still follow it easily.'],
    measure: 'replays', time: false, items: 3,
    description: 'Pick out details from short announcements with and without background voices.',
  },
  pace: {
    name: 'Listening pace', area: 'Listen for details', tone: 'D3', conditions: ['Original pace', 'Slower pace'],
    next: ['Try the original playback speed on a clear recording.', 'Try slowing new recordings slightly, then bring the pace up when you’re ready.'],
    measure: 'replays', time: false, items: 3,
    description: 'Pick out details from equally short announcements played at two speeds.',
  },
  steps: {
    name: 'Steps in small groups', area: 'Follow a plan', tone: 'D2', conditions: ['Steps together', 'One step at a time'],
    next: ['Try reading the whole plan before getting started.', 'Break a new set of instructions into one step at a time.'],
    measure: 'references', time: false, items: 3,
    description: 'Follow short plans presented together or one step at a time. Each plan asks you to do the same amount of work.',
  },
  checklist: {
    name: 'A plan you can see', area: 'Follow a plan', tone: 'D2', conditions: ['Plan available on request', 'Plan kept in view'],
    next: ['Try keeping the plan handy so you can bring it up when you need it.', 'Keep your checklist open while you work through a new task.'],
    measure: 'changes', time: true, items: 3,
    description: 'Use a short plan that either stays visible or can be reopened when you need it.',
  },
  switching: {
    name: 'Switching between tasks', area: 'Sort the cards', tone: 'D4', conditions: ['Grouped decisions', 'Alternating decisions'],
    next: ['Group similar steps before switching to a different kind of work.', 'Try alternating two kinds of practice in short rounds.'],
    measure: 'changes', time: true, items: 4,
    description: 'Sort cards by shape or pattern. The same number of decisions are grouped or alternate.',
  },
  rules: {
    name: 'Learning a new rule', area: 'Crack the pattern', tone: 'D5', conditions: ['Written rule', 'Worked example'],
    next: ['Start with a short rule, then try it on a new case.', 'Start with a worked example that shows what changes, then try a fresh case.'],
    measure: 'references', time: true, items: 3,
    description: 'Learn a symbol rule from words or from one worked example, then apply it to new symbols.',
  },
  words: {
    name: 'Learning new words', area: 'Build new words', tone: 'D6', conditions: ['Word meanings in text', 'Words paired with pictures'],
    next: ['Put a short plain-language meaning beside each new word.', 'Pair new words with a simple image or a concrete example.'],
    measure: 'references', time: true, items: 3,
    description: 'Learn invented words and an ending. Try the words in new combinations using the examples you were taught.',
  },
  feedback: {
    name: 'Feedback you can act on', area: 'Repair the route', tone: 'D7', conditions: ['General reminder', 'Specific hint'],
    next: ['Try a brief reminder of the goal before reviewing your work.', 'Ask for feedback that points to the exact step to change.'],
    measure: 'changes', time: true, items: 3,
    description: 'Fix sample routes after a general reminder or a hint about which step to look at.',
  },
  'rule-recall': {
    name: 'Using a rule again', area: 'What stuck?', tone: 'D5', conditions: ['Learned from a rule', 'Learned from an example'],
    next: ['Write a short rule in your own words, switch to another task, then try it on a fresh problem.', 'Keep one worked example. Try a fresh problem after working on something else.'],
    measure: 'changes', time: false, items: 3,
    description: 'Use rules you learned earlier on a fresh set of tiles, without the original examples.',
  },
  'word-recall': {
    name: 'Remembering words', area: 'What stuck?', tone: 'D6', conditions: ['Learned from text', 'Learned with pictures'],
    next: ['After doing something else, recall a short meaning for each new word and check it.', 'Pair each new word with a picture, then see what you can recall after another task.'],
    measure: 'changes', time: false, items: 3,
    description: 'Recall the invented words you learned earlier and use their endings in a different set of questions.',
  },
}

export const practiceComparisons = comparisonIds.slice(0, 10)
export const recallComparisons = ['rule-recall', 'word-recall'] as const
export const recallSources = { 'rule-recall': 'rules', 'word-recall': 'words' } as const
export const isRecall = (id: ComparisonId): id is typeof recallComparisons[number] => id === 'rule-recall' || id === 'word-recall'
export const isAudio = (id: ComparisonId) => id === 'sound' || id === 'pace'
export const isDisplay = (id: ComparisonId) => id === 'typeface' || id === 'background'
