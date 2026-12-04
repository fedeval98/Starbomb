let wowheadPromise = null

export function ensureWowheadTooltips() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve()
  }
  if (window.$WowheadPower) {
    return Promise.resolve()
  }
  if (wowheadPromise) {
    return wowheadPromise
  }

  window.whTooltips = { colorLinks: false, iconizeLinks: false, renameLinks: false }

  wowheadPromise = new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://wow.zamimg.com/js/tooltips.js'
    script.async = true
    script.onload = () => {
      try {
        window.$WowheadPower?.refreshLinks?.()
      } catch {
        // Ignorar si Wowhead todavía está inicializando sus listeners
      }
      resolve()
    }
    script.onerror = () => resolve()
    document.head.appendChild(script)
  })

  return wowheadPromise
}

export function installOnDemandWowheadTooltips() {
  if (typeof document === 'undefined') return

  let triggered = false
  const handleIntent = (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const link = target.closest('a[href*="wowhead.com"]')
    if (!link) return

    if (!triggered) {
      triggered = true
      document.removeEventListener('pointerover', handleIntent, true)
      document.removeEventListener('focusin', handleIntent, true)
      ensureWowheadTooltips().then(() => {
        if (link.matches(':hover')) {
          link.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true }))
        }
      })
    }
  }

  document.addEventListener('pointerover', handleIntent, { capture: true, passive: true })
  document.addEventListener('focusin', handleIntent, { capture: true, passive: true })
}
