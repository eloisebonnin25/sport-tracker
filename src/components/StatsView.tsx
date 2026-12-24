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
import { bestByExercise, exerciseKey, formatLog } from '../records'
import { fmtNum, formatDuration, hasSession } from '../sessions'
import { useStore } from '../store'
import { PageHeader } from './PageHeader'

export function StatsView() {
  const today = useTodayKey()
  const { entries, types } = useStore()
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

  // Records de tous les temps (pas seulement l'année choisie), par ordre alphabétique.
  const records = useMemo(
    () =>
      [...bestByExercise(Object.values(entries)).values()].sort((a, b) =>
        a.log.name.trim().localeCompare(b.log.name.trim(), 'fr', { sensitivity: 'base' }),
      ),
    [entries],
  )
  const sessionDays = yearEntries.filter((e) => hasSession(e)).length

  // Sous-cases les plus cochées, pour chaque type « détaillée »
  const detailed = types
    .filter((x) => x.kind === 'strength')
    .map((t) => {
      const counts = new Map<string, number>()
      for (const e of yearEntries) {
        for (const g of e.sessions[t.id]?.groups ?? []) counts.set(g, (counts.get(g) ?? 0) + 1)
      }
      const groups = [...counts.entries()].sort((a, b) => b[1] - a[1])
      return { type: t, groups, max: groups[0]?.[1] ?? 1 }
    })
    .filter((d) => d.groups.length > 0)

  // Endurance : totaux par type
  const endurance = types
    .filter((t) => t.kind === 'endurance')
    .map((t) => {
      let count = 0
      let km = 0
      let min = 0
      let kmWithTime = 0
      let minWithDist = 0
      for (const e of yearEntries) {
        const s = e.sessions[t.id]
        if (!s) continue
        count++
        km += s.distanceKm ?? 0
        min += s.durationMin ?? 0
        if (s.distanceKm && s.durationMin) {
          kmWithTime += s.distanceKm
          minWithDist += s.durationMin
        }
      }
      return {
        ...t,
        count,
        km,
        min,
        speed: minWithDist ? kmWithTime / (minWithDist / 60) : undefined,
      }
    })
    .filter((t) => t.count > 0)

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

      <h2 className="section-title">Meilleures perfs</h2>
      {records.length ? (
        <ul className="records">
          {records.map((r) => (
            <li key={exerciseKey(r.log.name)}>
              <span className="record-name">{r.log.name.trim()}</span>
              <span className="record-value">{formatLog(r.log)}</span>
              <small>{formatShort(r.date)}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">
          Ajoute un détail (exercice, séries × reps × kg) à une séance détaillée : ta
          meilleure perf par exercice apparaîtra ici.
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

      {endurance.length > 0 && (
        <>
          <h2 className="section-title">Endurance</h2>
          <div className="endurance">
            {endurance.map((t) => (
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
