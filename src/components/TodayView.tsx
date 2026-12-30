import logo from '../assets/logo.png'
import { formatLong, fromKey, useTodayKey } from '../dates'
import { hasSession } from '../sessions'
import { useStore } from '../store'
import { EntryForm } from './EntryForm'
import { PageHeader } from './PageHeader'

export function TodayView() {
  const today = useTodayKey()
  const { entries } = useStore()

  const prefix = today.slice(0, 7)
  const sessionsThisMonth = Object.values(entries).filter(
    (e) => e.date.startsWith(prefix) && hasSession(e),
  ).length
  const year = fromKey(today).getFullYear()
  const sessionsThisYear = Object.values(entries).filter(
    (e) => e.date.startsWith(`${year}-`) && hasSession(e),
  ).length

  return (
    <section className="view">
      <PageHeader eyebrow="Aujourd'hui" title={formatLong(today)} capitalize>
        <img className="app-logo" src={logo} alt="Suivi Sport" />
      </PageHeader>

      {/* key : réinitialise les champs si le jour change */}
      <EntryForm key={today} date={today} />

      <div className="summary">
        <div>
          <strong>{sessionsThisMonth}</strong>
          <span>jour{sessionsThisMonth > 1 ? 's' : ''} de sport ce mois</span>
        </div>
        <div>
          <strong>{sessionsThisYear}</strong>
          <span>en {year}</span>
        </div>
      </div>
    </section>
  )
}
