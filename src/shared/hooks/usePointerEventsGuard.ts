import { useEffect } from 'react'

const OPEN_LAYER = '[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"],[role="menu"][data-state="open"],[data-radix-popper-content-wrapper]'

/**
 * Radix sets `pointer-events: none` on <body> while a modal layer is open. When a
 * dialog is opened from a context or dropdown menu item, the menu's cleanup can run
 * after the dialog's and leave it set: the window looks frozen and no button responds
 * until restart. This clears it whenever no modal layer is actually open.
 */
export function usePointerEventsGuard(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const check = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        if (document.body.style.pointerEvents === 'none' && !document.querySelector(OPEN_LAYER)) {
          document.body.style.pointerEvents = ''
        }
      }, 250)
    }
    const observer = new MutationObserver(check)
    // Portals are direct children of <body>; Radix writes the style attribute on it.
    observer.observe(document.body, { childList: true, attributes: true, attributeFilter: ['style'] })
    window.addEventListener('focus', check)
    return () => {
      observer.disconnect()
      window.removeEventListener('focus', check)
      if (timer) clearTimeout(timer)
    }
  }, [])
}
