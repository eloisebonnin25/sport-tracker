import type { ReactNode } from 'react'

/**
 * En-tête commun à tous les onglets : titre à gauche, actions à droite.
 * `eyebrow` = petit libellé au-dessus (nom de l'onglet quand le titre est une date).
 */
export function PageHeader({
  title,
  eyebrow,
  capitalize,
  children,
}: {
  title: ReactNode
  eyebrow?: string
  capitalize?: boolean
  children?: ReactNode
}) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className={capitalize ? 'capitalize' : undefined}>{title}</h1>
      </div>
      {children && <div className="page-header-actions">{children}</div>}
    </header>
  )
}
