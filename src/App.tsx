import { useEffect, useState } from 'react'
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

  // Changer d'onglet repart toujours en haut de page.
  const setTab = (next: Tab) => {
    setTabState(next)
    window.scrollTo(0, 0)
  }

  // Déjà connecté sur cet appareil : les types viennent du compte, pas d'accueil.
  useEffect(() => {
    if (ready && !onboarded && cloud.user) finishOnboarding()
  }, [ready, onboarded, cloud.user, finishOnboarding])

  if (!ready) return <div className="loading">Chargement…</div>

  const showOnboarding = !onboarded && cloud.authReady && !cloud.user

  return (
    <div className="app">
      <div className="safe-top-cover" aria-hidden="true" />
      <main>
        {tab === 'today' && <TodayView />}
        {tab === 'journal' && <JournalView />}
        {tab === 'stats' && <StatsView />}
        {tab === 'profile' && <ProfileView />}
      </main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? 'active' : ''}
            onClick={() => setTab(t.id)}
          >
            <span className="tab-icon">{t.icon}</span>
            {t.label}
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
