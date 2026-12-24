import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatShort, fromKey, monthNameShort, useTodayKey } from '../dates'
import { formatLine, recordsByExercise, type ExerciseRecords } from '../records'
import { EXERCISE_KINDS, fmtNum, formatDuration, formatPace, hasSession } from '../sessions'
import { useStore } from '../store'
import type { Exercise, ExerciseKind } from '../types'
import { PageHeader } from './PageHeader'

/** Lignes de records d'un exercice : [libellé, valeur, date]. */
function recordRows(x: Exercise, r: ExerciseRecords): [string, string, string][] {
  const rows: [string, string, string][] = []
  if (x.kind === 'strength') {
    const { load, reps } = r
    if (load) rows.push([load.value.kg !== undefined ? 'Charge max' : 'Reps max', formatLine(load.value), load.date])
    // Reps max à part seulement si ce n'est pas déjà la même série.
    if (load?.value.kg !== undefined && reps && (reps.value.reps ?? 0) > (load.value.reps ?? 0))
      rows.push(['Reps max', formatLine(reps.value), reps.date])
  } else {
    if (r.distance) rows.push(['Distance max', `${fmtNum(r.distance.value)} km`, r.distance.date])
    if (r.duration) rows.push(['Durée max', formatDuration(r.duration.value), r.duration.date])
    if (r.speed)
      rows.push([
        'Vitesse max',
        `${fmtNum(r.speed.value)} km/h · ${formatPace(r.speed.value)}`,
        r.speed.date,
      ])
  }
  return rows
}

export function StatsView() {
  const today = useTodayKey()
  const { entries, types, exercises } = useStore()
  const currentYear = fromKey(today).getFullYear()

  const years = useMemo(() => {
    const set = new Set<number>([currentYear])
    for (const k of Object.keys(entries)) set.add(Number(k.slice(0, 4)))
    return [...set].sort((a, b) => b - a)
  }, [entries, currentYear])

  const [year, setYear] = useState(currentYear)

  const yearEntries = useMemo(
    () =>
      Object.values(entries)
        .filter((e) => e.date.startsWith(`${year}-`))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [entries, year],
  )

  const weights = yearEntries
    .filter((e) => e.weight !== undefined)
    .map((e) => {
      const d = fromKey(e.date)
      return { label: `${d.getDate()} ${monthNameShort(d.getMonth())}`, weight: e.weight }
    })

  const perType = types.map((t) => {
    const byMonth = Array.from({ length: 12 }, (_, m) => {
      const prefix = `${year}-${String(m + 1).padStart(2, '0')}`
      return yearEntries.filter((e) => e.date.startsWith(prefix) && t.id in e.sessions)
        .length
    })
    return { ...t, byMonth, total: byMonth.reduce((a, b) => a + b, 0) }
  })
  const grand = perType.reduce((a, t) => a + t.total, 0)

  // Records de tous les temps (pas seulement l'année choisie), par type puis par nom.
  const records = useMemo(() => recordsByExercise(Object.values(entries)), [entries])
  const perfGroups = (Object.keys(EXERCISE_KINDS) as ExerciseKind[])
    .map((kind) => ({
      kind,
      list: exercises
        .filter((x) => x.kind === kind && records.has(x.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })),
    }))
    .filter((g) => g.list.length > 0)
  const sessionDays = yearEntries.filter((e) => hasSession(e)).length
  const byId = new Map(exercises.map((x) => [x.id, x]))

  // Exercices les plus faits, pour chaque séance « avec exercices »
  const detailed = types
    .filter((x) => x.kind === 'exercises')
    .map((t) => {
      const counts = new Map<string, number>()
      for (const e of yearEntries) {
        for (const id of Object.keys(e.sessions[t.id]?.exercises ?? {})) {
          const name = byId.get(id)?.name
          if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
        }
      }
      const groups = [...counts.entries()].sort((a, b) => b[1] - a[1])
      return { type: t, groups, max: groups[0]?.[1] ?? 1 }
    })
    .filter((d) => d.groups.length > 0)

  // Endurance : totaux de l'année par exercice
  const endurance = exercises
    .filter((x) => x.kind === 'endurance')
    .map((x) => {
      let count = 0
      let km = 0
      let min = 0
      let kmWithTime = 0
      let minWithDist = 0
      for (const e of yearEntries) {
        for (const s of Object.values(e.sessions)) {
          const d = s.exercises?.[x.id]
          if (!d) continue
          count++
          km += d.distanceKm ?? 0
          min += d.durationMin ?? 0
          if (d.distanceKm && d.durationMin) {
            kmWithTime += d.distanceKm
            minWithDist += d.durationMin
          }
        }
      }
      const color = types.find((t) => t.exerciseIds?.includes(x.id))?.color ?? 'var(--line)'
      return {
        id: x.id,
        label: x.name,
        color,
        count,
        km,
        min,
        speed: minWithDist ? kmWithTime / (minWithDist / 60) : undefined,
      }
    })
    .filter((t) => t.count > 0)
    .map((t) => ({ ...t, elev: 0 }))

  // Séances « avec métriques » : totaux de l'année (distance, durée, dénivelé)
  const metricSessions = types
    .filter((t) => t.kind === 'metrics')
    .map((t) => {
      let count = 0
      let km = 0
      let min = 0
      let elev = 0
      let kmWithTime = 0
      let minWithDist = 0
      for (const e of yearEntries) {
        const m = e.sessions[t.id]?.metrics
        if (!m || !Object.keys(m).length) continue
        count++
        km += m.distanceKm ?? 0
        min += m.durationMin ?? 0
        elev += m.elevationM ?? 0
        if (m.distanceKm && m.durationMin) {
          kmWithTime += m.distanceKm
          minWithDist += m.durationMin
        }
      }
      return {
        id: t.id,
        label: t.label,
        color: t.color,
        count,
        km,
        min,
        elev,
        speed: minWithDist ? kmWithTime / (minWithDist / 60) : undefined,
      }
    })
    .filter((t) => t.count > 0)
  const totals = [...metricSessions, ...endurance]

  return (
    <section className="view">
      <PageHeader eyebrow="Stats" title={`Année ${year}`}>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          aria-label="Année"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </PageHeader>

      <div className="summary">
        <div>
          <strong>{sessionDays}</strong>
          <span>jour{sessionDays > 1 ? 's' : ''} de sport</span>
        </div>
        <div>
          <strong>{grand}</strong>
          <span>séance{grand > 1 ? 's' : ''}</span>
        </div>
      </div>

      <h2 className="section-title">Performances</h2>
      {perfGroups.length ? (
        perfGroups.map(({ kind, list }) => (
          <div key={kind}>
            <h3 className="sub-title">{EXERCISE_KINDS[kind].label}</h3>
            <ul className="records">
              {list.map((x) => (
                <li key={x.id}>
                  <span className="record-name">{x.name}</span>
                  {recordRows(x, records.get(x.id)!).map(([label, value, date]) => (
                    <span key={label} className="record-row">
                      <span>{label}</span>
                      <strong>{value}</strong>
                      <small>{formatShort(date)}</small>
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          </div>
        ))
      ) : (
        <p className="empty">
          Coche un exercice dans une séance et note ta perf (séries × reps × charge, ou
          distance et durée) : tes meilleures perfs par exercice apparaîtront ici.
        </p>
      )}

      <h2 className="section-title">Poids</h2>
      {weights.length >= 2 ? (
        <div className="chart">
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={weights} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} minTickGap={24} />
              <YAxis
                tick={{ fontSize: 11 }}
                domain={[
                  (min: number) => Math.floor(min - 1),
                  (max: number) => Math.ceil(max + 1),
                ]}
              />
              <Tooltip formatter={(v) => [`${fmtNum(Number(v))} kg`, 'Poids']} />
              <Line
                type="monotone"
                dataKey="weight"
                stroke="var(--black)"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="empty">Enregistre au moins 2 pesées pour voir la courbe.</p>
      )}

      <h2 className="section-title">Répartition des séances</h2>
      {grand === 0 ? (
        <p className="empty">Aucune séance enregistrée en {year}.</p>
      ) : (
        <ul className="bars">
          {perType.map((t) => {
            const pct = grand ? Math.round((t.total / grand) * 100) : 0
            return (
              <li key={t.id}>
                <span className="bar-label">{t.label}</span>
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{ width: `${pct}%`, background: t.color }}
                  />
                </span>
                <span className="bar-value">
                  {pct}% <small>({t.total})</small>
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {detailed.map(({ type, groups, max }) => (
        <div key={type.id}>
          <h2 className="section-title">{type.label} : détail</h2>
          <ul className="bars">
            {groups.map(([g, n]) => (
              <li key={g}>
                <span className="bar-label">{g}</span>
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{ width: `${(n / max) * 100}%`, background: type.color }}
                  />
                </span>
                <span className="bar-value">{n}×</span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {totals.length > 0 && (
        <>
          <h2 className="section-title">Endurance</h2>
          <div className="endurance">
            {totals.map((t) => (
              <div
                key={t.id}
                className="endurance-card"
                style={{ borderLeftColor: t.color }}
              >
                <strong>{t.label}</strong>
                <span>
                  {t.count} séance{t.count > 1 ? 's' : ''}
                </span>
                {t.km > 0 && <span>{fmtNum(t.km)} km</span>}
                {t.min > 0 && <span>{formatDuration(t.min)}</span>}
                {t.elev > 0 && <span>{fmtNum(t.elev)} m D+</span>}
                {t.speed && <span>{fmtNum(t.speed)} km/h moy.</span>}
              </div>
            ))}
          </div>
        </>
      )}

      <h2 className="section-title">Par mois</h2>
      <div className="table-wrap">
        <table className="month-table">
          <thead>
            <tr>
              <th />
              {Array.from({ length: 12 }, (_, m) => (
                <th key={m}>{monthNameShort(m).replace('.', '')}</th>
              ))}
              <th>Tot.</th>
            </tr>
          </thead>
          <tbody>
            {perType.map((t) => (
              <tr key={t.id}>
                <th style={{ borderLeft: `4px solid ${t.color}` }}>{t.label}</th>
                {t.byMonth.map((n, m) => (
                  <td key={m} className={n ? '' : 'zero'}>
                    {n}
                  </td>
                ))}
                <td>
                  <strong>{t.total}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
