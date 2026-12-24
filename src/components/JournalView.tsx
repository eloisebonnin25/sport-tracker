import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type TouchEvent,
  type WheelEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  formatLong,
  formatWeekday,
  fromKey,
  monthIndex,
  monthKeys,
  monthName,
  splitMonth,
  useTodayKey,
} from '../dates'
import { recordDays } from '../records'
import { fmtNum, hasSession, summarize } from '../sessions'
import { useStore } from '../store'
import { EntryForm } from './EntryForm'
import { PageHeader } from './PageHeader'
import { Sheet } from './Sheet'

/** « Jours » : liste continue des jours ; « Mois » : calendrier d'un mois. */
type Mode = 'days' | 'month'

const MODE_KEY = 'journal-view'
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const MAX_TAGS = 3
/** Liste des jours : mois affichés de part et d'autre au départ, puis ajoutés par paquets près d'un bord. */
const BUFFER = 2
const STEP = 3
/** Calendrier : déplacement vertical minimal (px) pour changer de mois. */
const SWIPE_PX = 40

type PrDays = Map<string, Set<string>>

/** Demande de déplacement vers un mois (n change à chaque demande, même vers le même mois). */
interface Jump {
  month: number
  smooth: boolean
  n: number
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const monthLabel = (index: number) => {
  const { year, month } = splitMonth(index)
  return `${monthName(month)} ${year}`
}

/** Vue calendrier : semaines du lundi au dimanche, séances en couleur dans chaque jour. */
function MonthGrid({
  keys,
  today,
  prDays,
  onPick,
}: {
  keys: string[]
  today: string
  prDays: PrDays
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

/** Calendrier d'un mois : glisser vers le haut = mois suivant, vers le bas = mois précédent. */
function MonthView({
  month,
  dir,
  onMove,
  today,
  prDays,
  onPick,
}: {
  month: number
  /** Sens du dernier changement (1 = mois suivant), pour l'animation d'entrée. */
  dir: number
  onMove: (delta: 1 | -1) => void
  today: string
  prDays: PrDays
  onPick: (key: string) => void
}) {
  const { year, month: m } = splitMonth(month)
  const keys = useMemo(() => monthKeys(year, m), [year, m])
  const touch = useRef<{ x: number; y: number } | null>(null)
  const wheel = useRef({ sum: 0, lockedUntil: 0 })

  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0]
    touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null
  }
  const onTouchEnd = (e: TouchEvent) => {
    const start = touch.current
    touch.current = null
    if (!start) return
    const t = e.changedTouches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    if (Math.abs(dy) > SWIPE_PX && Math.abs(dy) > 1.5 * Math.abs(dx)) onMove(dy < 0 ? 1 : -1)
  }
  // Molette ou pavé tactile (PC) : un mois par geste ; l'inertie qui suit prolonge le verrou.
  const onWheel = (e: WheelEvent) => {
    const now = Date.now()
    const w = wheel.current
    if (now < w.lockedUntil) {
      w.lockedUntil = now + 250
      return
    }
    w.sum += e.deltaY
    if (Math.abs(w.sum) < 60) return
    onMove(w.sum > 0 ? 1 : -1)
    w.sum = 0
    w.lockedUntil = now + 400
  }

  const anim = dir > 0 ? ' from-below' : dir < 0 ? ' from-above' : ''
  return (
    <div
      className="month-swipe"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      onTouchCancel={() => (touch.current = null)}
      onWheel={onWheel}
    >
      <div key={month} className={`month-anim${anim}`}>
        <MonthGrid keys={keys} today={today} prDays={prDays} onPick={onPick} />
      </div>
    </div>
  )
}

/**
 * Liste continue des jours, vers le passé et le futur : des mois sont ajoutés en
 * approchant d'un bord. Le mois qui occupe le plus de place à l'écran est remonté
 * par `onShown` (titre et récap).
 */
function DaysView({
  jump,
  today,
  prDays,
  onShown,
  onPick,
}: {
  jump: Jump
  today: string
  prDays: PrDays
  onShown: (month: number) => void
  onPick: (key: string) => void
}) {
  const { entries, types, exercises } = useStore()
  const byId = useMemo(() => new Map(exercises.map((x) => [x.id, x])), [exercises])
  const [range, setRange] = useState(() => ({
    from: jump.month - BUFFER,
    to: jump.month + BUFFER,
  }))
  const listRef = useRef<HTMLOListElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  // Dernière demande reçue, et la dernière effectivement atteinte (n).
  const [target, setTarget] = useState(jump)
  const reached = useRef(-1)
  // Ajout de mois au-dessus : position du premier mois avant l'ajout, pour garder la vue immobile.
  const anchor = useRef<{ month: number; top: number } | null>(null)

  // Nouvelle demande : si le mois n'est pas chargé, la liste repart autour de lui.
  if (jump.n !== target.n) {
    setTarget(jump)
    if (jump.month < range.from || jump.month > range.to) {
      setRange({ from: jump.month - BUFFER, to: jump.month + BUFFER })
    }
  }

  const months = useMemo(() => {
    const out: { index: number; keys: string[] }[] = []
    for (let i = range.from; i <= range.to; i++) {
      const { year, month } = splitMonth(i)
      out.push({ index: i, keys: monthKeys(year, month) })
    }
    return out
  }, [range])

  const spy = useCallback(() => {
    const list = listRef.current
    if (!list) return
    const top = document.querySelector('.page-header')?.getBoundingClientRect().bottom ?? 0
    const bottom = document.querySelector('.totals')?.getBoundingClientRect().top ?? window.innerHeight
    let best: number | undefined
    let most = -Infinity
    for (const el of Array.from(list.children) as HTMLElement[]) {
      const r = el.getBoundingClientRect()
      const seen = Math.min(bottom, r.bottom) - Math.max(top, r.top)
      if (seen > most) {
        most = seen
        best = Number(el.dataset.month)
      }
    }
    if (best !== undefined) onShown(best)
  }, [onShown])

  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const a = anchor.current
    if (a) {
      anchor.current = null
      const el = list.querySelector(`[data-month="${a.month}"]`)
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - a.top)
    }
    if (reached.current === target.n) return
    // Mois en cours : aujourd'hui au milieu ; autre mois : son début sous l'en-tête.
    const isToday = target.month === monthIndex(today)
    const el = list.querySelector<HTMLElement>(
      isToday ? `[data-day="${today}"]` : `[data-month="${target.month}"]`,
    )
    if (!el) return
    reached.current = target.n
    el.scrollIntoView({
      block: isToday ? 'center' : 'start',
      behavior: target.smooth ? 'smooth' : 'auto',
    })
    spy()
  })

  useEffect(() => {
    const top = topRef.current
    const bottom = bottomRef.current
    if (!top || !bottom) return
    const io = new IntersectionObserver(
      (items) => {
        for (const it of items) {
          if (!it.isIntersecting) continue
          if (it.target === top) {
            const first = listRef.current?.firstElementChild as HTMLElement | null
            if (first) {
              anchor.current = {
                month: Number(first.dataset.month),
                top: first.getBoundingClientRect().top,
              }
            }
            setRange((r) => ({ ...r, from: r.from - STEP }))
          } else {
            setRange((r) => ({ ...r, to: r.to + STEP }))
          }
        }
      },
      { rootMargin: '800px 0px' },
    )
    io.observe(top)
    io.observe(bottom)
    return () => io.disconnect()
  }, [range])

  useEffect(() => {
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(spy)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [spy])

  // L'ancrage automatique du navigateur se combinerait avec le recalage ci-dessus.
  useEffect(() => {
    const html = document.documentElement
    html.style.overflowAnchor = 'none'
    return () => {
      html.style.overflowAnchor = ''
    }
  }, [])

  return (
    <>
      <div ref={topRef} aria-hidden="true" />
      <ol className="months" ref={listRef}>
        {months.map(({ index, keys }) => (
          <li key={index} className="month-block" data-month={index}>
            <h2 className="month-sep">{monthLabel(index)}</h2>
            <ul className="day-list">
              {keys.map((k) => {
                const e = entries[k]
                const isToday = k === today
                const trained = hasSession(e)
                return (
                  <li key={k}>
                    <button
                      type="button"
                      data-day={k}
                      className={`day-row${isToday ? ' today' : ''}`}
                      onClick={() => onPick(k)}
                    >
                      <span className={`day-date${trained ? ' trained' : ''}`}>
                        <small>{formatWeekday(k)}</small>
                        {fromKey(k).getDate()}
                      </span>
                      <span className="day-body">
                        <span className="dots">
                          {types
                            .filter((t) => e && t.id in e.sessions)
                            .map((t) => {
                              const details = summarize(t, e!.sessions[t.id], byId)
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
          </li>
        ))}
      </ol>
      <div ref={bottomRef} aria-hidden="true" />
    </>
  )
}

/**
 * Équivalent d'une feuille "Suivi 20XX", en continu : liste des jours ou calendrier.
 * `todaySignal` change quand on touche à nouveau l'onglet : retour à aujourd'hui.
 */
export function JournalView({ todaySignal }: { todaySignal: number }) {
  const today = useTodayKey()
  const todayMonth = monthIndex(today)
  const { entries, types } = useStore()
  const [mode, setModeState] = useState<Mode>(() =>
    localStorage.getItem(MODE_KEY) === 'month' ? 'month' : 'days',
  )
  /** Mois affiché : titre, récap, calendrier. */
  const [shown, setShown] = useState(todayMonth)
  const [jump, setJump] = useState<Jump>({ month: todayMonth, smooth: false, n: 0 })
  const [dir, setDir] = useState(0)
  const [editing, setEditing] = useState<string | null>(null)
  const [signal, setSignal] = useState(todaySignal)

  const prDays = useMemo(() => recordDays(Object.values(entries)), [entries])

  const goTo = (month: number, smooth = false) => {
    setDir(Math.sign(month - shown))
    setShown(month)
    setJump((j) => ({ month, smooth, n: j.n + 1 }))
  }

  const setMode = (next: Mode) => {
    if (next === mode) return
    // La liste s'ouvre sur le mois affiché dans le calendrier (aujourd'hui au milieu si c'est le mois en cours).
    if (next === 'days') setJump((j) => ({ month: shown, smooth: false, n: j.n + 1 }))
    setDir(0)
    setModeState(next)
    localStorage.setItem(MODE_KEY, next)
  }

  if (todaySignal !== signal) {
    setSignal(todaySignal)
    goTo(todayMonth, true)
  }

  // Mois proposés dans le sélecteur : un an autour d'aujourd'hui, et tout mois avec des données.
  const pickable = useMemo(() => {
    let lo = Math.min(todayMonth - 12, shown)
    let hi = Math.max(todayMonth + 12, shown)
    for (const k of Object.keys(entries)) {
      const m = monthIndex(k)
      if (m < lo) lo = m
      if (m > hi) hi = m
    }
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
  }, [entries, todayMonth, shown])

  const { year, month } = splitMonth(shown)
  const keys = useMemo(() => monthKeys(year, month), [year, month])
  const totals = types.map((t) => ({
    ...t,
    count: keys.filter((k) => entries[k] && t.id in entries[k].sessions).length,
  }))
  const sessions = keys.filter((k) => hasSession(entries[k])).length

  return (
    <section className="view journal">
      <PageHeader
        eyebrow="Journal"
        capitalize
        title={
          <>
            {monthLabel(shown)}
            <span className="title-caret" aria-hidden="true">
              ▾
            </span>
            <select
              className="title-picker"
              value={shown}
              onChange={(e) => goTo(Number(e.target.value))}
              aria-label="Aller au mois"
            >
              {pickable.map((i) => (
                <option key={i} value={i}>
                  {capitalize(monthLabel(i))}
                </option>
              ))}
            </select>
          </>
        }
      >
        <div className="seg view-switch" role="tablist" aria-label="Affichage">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'days'}
            className={mode === 'days' ? 'on' : ''}
            onClick={() => setMode('days')}
          >
            Jours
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
        <MonthView
          month={shown}
          dir={dir}
          onMove={(delta) => goTo(shown + delta)}
          today={today}
          prDays={prDays}
          onPick={setEditing}
        />
      ) : (
        <DaysView
          jump={jump}
          today={today}
          prDays={prDays}
          onShown={setShown}
          onPick={setEditing}
        />
      )}

      {editing && (
        <Sheet title={formatLong(editing)} onClose={() => setEditing(null)}>
          <EntryForm key={editing} date={editing} />
        </Sheet>
      )}
    </section>
  )
}
