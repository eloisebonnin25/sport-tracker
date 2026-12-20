import { useEffect, useMemo, useRef, useState } from 'react'
import {
  formatLong,
  formatWeekday,
  fromKey,
  monthKeys,
  monthName,
  useTodayKey,
} from '../dates'
import { useStore } from '../store'
import { EntryForm } from './EntryForm'

/** Équivalent d'une feuille "Suivi 20XX" : un mois à la fois, un jour par ligne. */
export function JournalView() {
  const today = useTodayKey()
  const { entries, categories } = useStore()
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

  const totals = categories.map((c) => ({
    ...c,
    count: keys.filter((k) => entries[k]?.done.includes(c.id)).length,
  }))
  const sessions = keys.filter((k) => (entries[k]?.done.length ?? 0) > 0).length

  return (
    <section className="view">
      <header className="month-nav">
        <button type="button" onClick={() => go(-1)} aria-label="Mois précédent">
          ‹
        </button>
        <h1>
          {monthName(month)} {year}
        </h1>
        <button type="button" onClick={() => go(1)} aria-label="Mois suivant">
          ›
        </button>
      </header>

      <div className="totals">
        <span className="sessions-pill">
          {sessions} séance{sessions > 1 ? 's' : ''}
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
          const trained = (e?.done.length ?? 0) > 0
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
                    {e?.done.map((id) => {
                      const c = categories.find((x) => x.id === id)
                      return c ? (
                        <span
                          key={id}
                          className="tag"
                          style={{ background: c.color }}
                        >
                          {c.label}
                        </span>
                      ) : null
                    })}
                  </span>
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
        <div className="sheet-backdrop" onClick={() => setEditing(null)}>
          <div className="sheet" onClick={(ev) => ev.stopPropagation()}>
            <div className="sheet-head">
              <h2>{formatLong(editing)}</h2>
              <button type="button" className="primary" onClick={() => setEditing(null)}>
                OK
              </button>
            </div>
            <EntryForm key={editing} date={editing} />
          </div>
        </div>
      )}
    </section>
  )
}
