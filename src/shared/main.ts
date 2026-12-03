import '../styles/tokens.css'
import '../styles/site.css'

const storageKey = 'alap.display.v1'
const surfaces = ['system', 'light', 'cream', 'grey', 'dark'] as const
const fonts = ['system', 'lexend', 'atkinson', 'serif'] as const

interface Preferences {
  surface: typeof surfaces[number]
  typeface: typeof fonts[number]
  reduceMotion: boolean
}

const defaults: Preferences = { surface: 'system', typeface: 'system', reduceMotion: false }

function loadPreferences(): Preferences | null {
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === null) return null
    const { surface, typeface, reduceMotion } = JSON.parse(saved) as Partial<Preferences>
    if (surface && surfaces.includes(surface) && typeface && fonts.includes(typeface) &&
      typeof reduceMotion === 'boolean') {
      return { surface, typeface, reduceMotion }
    }
  } catch {
    // The browser may restrict storage, including in an embedded view.
  }
  return null
}

function applyPreferences({ surface, typeface, reduceMotion }: Preferences) {
  const { dataset } = document.documentElement
  dataset.surface = surface
  dataset.typeface = typeface
  dataset.motion = reduceMotion ? 'reduced' : 'system'
}

function initialiseSettings() {
  const dialog = document.querySelector<HTMLDialogElement>('[data-settings]')!
  const open = document.querySelector<HTMLButtonElement>('[data-open-settings]')!
  const surface = [...dialog.querySelectorAll<HTMLInputElement>('[name="surface"]')]
  const typeface = dialog.querySelector<HTMLSelectElement>('#typeface')!
  const reduceMotion = dialog.querySelector<HTMLInputElement>('[name="reduceMotion"]')!
  const remember = dialog.querySelector<HTMLInputElement>('[name="rememberDisplay"]')!
  const status = dialog.querySelector<HTMLElement>('[data-storage-status]')!
  const saved = loadPreferences()

  function setControls(preferences: Preferences) {
    for (const control of surface) control.checked = control.value === preferences.surface
    typeface.value = preferences.typeface
    reduceMotion.checked = preferences.reduceMotion
    applyPreferences(preferences)
  }

  function changePreferences() {
    const preferences: Preferences = {
      surface: (surface.find(control => control.checked)?.value ?? 'system') as Preferences['surface'],
      typeface: typeface.value as Preferences['typeface'],
      reduceMotion: reduceMotion.checked,
    }
    applyPreferences(preferences)
    if (!remember.checked) return

    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences))
      status.textContent = 'Display preferences saved on this device.'
    } catch {
      remember.checked = false
      status.textContent = 'Browser storage is unavailable. Preferences apply to this page.'
    }
  }

  setControls(saved ?? defaults)
  remember.checked = saved !== null
  open.hidden = false

  open.addEventListener('click', () => {
    const current = document.documentElement.dataset
    const currentSurface = surfaces.includes(current.surface as Preferences['surface']) ? current.surface : 'system'
    for (const control of surface) control.checked = control.value === currentSurface
    typeface.value = fonts.includes(current.typeface as Preferences['typeface']) ? current.typeface! : 'system'
    reduceMotion.checked = current.motion === 'reduced'
    dialog.showModal()
  })
  dialog.querySelectorAll('[data-close-settings]').forEach(button => {
    button.addEventListener('click', () => dialog.close())
  })
  dialog.addEventListener('close', () => open.focus())
  for (const control of [...surface, typeface, reduceMotion]) {
    control.addEventListener('change', changePreferences)
  }
  remember.addEventListener('change', () => {
    if (remember.checked) {
      changePreferences()
      return
    }
    try {
      localStorage.removeItem(storageKey)
      status.textContent = 'Saved display preferences cleared from this device.'
    } catch {
      status.textContent = 'The browser did not allow access to saved preferences.'
    }
  })
  dialog.querySelector('[data-reset-settings]')!.addEventListener('click', () => {
    setControls(defaults)
    changePreferences()
  })
}

initialiseSettings()

if (window.self !== window.top) {
  document.querySelector<HTMLElement>('[data-embed-banner]')!.hidden = false
  document.querySelector<HTMLAnchorElement>('[data-full-tab]')!.href = window.location.href
}
