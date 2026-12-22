import { useState } from 'react'
import { buildTypes, SPORTS, type GymMode, type SportId } from '../onboarding'
import { useStore } from '../store'
import { Sheet } from './Sheet'

/** Aperçu d'une case cochée, comme dans l'écran du jour. */
function MiniCheck({ label, color }: { label: string; color: string }) {
  return (
    <span className="mini-check" style={{ background: color }}>
      ✓ {label}
    </span>
  )
}

/**
 * Première ouverture : on demande les sports pratiqués pour créer les types de
 * séance de départ (modifiables ensuite dans Profil).
 */
export function Onboarding({ onLogin }: { onLogin: () => void }) {
  const { finishOnboarding } = useStore()
  const [step, setStep] = useState<'sports' | 'gym'>('sports')
  const [selected, setSelected] = useState<SportId[]>([])
  const [gymMode, setGymMode] = useState<GymMode>('session')

  const toggle = (id: SportId) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))

  const finish = () => finishOnboarding(buildTypes(selected, gymMode))

  const next = () => {
    if (selected.includes('salle')) setStep('gym')
    else finish()
  }

  if (step === 'gym') {
    return (
      <Sheet title="Salle de sport" onClose={finish} closeLabel="OK" dismissible={false}>
        <p className="hint sheet-intro">Comment préfères-tu noter tes séances de salle ?</p>
        <div className="choice-cards">
          <button
            type="button"
            className={`choice-card${gymMode === 'session' ? ' on' : ''}`}
            aria-pressed={gymMode === 'session'}
            onClick={() => setGymMode('session')}
          >
            <strong>Une case « Salle de sport »</strong>
            <span>Tu coches la séance, puis ce que tu as travaillé : dos, bras, jambes…</span>
            <span className="choice-preview">
              <MiniCheck label="Salle de sport" color="#3b82f6" />
              <span className="mini-chips">
                <span className="mini-chip on">Dos</span>
                <span className="mini-chip on">Bras</span>
                <span className="mini-chip">Jambes</span>
              </span>
            </span>
          </button>
          <button
            type="button"
            className={`choice-card${gymMode === 'muscles' ? ' on' : ''}`}
            aria-pressed={gymMode === 'muscles'}
            onClick={() => setGymMode('muscles')}
          >
            <strong>Une case par groupe musculaire</strong>
            <span>Tu coches Dos, Bras, Jambes…, puis les exercices faits : squat, curl…</span>
            <span className="choice-preview">
              <span className="mini-row">
                <MiniCheck label="Jambes" color="#0d9488" />
                <MiniCheck label="Bras" color="#ea580c" />
              </span>
              <span className="mini-chips">
                <span className="mini-chip on">Squat</span>
                <span className="mini-chip">Presse</span>
                <span className="mini-chip on">Curl biceps</span>
              </span>
            </span>
          </button>
        </div>
        <div className="sheet-actions">
          <button type="button" className="primary wide" onClick={finish}>
            C’est parti
          </button>
          <button type="button" className="link" onClick={() => setStep('sports')}>
            ← Retour
          </button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet
      title="Bienvenue 👋"
      onClose={() => finishOnboarding()}
      closeLabel="Passer"
      dismissible={false}
    >
      <p className="hint sheet-intro">
        Quels sports pratiques-tu ? Coche-en autant que tu veux : tu pourras tout modifier
        ensuite dans Profil.
      </p>
      <div className="cat-grid">
        {SPORTS.map((s) => {
          const on = selected.includes(s.id as SportId)
          return (
            <button
              key={s.id}
              type="button"
              className={`cat-btn${on ? ' on' : ''}`}
              style={{ '--cat': s.color } as React.CSSProperties}
              aria-pressed={on}
              onClick={() => toggle(s.id as SportId)}
            >
              <span className="cat-check">{on ? '✓' : ''}</span>
              {s.label}
            </button>
          )
        })}
      </div>
      <div className="sheet-actions onboarding-actions">
        <button type="button" className="primary wide" onClick={next} disabled={!selected.length}>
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
