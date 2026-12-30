import { useState, type CSSProperties } from 'react'
import logo from '../assets/logo.png'
import { buildStart, SPORTS, type SportId } from '../onboarding'
import { useStore } from '../store'
import { Sheet } from './Sheet'

/**
 * Première ouverture : on demande les sports pratiqués pour créer les séances et
 * exercices de départ (modifiables ensuite dans Profil). La salle donne une séance
 * par groupe musculaire (Dos, Bras…), chacune avec ses exercices.
 */
export function Onboarding({ onLogin }: { onLogin: () => void }) {
  const { finishOnboarding } = useStore()
  const [selected, setSelected] = useState<SportId[]>([])

  const toggle = (id: SportId) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  return (
    <Sheet
      title="Bienvenue 👋"
      onClose={() => finishOnboarding()}
      closeLabel="Passer"
      dismissible={false}
    >
      <img className="welcome-logo" src={logo} alt="" />
      <p className="hint sheet-intro">
        Quels sports pratiques-tu ? Coche-en autant que tu veux : tu pourras tout modifier
        ensuite dans Profil.
      </p>
      <div className="cat-grid">
        {SPORTS.map((s) => {
          const on = selected.includes(s.id)
          return (
            <button
              key={s.id}
              type="button"
              className={`cat-btn${on ? ' on' : ''}`}
              style={{ '--cat': s.color } as CSSProperties}
              aria-pressed={on}
              onClick={() => toggle(s.id)}
            >
              <span className="cat-check">{on ? '✓' : ''}</span>
              {s.label}
            </button>
          )
        })}
      </div>
      {selected.includes('salle') && (
        <p className="hint">
          Salle de sport : une séance par groupe musculaire (Dos, Pecs, Bras…), chacune avec ses
          exercices (tractions, squat…).
        </p>
      )}
      <div className="sheet-actions onboarding-actions">
        <button
          type="button"
          className="primary wide"
          onClick={() => finishOnboarding(buildStart(selected))}
          disabled={!selected.length}
        >
          OK
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            finishOnboarding()
            onLogin()
          }}
        >
          J’ai déjà un compte : me connecter
        </button>
      </div>
    </Sheet>
  )
}
