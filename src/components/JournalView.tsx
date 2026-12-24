import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  formatLong,
  formatWeekday,
  fromKey,
  monthKeys,
  monthName,
  useTodayKey,
} from '../dates'
import { recordDays } from '../records'
import { fmtNum, hasSession, summarize } from '../sessions'
import { useStore } from '../store'
import { EntryForm } from './EntryForm'
import { PageHeader } from './PageHeader'
import { Sheet } from './Sheet'

type Mode = 'list' | 'month'

const MODE_KEY = 'journal-view'
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const MAX_TAGS = 3

/** Vue calendrier : semaines du lundi au dimanche, séances en couleur dans chaque jour. */
function MonthGrid({
  keys,
  today,
  prDays,
  onPick,
}: {
  keys: string[]
  today: string
  prDays: Map<string, Set<string>>
  onPick: (key: string) => void
}) {
  const { entries, types } = useStore()
  const offset = (fromKey(keys[0]).getDay() + 6) % 7
  const cells: (string | null)[] = [...Array<null>(offset).fill(null), ...keys]
  while (cells.length % 7) cells.push(null)

  return (
    <div className="month-grid">
      {WEEKDAYS.map((w, i) => (
        <span key={i} className="mg-head">
          {w}
        </span>
      ))}
      {cells.map((k, i) => {
        if (!k) return <span key={`empty-${i}`} aria-hidden="true" />
        const e = entries[k]
        const done = types.filter((t) => e && t.id in e.sessions)
        const classes = ['mg-day']
        if (hasSession(e)) classes.push('trained')
        if (k === today) classes.push('today')
        return (
          <button
            key={k}
            type="button"
            className={classes.join(' ')}
            onClick={() => onPick(k)}
            aria-label={formatLong(k)}
          >
            <span className="mg-top">
              <span className="mg-num">{fromKey(k).getDate()}</span>
              {prDays.has(k) && <span aria-label="Record">🏆</span>}
            </span>
            {done.slice(0, MAX_TAGS).map((t) => (
              <span key={t.id} className="mg-tag" style={{ background: t.color }}>
                {t.label}
              </span>
            ))}
            {done.length > MAX_TAGS && (
              <span className="mg-more">+{done.length - MAX_TAGS}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/** Équivalent d'une feuille "Suivi 20XX" : un mois à la fois, en liste ou en calendrier. */
export function JournalView() {
  const today = useTodayKey()
  const { entries, types } = useStore()
  const [year, setYear] = useState(() => fromKey(today).getFullYear())
  const [month, setMonth] = useState(() => fromKey(today).getMonth())
  const [mode, setModeState] = useState<Mode>(() =>
    localStorage.getItem(MODE_KEY) === 'month' ? 'month' : 'list',
  )
  const [editing, setEditing] = useState<string | null>(null)
  const todayRef = useRef<HTMLButtonElement | null>(null)

  const keys = useMemo(() => monthKeys(year, month), [year, month])
  const prDays = useMemo(() => recordDays(Object.values(entries)), [entries])

  const setMode = (next: Mode) => {
    setModeState(next)
    localStorage.setItem(MODE_KEY, next)
  }

  const go = (delta: number) => {
    const d = new Date(year, month + delta, 1)
    setYear(d.getFullYear())
    setMonth(d.getMonth())
  }

  useEffect(() => {
    if (mode === 'list') todayRef.current?.scrollIntoView({ block: 'center' })
  }, [year, month, mode])

  const totals = types.map((t) => ({
    ...t,
    count: keys.filter((k) => entries[k] && t.id in entries[k].sessions).length,
  }))
  const sessions = keys.filter((k) => hasSession(entries[k])).length

  return (
    <section className="view journal">
      <PageHeader eyebrow="Journal" title={`${monthName(month)} ${year}`} capitalize>
        <div className="seg view-switch" role="tablist" aria-label="Affichage">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'list'}
            className={mode === 'list' ? 'on' : ''}
            onClick={() => setMode('list')}
          >
            Liste
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'month'}
            className={mode === 'month' ? 'on' : ''}
            onClick={() => setMode('month')}
          >
            Mois
          </button>
        </div>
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

      {/* Récap du mois toujours visible, posé sur la barre d'onglets (hors de la page qui défile). */}
      {createPortal(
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
        </div>,
        document.body,
      )}

      {mode === 'month' ? (
        <MonthGrid keys={keys} today={today} prDays={prDays} onPick={setEditing} />
      ) : (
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
                              {prDays.get(k)?.has(t.id) && (
                                <span aria-label=" : record battu"> 🏆</span>
                              )}
                            </span>
                          )
                        })}
                    </span>
                    {e?.note && <span className="day-note">{e.note}</span>}
                  </span>
                  {e?.weight !== undefined && (
                    <span className="day-weight">{fmtNum(e.weight)} kg</span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {editing && (
        <Sheet title={formatLong(editing)} onClose={() => setEditing(null)}>
          <EntryForm key={editing} date={editing} />
        </Sheet>
      )}
    </section>
  )
}
