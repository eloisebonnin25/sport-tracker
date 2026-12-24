import { useEffect, useState, type CSSProperties } from 'react'
import './App.css'
import { CloudProvider, useCloud } from './cloud'
import { JournalView } from './components/JournalView'
import { LinkSheet } from './components/LinkSheet'
import { Onboarding } from './components/Onboarding'
import { ProfileView } from './components/ProfileView'
import { StatsView } from './components/StatsView'
import { TodayView } from './components/TodayView'
import { StoreProvider, useStore } from './store'

type Tab = 'today' | 'journal' | 'stats' | 'profile'

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'today', label: "Aujourd'hui", icon: '✅' },
  { id: 'journal', label: 'Journal', icon: '📅' },
  { id: 'stats', label: 'Stats', icon: '📈' },
  { id: 'profile', label: 'Profil', icon: '👤' },
]

function Shell() {
  const { ready, onboarded, finishOnboarding } = useStore()
  const cloud = useCloud()
  const [tab, setTabState] = useState<Tab>('today')
  // Sens de la transition : la page arrive de la droite si l'onglet est plus loin.
  const [forward, setForward] = useState(true)
  // Incrémenté quand on touche à nouveau l'onglet Journal : il revient à aujourd'hui.
  const [journalToday, setJournalToday] = useState(0)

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

  return (
    <div className="app">
      <div className="safe-top-cover" aria-hidden="true" />
      <main>
        {/* key : la page est remontée à chaque changement d'onglet, ce qui rejoue l'animation d'entrée */}
        <div key={tab} className={`page-anim ${forward ? 'from-right' : 'from-left'}`}>
          {tab === 'today' && <TodayView />}
          {tab === 'journal' && <JournalView todaySignal={journalToday} />}
          {tab === 'stats' && <StatsView />}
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
