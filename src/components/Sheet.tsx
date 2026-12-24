import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const CLOSE_DISTANCE = 90
/** Zone visible réduite d'au moins ça (px) = clavier ouvert. */
const KEYBOARD_MIN = 120

/**
 * Fenêtre qui monte du bas :
 * - verrouille le défilement de la page derrière ;
 * - se cale sur la zone visible, juste au-dessus du clavier ;
 * - garde le champ en cours de saisie visible ;
 * - se ferme par glissement vers le bas, tap sur le fond ou Échap.
 */
export function Sheet({
  title,
  onClose,
  closeLabel = 'OK',
  dismissible = true,
  children,
}: {
  title: string
  onClose: () => void
  closeLabel?: string
  /** Faux : ni tap sur le fond, ni glissement, ni Échap (seul le bouton ferme). */
  dismissible?: boolean
  children: ReactNode
}) {
  const backdropRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const drag = useRef({ startY: 0, active: false, moved: 0 })

  // Verrouillage du scroll de la page (fiable aussi sur iOS).
  useEffect(() => {
    const y = window.scrollY
    const style = document.body.style
    const prev = { position: style.position, top: style.top, width: style.width }
    style.position = 'fixed'
    style.top = `-${y}px`
    style.width = '100%'
    return () => {
      style.position = prev.position
      style.top = prev.top
      style.width = prev.width
      window.scrollTo(0, y)
    }
  }, [])

  // Garde le champ actif visible dans la fenêtre (le clavier la réduit).
  useEffect(() => {
    const sheet = sheetRef.current
    if (!sheet) return
    const reveal = () => {
      const active = document.activeElement
      if (!(active instanceof HTMLElement) || !sheet.contains(active)) return
      const top = active.getBoundingClientRect().top - sheet.getBoundingClientRect().top
      sheet.scrollTo({
        top: Math.max(0, sheet.scrollTop + top - sheet.clientHeight * 0.28),
        behavior: 'smooth',
      })
    }
    const onFocus = () => {
      window.setTimeout(reveal, 60)
      window.setTimeout(reveal, 400) // après l'animation du clavier
    }
    sheet.addEventListener('focusin', onFocus)
    const vv = window.visualViewport
    vv?.addEventListener('resize', reveal)
    return () => {
      sheet.removeEventListener('focusin', onFocus)
      vv?.removeEventListener('resize', reveal)
    }
  }, [])

  // Suit la zone visible : le clavier la réduit, iOS peut aussi la décaler.
  // Clavier fermé : la fenêtre se pose au-dessus de la barre d'onglets ; ouvert : au-dessus du clavier.
  useEffect(() => {
    const el = backdropRef.current
    if (!el) return
    const vv = window.visualViewport
    if (!vv) {
      el.classList.add('above-tabs')
      return
    }
    const update = () => {
      el.style.setProperty('--vv-top', `${vv.offsetTop}px`)
      el.style.setProperty('--vv-height', `${vv.height}px`)
      el.classList.toggle('above-tabs', window.innerHeight - vv.height < KEYBOARD_MIN)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])

  useEffect(() => {
    if (!dismissible) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, dismissible])

  const onPointerDown = (e: React.PointerEvent) => {
    if (!dismissible) return
    const target = e.target as HTMLElement
    if (target.closest('button, input, textarea')) return
    if (!target.closest('.sheet-handle, .sheet-head')) return
    drag.current = { startY: e.clientY, active: true, moved: 0 }
    sheetRef.current?.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current.active) return
    const dy = Math.max(0, e.clientY - drag.current.startY)
    drag.current.moved = dy
    const sheet = sheetRef.current
    if (!sheet) return
    sheet.style.transition = 'none'
    sheet.style.transform = `translateY(${dy}px)`
  }

  const onPointerUp = () => {
    if (!drag.current.active) return
    drag.current.active = false
    const sheet = sheetRef.current
    if (!sheet) return
    sheet.style.transition = 'transform .2s ease'
    if (drag.current.moved > CLOSE_DISTANCE) {
      sheet.style.transform = 'translateY(110%)'
      window.setTimeout(onClose, 180)
    } else {
      sheet.style.transform = ''
    }
  }

  // Rendue directement dans <body> : rien dans la page (animation, défilement) ne peut la décaler.
  return createPortal(
    <div
      ref={backdropRef}
      className="sheet-backdrop above-tabs"
      onClick={dismissible ? onClose : undefined}
    >
      <div
        ref={sheetRef}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div className="sheet-handle" aria-hidden="true">
          <span />
        </div>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="primary" onClick={onClose}>
            {closeLabel}
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
