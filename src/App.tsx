import { useEffect, useRef, useState, type CSSProperties, type TouchEvent } from 'react'
import './App.css'
import { CloudProvider, useCloud } from './cloud'
import { JournalView } from './components/JournalView'
import { LinkSheet } from './components/LinkSheet'
import { Onboarding } from './components/Onboarding'
import { ProfileView } from './components/ProfileView'
import { SessionsView } from './components/SessionsView'
import { StatsView } from './components/StatsView'
import { TodayView } from './components/TodayView'
import { StoreProvider, useStore } from './store'

type Tab = 'today' | 'journal' | 'stats' | 'sessions' | 'profile'

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: "Aujourd'hui", icon: '✅' },
  { id: 'journal', label: 'Journal', icon: '📅' },
  { id: 'stats', label: 'Stats', icon: '📈' },
  { id: 'sessions', label: 'Séances', icon: '🏋️' },
  { id: 'profile', label: 'Profil', icon: '👤' },
]

/** Distance minimale (px) d'un balayage horizontal pour changer de page. */
const SWIPE_MIN = 70
/** Marge près des bords de l'écran : le geste « retour » du système y reste prioritaire. */
const SWIPE_EDGE = 24

/**
 * Un balayage ne change de page que s'il ne risque pas de gêner autre chose : pas dans un
 * champ, une fenêtre ouverte, ni une zone qui défile horizontalement (tableau des stats).
 */
function canSwipeFrom(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null
  while (el && el !== document.body) {
    if (el.matches('input, textarea, select, [role="dialog"], [data-no-swipe]')) return false
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth) return false
    el = el.parentElement
  }
  return true
}

function Shell() {
  const { ready, onboarded, finishOnboarding } = useStore()
  const cloud = useCloud()
  const [tab, setTabState] = useState<Tab>('today')
  // Sens de la transition : la page arrive de la droite si l'onglet est plus loin.
  const [forward, setForward] = useState(true)
  // Incrémenté quand on touche à nouveau l'onglet Journal : il revient à aujourd'hui.
  const [journalToday, setJournalToday] = useState(0)
  const swipe = useRef<{ x: number; y: number } | null>(null)

  // Changer d'onglet repart toujours en haut de page.
  const setTab = (next: Tab) => {
    if (next === tab) {
      if (next === 'journal') setJournalToday((n) => n + 1)
      else window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setForward(TABS.findIndex((t) => t.id === next) > TABS.findIndex((t) => t.id === tab))
    setTabState(next)
    window.scrollTo(0, 0)
  }

  // Déjà connecté sur cet appareil : les types viennent du compte, pas d'accueil.
  useEffect(() => {
    if (ready && !onboarded && cloud.user) finishOnboarding()
  }, [ready, onboarded, cloud.user, finishOnboarding])

  if (!ready) return <div className="loading">Chargement…</div>

  const showOnboarding = !onboarded && cloud.authReady && !cloud.user
  const activeIndex = TABS.findIndex((t) => t.id === tab)

  // Glisser à gauche / à droite = page suivante / précédente.
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0]
    const inside = t.clientX > SWIPE_EDGE && t.clientX < window.innerWidth - SWIPE_EDGE
    swipe.current = e.touches.length === 1 && inside && canSwipeFrom(e.target) ? { x: t.clientX, y: t.clientY } : null
  }
  const onTouchEnd = (e: TouchEvent) => {
    const start = swipe.current
    swipe.current = null
    if (!start) return
    const t = e.changedTouches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.8) return
    const next = TABS[activeIndex + (dx < 0 ? 1 : -1)]
    if (next) setTab(next.id)
  }

  return (
    <div className="app">
      <div className="safe-top-cover" aria-hidden="true" />
      <main
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => (swipe.current = null)}
      >
        {/* key : la page est remontée à chaque changement d'onglet, ce qui rejoue l'animation d'entrée */}
        <div key={tab} className={`page-anim ${forward ? 'from-right' : 'from-left'}`}>
          {tab === 'today' && <TodayView />}
          {tab === 'journal' && <JournalView todaySignal={journalToday} />}
          {tab === 'stats' && <StatsView />}
          {tab === 'sessions' && <SessionsView />}
          {tab === 'profile' && <ProfileView />}
        </div>
      </main>
      <nav className="tabbar" style={{ '--tabs': TABS.length, '--i': activeIndex } as CSSProperties}>
        <span className="tab-indicator" aria-hidden="true" />
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? 'active' : ''}
            aria-label={t.label}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            <span className="tab-icon" aria-hidden="true">
              {t.icon}
            </span>
          </button>
        ))}
      </nav>
      <LinkSheet />
      {showOnboarding && <Onboarding onLogin={() => setTab('profile')} />}
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <CloudProvider>
        <Shell />
      </CloudProvider>
    </StoreProvider>
  )
}
