import { formatLong, fromKey, useTodayKey } from '../dates'
import { hasSession } from '../sessions'
import { useStore } from '../store'
import { EntryForm } from './EntryForm'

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
      <header className="view-header">
        <p className="eyebrow">Aujourd'hui</p>
        <h1 className="today-title">{formatLong(today)}</h1>
      </header>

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
