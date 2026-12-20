import { useEffect, useMemo, useRef, useState } from 'react'
import {
  formatLong,
  formatWeekday,
  fromKey,
  monthKeys,
  monthName,
  useTodayKey,
} from '../dates'
import { hasSession, summarize } from '../sessions'
import { useStore } from '../store'
import { EntryForm } from './EntryForm'
import { PageHeader } from './PageHeader'
import { Sheet } from './Sheet'

/** Équivalent d'une feuille "Suivi 20XX" : un mois à la fois, un jour par ligne. */
export function JournalView() {
  const today = useTodayKey()
  const { entries, types } = useStore()
  const [year, setYear] = useState(() => fromKey(today).getFullYear())
  const [month, setMonth] = useState(() => fromKey(today).getMonth())
  const [editing, setEditing] = useState<string | null>(null)
  const todayRef = useRef<HTMLButtonElement | null>(null)

  const keys = useMemo(() => monthKeys(year, month), [year, month])

  const go = (delta: number) => {
    const d = new Date(year, month + delta, 1)
    setYear(d.getFullYear())
    setMonth(d.getMonth())
  }

  useEffect(() => {
    todayRef.current?.scrollIntoView({ block: 'center' })
  }, [year, month])

  const totals = types.map((t) => ({
    ...t,
    count: keys.filter((k) => entries[k] && t.id in entries[k].sessions).length,
  }))
  const sessions = keys.filter((k) => hasSession(entries[k])).length

  return (
    <section className="view">
      <PageHeader eyebrow="Journal" title={`${monthName(month)} ${year}`} capitalize>
        <button
          type="button"
          className="round-btn"
          onClick={() => go(-1)}
          aria-label="Mois précédent"
        >
          ‹
        </button>
        <button
          type="button"
          className="round-btn"
          onClick={() => go(1)}
          aria-label="Mois suivant"
        >
          ›
        </button>
      </PageHeader>

      <div className="totals">
        <span className="sessions-pill">
          {sessions} jour{sessions > 1 ? 's' : ''} de sport
        </span>
        {totals
          .filter((t) => t.count > 0)
          .map((t) => (
            <span key={t.id} className="total-chip" style={{ background: t.color }}>
              {t.label} {t.count}
            </span>
          ))}
      </div>

      <ul className="day-list">
        {keys.map((k) => {
          const e = entries[k]
          const isToday = k === today
          const trained = hasSession(e)
          const d = fromKey(k)
          return (
            <li key={k}>
              <button
                type="button"
                ref={isToday ? todayRef : undefined}
                className={`day-row${isToday ? ' today' : ''}`}
                onClick={() => setEditing(k)}
              >
                <span className={`day-date${trained ? ' trained' : ''}`}>
                  <small>{formatWeekday(k)}</small>
                  {d.getDate()}
                </span>
                <span className="day-body">
                  <span className="dots">
                    {types
                      .filter((t) => e && t.id in e.sessions)
                      .map((t) => {
                        const details = summarize(t, e!.sessions[t.id])
                        return (
                          <span key={t.id} className="tag" style={{ background: t.color }}>
                            {[t.label, ...details].join(' · ')}
                          </span>
                        )
                      })}
                  </span>
                  {types
                    .filter((t) => e?.sessions[t.id]?.note)
                    .map((t) => (
                      <span key={t.id} className="day-note">
                        {t.label} : {e!.sessions[t.id].note}
                      </span>
                    ))}
                  {e?.note && <span className="day-note">{e.note}</span>}
                </span>
                {e?.weight !== undefined && (
                  <span className="day-weight">
                    {String(e.weight).replace('.', ',')} kg
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>

      {editing && (
        <Sheet title={formatLong(editing)} onClose={() => setEditing(null)}>
          <EntryForm key={editing} date={editing} />
        </Sheet>
      )}
    </section>
  )
}
