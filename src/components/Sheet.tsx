import { useEffect, useRef, type ReactNode } from 'react'

/**
 * Fenêtre qui monte du bas (bottom sheet) :
 * - verrouille le défilement de la page derrière ;
 * - se cale sur la zone réellement visible (au-dessus du clavier sur mobile) ;
 * - se ferme au tap sur le fond ou avec Échap.
 */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const backdropRef = useRef<HTMLDivElement>(null)

  // Verrouillage du scroll de la page (méthode fiable aussi sur iOS).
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

  // Suit la zone visible : le clavier la réduit, iOS peut aussi la décaler.
  useEffect(() => {
    const el = backdropRef.current
    const vv = window.visualViewport
    if (!el || !vv) return
    const update = () => {
      el.style.setProperty('--vv-top', `${vv.offsetTop}px`)
      el.style.setProperty('--vv-height', `${vv.height}px`)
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
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div ref={backdropRef} className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="primary" onClick={onClose}>
            OK
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
