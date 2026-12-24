import { useMemo, useState, type CSSProperties } from 'react'
import { formatShort } from '../dates'
import {
  beats,
  beaten,
  formatLine,
  perfOf,
  recordsByExercise,
  type ExerciseRecords,
  type Metric,
} from '../records'
import { fmtNum, formatDuration, formatPace, parseNum, SESSION_METRIC_INFO, speedKmh } from '../sessions'
import { useStore } from '../store'
import {
  MAX_NOTE,
  MAX_WEIGHT,
  type Exercise,
  type ExerciseData,
  type SessionData,
  type SessionMetric,
  type SessionMetrics,
  type SessionType,
  type SetLine,
} from '../types'
import { ExercisePicker } from './ExercisePicker'
import { NumberField } from './NumberField'

const ENDURANCE: Metric[] = ['distance', 'duration', 'speed']
const METRIC_LABEL: Partial<Record<Metric, string>> = {
  distance: 'distance',
  duration: 'durée',
  speed: 'vitesse',
}

function formatMetric(k: Metric, rec: ExerciseRecords): string {
  if (k === 'distance') return `${fmtNum(rec.distance!.value)} km`
  if (k === 'duration') return formatDuration(rec.duration!.value)
  if (k === 'speed') return `${fmtNum(rec.speed!.value)} km/h`
  return formatLine(rec[k]!.value)
}

/** « a », « a et b », « a, b et c » */
const listFr = (items: string[]) =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} et ${items.at(-1)}` : items.join('')

/** Sans les champs vides (undefined), pour stocker des données propres. */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
}

/** Musculation : une ligne séries × reps × charge, plus d'autres si les séries diffèrent. */
function StrengthFields({
  data,
  onChange,
}: {
  data: ExerciseData
  onChange: (d: ExerciseData) => void
}) {
  const lines = data.sets?.length ? data.sets : [{}]
  const write = (next: SetLine[]) =>
    onChange(clean({ ...data, sets: next.some((l) => Object.keys(l).length) || next.length > 1 ? next : undefined }))
  const setLine = (i: number, patch: SetLine) =>
    write(lines.map((l, j) => (j === i ? clean({ ...l, ...patch }) : l)))

  return (
    <>
      {lines.map((l, i) => (
        // Index en clé : les champs se recalent sur les valeurs si une ligne est retirée.
        <div className="set-line" key={i}>
          <NumberField label="Séries" value={l.count} max={100} onChange={(v) => setLine(i, { count: v })} />
          <NumberField label="Reps" value={l.reps} max={1000} onChange={(v) => setLine(i, { reps: v })} />
          <NumberField label="Charge" unit="kg" value={l.kg} max={1000} onChange={(v) => setLine(i, { kg: v })} />
          {lines.length > 1 && (
            <button
              type="button"
              className="log-remove"
              aria-label="Retirer cette ligne"
              onClick={() => write(lines.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          )}
        </div>
      ))}
      <button type="button" className="add-log" onClick={() => onChange({ ...data, sets: [...lines, {}] })}>
        + Série différente
      </button>
    </>
  )
}

/** Endurance : distance et durée, vitesse et allure calculées. */
function EnduranceFields({
  data,
  onChange,
}: {
  data: ExerciseData
  onChange: (d: ExerciseData) => void
}) {
  const speed = speedKmh(data)
  return (
    <>
      <div className="num-grid">
        <NumberField
          label="Distance"
          unit="km"
          value={data.distanceKm}
          onChange={(v) => onChange(clean({ ...data, distanceKm: v }))}
        />
        <NumberField
          label="Durée"
          unit="min"
          value={data.durationMin}
          onChange={(v) => onChange(clean({ ...data, durationMin: v }))}
        />
      </div>
      {speed !== undefined && (
        <p className="computed">
          ≈ {fmtNum(speed)} km/h · {formatPace(speed)}
        </p>
      )}
    </>
  )
}

/** Record à battre, ou félicitations quand il est battu. */
function RecordStatus({
  exercise,
  data,
  record,
}: {
  exercise: Exercise
  data: ExerciseData
  record?: ExerciseRecords
}) {
  const perf = perfOf(data)
  const hasPerf = Object.keys(perf).length > 0

  if (exercise.kind === 'strength') {
    const prev = record?.load
    if (perf.load && prev && beats(perf.load, prev.value))
      return <p className="log-status pr">🏆 Nouveau record ! Avant : {formatLine(prev.value)}</p>
    if (prev)
      return (
        <p className="log-status">
          Record : {formatLine(prev.value)} · {formatShort(prev.date)}
        </p>
      )
  } else {
    const won = beaten(record, perf, ENDURANCE)
    if (won.length)
      return (
        <p className="log-status pr">
          🏆 Record de {listFr(won.map((k) => METRIC_LABEL[k]!))} ! Avant :{' '}
          {won.map((k) => formatMetric(k, record!)).join(' · ')}
        </p>
      )
    const known = ENDURANCE.filter((k) => record?.[k])
    if (known.length)
      return <p className="log-status">Records : {known.map((k) => formatMetric(k, record!)).join(' · ')}</p>
  }
  return hasPerf ? <p className="log-status">Première perf notée : c’est ton record de départ.</p> : null
}

/** Séance cochée « avec exercices » : exercices à cocher, perf des exercices cochés. */
function SessionCard({
  date,
  type,
  data,
  records,
}: {
  date: string
  type: SessionType
  data: SessionData
  records: Map<string, ExerciseRecords>
}) {
  const { exercises, types, setTypes, toggleExercise, setExerciseData } = useStore()
  const [adding, setAdding] = useState(false)
  const byId = useMemo(() => new Map(exercises.map((x) => [x.id, x])), [exercises])
  const done = data.exercises ?? {}
  // Exercices de la séance, plus ceux cochés ce jour-là puis retirés de la séance.
  const ids = [...new Set([...(type.exerciseIds ?? []), ...Object.keys(done)])].filter((id) =>
    byId.has(id),
  )

  const toggle = (ex: Exercise) => {
    const d = done[ex.id]
    if (d && Object.keys(perfOf(d)).length && !confirm(`Retirer « ${ex.name} » et la perf notée ?`)) return
    toggleExercise(date, type.id, ex.id)
  }

  const pick = (ex: Exercise) => {
    if (!type.exerciseIds?.includes(ex.id)) {
      setTypes(
        types.map((t) =>
          t.id === type.id ? { ...t, exerciseIds: [...(t.exerciseIds ?? []), ex.id] } : t,
        ),
      )
    }
    if (!(ex.id in done)) toggleExercise(date, type.id, ex.id)
    setAdding(false)
  }

  return (
    <div className="session-card" style={{ '--cat': type.color } as CSSProperties}>
      <div className="session-title">
        <i className="dot" />
        {type.label}
      </div>
      <div className="chips">
        {ids.map((id) => {
          const ex = byId.get(id)!
          const on = id in done
          return (
            <button
              key={id}
              type="button"
              className={`chip${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => toggle(ex)}
            >
              {ex.name}
            </button>
          )
        })}
        <button
          type="button"
          className={`chip add${adding ? ' open' : ''}`}
          aria-expanded={adding}
          onClick={() => setAdding((a) => !a)}
        >
          + Exercice
        </button>
      </div>
      {adding && <ExercisePicker exclude={ids} onPick={pick} />}
      {ids
        .filter((id) => id in done)
        .map((id) => {
          const ex = byId.get(id)!
          const onChange = (d: ExerciseData) => setExerciseData(date, type.id, id, d)
          return (
            <div className="ex-block" key={id}>
              <div className="ex-name">{ex.name}</div>
              {ex.kind === 'strength' ? (
                <StrengthFields data={done[id]} onChange={onChange} />
              ) : (
                <EnduranceFields data={done[id]} onChange={onChange} />
              )}
              <RecordStatus exercise={ex} data={done[id]} record={records.get(id)} />
            </div>
          )
        })}
    </div>
  )
}

/** Séance cochée « avec métriques » : distance, durée, dénivelé. */
function MetricsCard({ date, type, data }: { date: string; type: SessionType; data: SessionData }) {
  const { setSessionMetrics } = useStore()
  const m = data.metrics ?? {}
  const enabled = type.metrics?.length ? type.metrics : (Object.keys(SESSION_METRIC_INFO) as SessionMetric[])
  const FIELD: Record<SessionMetric, keyof SessionMetrics> = {
    distance: 'distanceKm',
    duration: 'durationMin',
    elevation: 'elevationM',
  }
  const speed = speedKmh({ distanceKm: m.distanceKm, durationMin: m.durationMin })
  return (
    <div className="session-card" style={{ '--cat': type.color } as CSSProperties}>
      <div className="session-title">
        <i className="dot" />
        {type.label}
      </div>
      <div className="num-grid metrics-grid">
        {enabled.map((k) => (
          <NumberField
            key={k}
            label={SESSION_METRIC_INFO[k].label}
            unit={SESSION_METRIC_INFO[k].unit}
            max={SESSION_METRIC_INFO[k].max}
            value={m[FIELD[k]]}
            onChange={(v) => setSessionMetrics(date, type.id, clean({ ...m, [FIELD[k]]: v }))}
          />
        ))}
      </div>
      {speed !== undefined && (
        <p className="computed">
          ≈ {fmtNum(speed)} km/h · {formatPace(speed)}
        </p>
      )}
    </div>
  )
}
/** Édition d'une journée : séances cochées, exercices, poids, note. */
export function EntryForm({ date }: { date: string }) {
  const { types, entries, getEntry, toggleSession, updateEntry } = useStore()
  const entry = getEntry(date)
  // Records des jours précédents : ceux « à battre » ce jour-là.
  const records = useMemo(() => recordsByExercise(Object.values(entries), date), [entries, date])
  const [weightText, setWeightText] = useState(
    entry.weight !== undefined ? fmtNum(entry.weight) : '',
  )
  const [noteText, setNoteText] = useState(entry.note ?? '')

  // Valeur changée ailleurs (autre appareil, synchro) : on met le champ à jour,
  // sinon la prochaine frappe réécrirait l'ancienne version.
  const [seen, setSeen] = useState({ weight: entry.weight, note: entry.note })
  if (seen.weight !== entry.weight || seen.note !== entry.note) {
    setSeen({ weight: entry.weight, note: entry.note })
    if (entry.weight !== parseNum(weightText))
      setWeightText(entry.weight !== undefined ? fmtNum(entry.weight) : '')
    if ((entry.note ?? '') !== noteText.trim() && entry.note !== noteText)
      setNoteText(entry.note ?? '')
  }

  const onWeight = (text: string) => {
    setWeightText(text)
    const value = parseNum(text)
    if (text.trim() === '') updateEntry(date, { weight: undefined })
    else if (value !== undefined && value > 0 && value < MAX_WEIGHT)
      updateEntry(date, { weight: value })
  }

  const onNote = (text: string) => {
    setNoteText(text)
    updateEntry(date, { note: text.trim() ? text : undefined })
  }

  const toggle = (t: SessionType) => {
    const s = entry.sessions[t.id]
    const noted = Object.keys(s?.exercises ?? {}).length + Object.keys(s?.metrics ?? {}).length
    if (noted && !confirm(`Décocher « ${t.label} » et ce qui est noté dedans ?`)) return
    toggleSession(date, t.id)
  }

  const active = types.filter((t) => t.id in entry.sessions && t.kind !== 'simple')

  return (
    <div className="entry-form">
      <div className="cat-grid">
        {types.map((t) => {
          const on = t.id in entry.sessions
          return (
            <button
              key={t.id}
              type="button"
              className={`cat-btn${on ? ' on' : ''}`}
              style={{ '--cat': t.color } as CSSProperties}
              aria-pressed={on}
              onClick={() => toggle(t)}
            >
              <span className="cat-check">{on ? '✓' : ''}</span>
              {t.label}
            </button>
          )
        })}
      </div>

      {active.map((t) =>
        t.kind === 'metrics' ? (
          <MetricsCard key={t.id} date={date} type={t} data={entry.sessions[t.id]} />
        ) : (
          <SessionCard
            key={t.id}
            date={date}
            type={t}
            data={entry.sessions[t.id]}
            records={records}
          />
        ),
      )}

      <label className="field">
        <span>Poids (kg)</span>
        <input
          type="text"
          inputMode="decimal"
          value={weightText}
          onChange={(e) => onWeight(e.target.value)}
        />
      </label>

      <label className="field">
        <span>Note du jour</span>
        <textarea
          rows={2}
          maxLength={MAX_NOTE}
          value={noteText}
          onChange={(e) => onNote(e.target.value)}
        />
      </label>
    </div>
  )
}
