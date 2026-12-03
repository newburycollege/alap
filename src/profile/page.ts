import { decodeProfile, decodeProfileLink, encodeProfile } from './codec.ts'
import { cueIds, domains, emptyBuckets, mapDomains, packIds, type DomainId, type DomainScore, type PortableProfile } from './model.ts'
import '../styles/profile.css'

const tools = document.querySelector<HTMLElement>('[data-profile-tools]')!
const status = document.querySelector<HTMLElement>('[data-profile-status]')!
const linkForm = document.querySelector<HTMLFormElement>('[data-link-form]')!
const linkInput = linkForm.querySelector<HTMLInputElement>('#profile-link')!
const manualForm = document.querySelector<HTMLFormElement>('[data-manual-form]')!
const manualScores = manualForm.querySelector<HTMLElement>('[data-manual-scores]')!
const intro = document.querySelector<HTMLElement>('[data-profile-intro]')!
const result = document.querySelector<HTMLElement>('[data-profile-result]')!
const heading = result.querySelector<HTMLElement>('#profile-result-heading')!
const profileContext = result.querySelector<HTMLElement>('[data-profile-context]')!
const personaPanel = result.querySelector<HTMLDetailsElement>('[data-profile-persona-details]')!
const sharePanel = result.querySelector<HTMLDetailsElement>('[data-share-panel]')!
const persona = result.querySelector<HTMLElement>('[data-profile-persona]')!
const domainList = result.querySelector<HTMLElement>('[data-profile-domains]')!
const guide = document.querySelector<HTMLElement>('[data-profile-guide]')!
const strategySection = result.querySelector<HTMLElement>('[data-profile-strategies]')!
const strategyList = strategySection.querySelector<HTMLElement>('[data-profile-strategy-list]')!
const moreStrategies = result.querySelector<HTMLDetailsElement>('[data-more-strategies]')!
const moreStrategyList = moreStrategies.querySelector<HTMLElement>('[data-more-strategy-list]')!
const observations = result.querySelector<HTMLDetailsElement>('[data-profile-observations]')!
const observationList = observations.querySelector<HTMLElement>('[data-profile-cues]')!
const shareLink = result.querySelector<HTMLInputElement>('[data-share-link]')!
const showQr = result.querySelector<HTMLButtonElement>('[data-show-qr]')!
const hideFragment = result.querySelector<HTMLButtonElement>('[data-hide-fragment]')!
const qrPanel = result.querySelector<HTMLElement>('[data-profile-qr]')!
const qrStatus = result.querySelector<HTMLElement>('[data-qr-status]')!
let displayRequest = 0

for (const [id, { name, lower, upper }] of Object.entries(domains)) {
  const field = document.createElement('div')
  field.className = 'field'
  const label = document.createElement('label')
  label.htmlFor = `manual-${id}`
  label.textContent = name
  const poles = document.createElement('p')
  poles.id = `manual-poles-${id}`
  poles.className = 'small muted'
  poles.textContent = `0: ${lower}. 100: ${upper}.`
  const input = document.createElement('input')
  input.type = 'number'
  input.inputMode = 'numeric'
  input.id = label.htmlFor
  input.name = id
  input.required = true
  input.min = '0'
  input.max = '100'
  input.step = '1'
  input.setAttribute('aria-describedby', poles.id)
  field.append(label, poles, input)
  manualScores.append(field)
}

tools.hidden = false

function resetDisplay() {
  displayRequest++
  result.hidden = true
  intro.hidden = false
  guide.hidden = false
  qrPanel.hidden = true
  qrPanel.replaceChildren()
  qrStatus.textContent = ''
  showQr.disabled = false
  observations.open = false
  personaPanel.open = false
  sharePanel.open = false
  moreStrategies.open = false
}

function showInvalidLink() {
  status.textContent = 'That link didn’t open. Try pasting it again or scan the QR code.'
}

function listItem(text: string): HTMLLIElement {
  const item = document.createElement('li')
  item.textContent = text
  return item
}

function domainBar({ id, score, calibrated }: DomainScore & { id: DomainId }) {
  const row = document.createElement('li')
  row.dataset.domainTone = id
  const disclosure = document.createElement('details')
  disclosure.className = 'profile-bar'
  const summary = document.createElement('summary')
  const title = document.createElement('span')
  title.className = 'profile-bar-title'
  title.textContent = domains[id].name
  const value = document.createElement('span')
  value.className = 'profile-bar-score'
  value.textContent = `${score} of 100${calibrated ? ' (entered by you)' : ''}`
  const chevron = document.createElement('span')
  chevron.className = 'profile-bar-chevron'
  chevron.setAttribute('aria-hidden', 'true')

  const plot = document.createElement('span')
  plot.className = 'profile-bar-plot'
  plot.setAttribute('aria-hidden', 'true')
  plot.style.setProperty('--score', `${score}%`)
  const poles = document.createElement('span')
  poles.className = 'profile-bar-poles'
  const low = document.createElement('span')
  low.textContent = domains[id].lower
  const high = document.createElement('span')
  high.textContent = domains[id].upper
  poles.append(low, high)
  const position = document.createElement('span')
  position.className = 'visually-hidden'
  position.textContent = `Position ${score} of 100`
  summary.append(title, position, chevron, plot, poles)

  const description = document.createElement('p')
  description.className = 'profile-bar-description'
  description.textContent = guide.querySelector(`[data-domain-description="${id}"]`)?.textContent ?? ''
  const expanded = document.createElement('div')
  expanded.className = 'profile-bar-extra'
  expanded.append(description, value)
  disclosure.append(summary, expanded)
  row.append(disclosure)
  return row
}

async function showProfile(profile: PortableProfile, focus: boolean) {
  resetDisplay()
  status.textContent = ''
  const request = displayRequest
  try {
    const [{ describeProfile }, { cues }] = await Promise.all([
      import('./score.ts'), import('../data/scoring-model.ts'),
    ])
    if (request !== displayRequest) return
    const layers = describeProfile(profile)
    const link = new URL(location.pathname, location.origin)
    link.hash = encodeProfile(profile)
    shareLink.value = link.href
    hideFragment.hidden = location.hash !== link.hash

    profileContext.textContent = profile.packId === 'sla-core' ? 'Spanish practice' : 'Everyday learning'
    const summary = layers.persona
    personaPanel.hidden = !summary
    persona.textContent = summary
      ? `${summary.primary.title}${summary.secondary ? ` with a bit of ${summary.secondary.title}` : ''}.`
      : ''
    domainList.replaceChildren(...layers.equaliser.map(domainBar))

    const ideas = [...layers.conflicts, ...layers.strategies].map(({ id, title, personal }) => {
      const idea = document.createElement('li')
      const name = document.createElement('strong')
      name.textContent = id === 'predictable-variety' ? 'Keep the plan, mix up the tasks' : title
      const detail = document.createElement('p')
      detail.textContent = personal
      idea.append(name, detail)
      return idea
    })
    strategyList.replaceChildren(...ideas.slice(0, 2))
    moreStrategyList.replaceChildren(...ideas.slice(2))
    strategySection.hidden = !ideas.length
    moreStrategies.hidden = ideas.length <= 2
    observationList.replaceChildren(...cueIds.flatMap((id, index) => profile.buckets[index] ? [listItem(cues[id].label)] : []))
    observations.hidden = observationList.childElementCount === 0
    result.hidden = false
    intro.hidden = true
    guide.hidden = true
    if (focus) heading.focus()
  } catch {
    if (request === displayRequest) status.textContent = 'These results didn’t load. Try opening the link again.'
  }
}

function displayFragment() {
  if (location.hash === '#main-content') return
  if (!location.hash.startsWith('#p=')) {
    resetDisplay()
    status.textContent = ''
    return
  }
  const decoded = decodeProfile(location.hash)
  if (decoded.ok) {
    void showProfile(decoded.profile, false)
  } else {
    resetDisplay()
    showInvalidLink()
  }
}

function openProfile(profile: PortableProfile) {
  const fragment = encodeProfile(profile)
  history.replaceState(history.state, '', location.pathname + fragment)
  void showProfile(profile, true)
}

linkForm.addEventListener('submit', event => {
  event.preventDefault()
  const decoded = decodeProfileLink(linkInput.value)
  if (!decoded.ok) {
    showInvalidLink()
    return
  }
  linkInput.value = ''
  openProfile(decoded.profile)
})

manualForm.addEventListener('submit', event => {
  event.preventDefault()
  const values = new FormData(manualForm)
  const packId = packIds.find(id => id === values.get('pack'))
  if (!packId) return

  const domains = mapDomains(id => ({
    score: Number(values.get(id)), confidence: 0, calibrated: true,
  }))
  const profile: PortableProfile = {
    packId, domains, modifiers: [], buckets: emptyBuckets,
    flags: { atMode: false, audioSkipped: false, telemetryOptIn: false, personaHidden: false },
  }
  manualForm.reset()
  document.querySelector<HTMLDetailsElement>('[data-manual-entry]')!.open = false
  openProfile(profile)
})

hideFragment.addEventListener('click', () => {
  history.replaceState(history.state, '', location.pathname)
  hideFragment.hidden = true
  shareLink.focus()
})

showQr.addEventListener('click', async () => {
  const request = displayRequest
  showQr.disabled = true
  qrStatus.textContent = ''
  try {
    const { createQrGraphic, renderQrSvg } = await import('./qr.ts')
    if (request !== displayRequest) return
    const graphic = createQrGraphic(new URL(shareLink.value))
    qrPanel.replaceChildren(renderQrSvg(graphic))
    qrPanel.hidden = false
    qrStatus.textContent = 'QR code ready.'
  } catch {
    if (request === displayRequest) {
      showQr.disabled = false
      qrStatus.textContent = 'A QR code is unavailable for this address. You can still share the profile link.'
    }
  }
})

window.addEventListener('hashchange', displayFragment)
displayFragment()
