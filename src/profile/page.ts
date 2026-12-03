import { comparisonIds, comparisons, isRecall, pairCount, practiceComparisons, recallComparisons, type ComparisonId, type Measure } from '../assessment/design.ts'
import { direction, maxActions, type EvidenceProfile, type Finding } from '../assessment/evidence.ts'
import { domains, type PortableProfile } from './model.ts'
import { encodeProfile } from './codec.ts'
import { decodeResultsLink, encodeEvidenceProfile } from './evidence-codec.ts'
import { exampleProfile } from './example.ts'
import '../styles/profile.css'

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const tools = find('[data-profile-tools]')
const intro = find('[data-profile-intro]')
const view = find('[data-profile-result]')
const heading = find('#profile-result-heading')
const caption = find('[data-profile-caption]')
const content = find('[data-profile-findings]')
const tips = find('[data-profile-tips]')
const tipsList = find('[data-tips-list]')
const more = find<HTMLDetailsElement>('[data-more-tips]')
const moreList = find('[data-more-list]')
const sharePanel = find<HTMLDetailsElement>('[data-share-panel]')
const shareLink = find<HTMLInputElement>('[data-share-link]')
const showQr = find<HTMLButtonElement>('[data-show-qr]')
const hideFragment = find<HTMLButtonElement>('[data-hide-fragment]')
const qrPanel = find('[data-profile-qr]')
const qrStatus = find('[data-qr-status]')
const status = find('[data-profile-status]')
const linkForm = find<HTMLFormElement>('[data-link-form]')
const linkInput = find<HTMLInputElement>('#profile-link')
let request = 0

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const item = document.createElement(tag)
  if (text) item.textContent = text
  if (className) item.className = className
  return item
}

const measures: Record<Measure, { title: string; fewer: string }> = {
  references: { title: 'Times the reference was opened again', fewer: 'fewer returns to the reference' },
  replays: { title: 'Replays', fewer: 'fewer replays' },
  changes: { title: 'Answers changed before moving on', fewer: 'fewer changes to answers' },
}

function statement(id: ComparisonId, finding: Finding) {
  const comparison = comparisons[id]
  const result = direction(finding.kind)
  if (result) {
    const support = comparison.conditions[result.condition]
    if (result.measure === 'outcome') return `${support} · More details picked out`
    const difference = result.measure === 'time' ? 'less time' : measures[comparison.measure].fewer
    return `${support} · Same outcome with ${difference}`
  }
  if (finding.kind === 'untried') return 'No matched rounds'
  if (finding.kind === 'partial') return `${finding.pairs} of ${pairCount} matched pairs`
  if (finding.kind === 'low') return 'Both sets of cards were hard to complete'
  if (finding.kind === 'similar') {
    const total = finding.pairs * comparison.items
    return Math.min(...finding.correct) >= Math.ceil(total * .85)
      ? 'Completed most of the task in both conditions' : 'Similar results across the pairs'
  }
  return 'Small or mixed differences across pairs'
}

function evidenceRow(label: string, correct: number, total: number, actions: number) {
  const row = element('div', undefined, 'evidence-row')
  const name = element('dt', label)
  const values = element('dd')
  values.append(element('span', `${correct} of ${total} picked out`), element('span', `${actions} recorded`, 'small muted'))
  const plot = element('span', undefined, 'evidence-plot')
  plot.setAttribute('aria-hidden', 'true')
  plot.style.setProperty('--fill', `${correct / total * 100}%`)
  row.append(name, plot, values)
  return row
}

function findingCard(id: ComparisonId, finding: Finding, comparisonNote?: string) {
  const comparison = comparisons[id]
  const item = element('details', undefined, 'profile-bar finding-card')
  item.dataset.domainTone = comparison.tone
  item.dataset.finding = id
  const summary = element('summary')
  const text = element('span', undefined, 'finding-title')
  const name = element('strong', comparison.name)
  text.append(name, element('span', statement(id, finding), 'small muted'))
  const chevron = element('span', undefined, 'profile-bar-chevron')
  chevron.setAttribute('aria-hidden', 'true')
  summary.append(text, chevron)
  const evidence = element('div', undefined, 'profile-bar-extra')
  evidence.append(element('p', comparison.description))
  if (finding.pairs) {
    const title = element('p', `${finding.pairs} of ${pairCount} matched pairs`, 'small muted')
    const rows = element('dl', undefined, 'evidence-rows')
    const total = finding.pairs * comparison.items
    comparison.conditions.forEach((label, index) => rows.append(evidenceRow(label, finding.correct[index], total, finding.actions[index])))
    const measure = measures[comparison.measure]
    evidence.append(title, rows, element('p', `Recorded actions are ${measure.title.toLowerCase()}, up to ${maxActions} per card.`, 'small muted'))
  } else {
    const detail = isRecall(id)
      ? 'A recall comparison uses two completed learning cards and their matching recall cards.'
      : 'We need a completed card in both conditions to compare a pair.'
    evidence.append(element('p', detail, 'small muted'))
  }
  const result = direction(finding.kind)
  if (comparisonNote) evidence.append(element('p', comparisonNote))
  else if (result) evidence.append(element('p', comparison.next[result.condition]))
  item.append(summary, evidence)
  return item
}

function showTips(ideas: string[]) {
  tips.hidden = ideas.length === 0
  tipsList.replaceChildren(...ideas.slice(0, 2).map(idea => element('li', idea)))
  more.hidden = ideas.length <= 2
  more.open = false
  moreList.replaceChildren(...ideas.slice(2).map(idea => element('li', idea)))
}

function renderEvidence(profile: EvidenceProfile) {
  heading.textContent = 'Your learning profile'
  caption.textContent = profile.example ? 'Example profile' : profile.recall === 'same-session' ? 'Results from this assessment' : 'Results from a previous version'
  find('#comparisons-heading').textContent = 'Your activity findings'
  find('[data-profile-explanation]').hidden = false
  const byId = (id: ComparisonId) => profile.findings[comparisonIds.indexOf(id)]
  const delayed = (id: ComparisonId) => id === 'rules' ? 'rule-recall' : id === 'words' ? 'word-recall' : null
  const toTry = comparisonIds.flatMap(id => {
    const result = direction(byId(id).kind)
    if (!result) return []
    const recall = delayed(id)
    if (recall && direction(byId(recall).kind)) return []
    return [comparisons[id].next[result.condition]]
  })
  showTips([...new Set(toTry)])
  const cards = element('div', undefined, 'profile-bars')
  for (const id of practiceComparisons) {
    const later = delayed(id)
    const immediate = direction(byId(id).kind)
    const recalled = later ? direction(byId(later).kind) : null
    const note = immediate && recalled && immediate.condition !== recalled.condition
      ? 'A different method helped during recall. See what you remembered below.' : undefined
    cards.append(findingCard(id, byId(id), note))
  }
  content.replaceChildren(cards)
  if (profile.recall === 'none') return
  const memory = element('div', undefined, 'profile-recall')
  const explanation = profile.recall === 'same-session'
    ? 'These puzzles checked what you could use after doing other activities in the same assessment.'
    : 'This earlier version checked what you remembered on a separate visit.'
  memory.append(element('h3', 'What you remembered'), element('p', explanation, 'muted'))
  const recall = element('div', undefined, 'profile-bars')
  for (const id of recallComparisons) recall.append(findingCard(id, byId(id)))
  memory.append(recall)
  content.append(memory)
}

async function renderLegacy(profile: PortableProfile, current: number) {
  const { describeProfile } = await import('./score.ts')
  if (current !== request) return false
  heading.textContent = 'Earlier ALAP profile'
  caption.textContent = 'Results from a previous version'
  find('#comparisons-heading').textContent = 'Earlier results'
  find('[data-profile-explanation]').hidden = true
  const described = describeProfile(profile)
  showTips([...described.conflicts, ...described.strategies].map(item => item.personal))
  const list = element('div', undefined, 'profile-bars')
  for (const entry of described.equaliser) {
    const card = element('details', undefined, 'profile-bar finding-card')
    card.dataset.domainTone = entry.id
    const summary = element('summary')
    const marker = element('span', undefined, 'profile-bar-chevron')
    marker.setAttribute('aria-hidden', 'true')
    const plot = element('span', undefined, 'profile-bar-plot')
    plot.setAttribute('aria-hidden', 'true')
    plot.style.setProperty('--score', `${entry.score}%`)
    summary.append(element('strong', domains[entry.id].name), marker, plot)
    const extra = element('div', undefined, 'profile-bar-extra')
    extra.append(element('p', `${domains[entry.id].lower} / ${domains[entry.id].upper}`),
      element('p', `${entry.score} of 100${entry.calibrated ? ' (entered by you)' : ''}`, 'small muted'))
    card.append(summary, extra)
    list.append(card)
  }
  content.replaceChildren(list)
  return true
}

function beginDisplay(show: boolean) {
  const current = ++request
  qrPanel.hidden = true
  qrPanel.replaceChildren()
  qrStatus.textContent = ''
  status.textContent = ''
  showQr.disabled = false
  sharePanel.open = false
  if (!show) {
    view.hidden = true
    intro.hidden = false
    tools.hidden = false
  }
  return current
}

async function showProfile(decoded: NonNullable<ReturnType<typeof decodeResultsLink>>, focus: boolean) {
  const current = beginDisplay(true)
  try {
    if (decoded.format === 'evidence') renderEvidence(decoded.profile)
    else if (!await renderLegacy(decoded.profile, current)) return
    const link = new URL(location.pathname, location.origin)
    link.hash = decoded.format === 'evidence' ? encodeEvidenceProfile(decoded.profile) : encodeProfile(decoded.profile)
    shareLink.value = link.href
    hideFragment.hidden = !location.hash.startsWith('#p=')
    view.hidden = false
    intro.hidden = true
    tools.hidden = true
    if (focus) heading.focus()
  } catch {
    if (current === request) showInvalid('This profile didn’t load. Try opening the link again.')
  }
}

function showInvalid(message = 'That link didn’t open. Try pasting it again.') {
  beginDisplay(false)
  status.textContent = message
}

function route() {
  if (location.hash === '#main-content') return
  if (location.hash === '#example') {
    void showProfile({ format: 'evidence', profile: exampleProfile() }, true)
    return
  }
  if (!location.hash.startsWith('#p=')) {
    beginDisplay(false)
    return
  }
  const decoded = decodeResultsLink(location.hash)
  if (decoded) void showProfile(decoded, false)
  else showInvalid()
}

linkForm.addEventListener('submit', event => {
  event.preventDefault()
  const decoded = decodeResultsLink(linkInput.value)
  if (!decoded) return showInvalid()
  const hash = decoded.format === 'evidence' ? encodeEvidenceProfile(decoded.profile) : encodeProfile(decoded.profile)
  history.replaceState(history.state, '', location.pathname + hash)
  linkInput.value = ''
  void showProfile(decoded, true)
})

find('[data-open-another]').addEventListener('click', event => {
  event.preventDefault()
  history.replaceState(history.state, '', location.pathname)
  beginDisplay(false)
  linkInput.focus()
})

hideFragment.addEventListener('click', () => {
  history.replaceState(history.state, '', location.pathname)
  hideFragment.hidden = true
  shareLink.focus()
})

showQr.addEventListener('click', async () => {
  const current = request
  showQr.disabled = true
  qrStatus.textContent = ''
  try {
    const { createQrGraphic, renderQrSvg } = await import('./qr.ts')
    if (current !== request) return
    qrPanel.replaceChildren(renderQrSvg(createQrGraphic(new URL(shareLink.value))))
    qrPanel.hidden = false
    qrStatus.textContent = 'QR code ready.'
  } catch {
    if (current === request) {
      showQr.disabled = false
      qrStatus.textContent = 'The QR code didn’t load. You can still share the profile link.'
    }
  }
})

window.addEventListener('hashchange', route)
route()
