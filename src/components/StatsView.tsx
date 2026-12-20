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
import { fromKey, monthNameShort, useTodayKey } from '../dates'
import { useStore } from '../store'

export function StatsView() {
  const today = useTodayKey()
  const { entries, categories } = useStore()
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

  const perCategory = categories.map((c) => {
    const byMonth = Array.from({ length: 12 }, (_, m) => {
      const prefix = `${year}-${String(m + 1).padStart(2, '0')}`
      return yearEntries.filter((e) => e.date.startsWith(prefix) && e.done.includes(c.id))
        .length
    })
    return { ...c, byMonth, total: byMonth.reduce((a, b) => a + b, 0) }
  })
  const grand = perCategory.reduce((a, c) => a + c.total, 0)
  const sessionDays = yearEntries.filter((e) => e.done.length > 0).length

  return (
    <section className="view">
      <header className="month-nav">
        <h1>Stats</h1>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </header>

      <div className="summary">
        <div>
          <strong>{sessionDays}</strong>
          <span>jours de sport</span>
        </div>
        <div>
          <strong>{grand}</strong>
          <span>activités cochées</span>
        </div>
      </div>

      <h2 className="section-title">Poids</h2>
      {weights.length >= 2 ? (
        <div className="chart">
          <ResponsiveContainer width="100%" height={220}>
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
              <Tooltip formatter={(v) => [`${v} kg`, 'Poids']} />
              <Line
                type="monotone"
                dataKey="weight"
                stroke="#111"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="empty">Enregistre au moins 2 pesées pour voir la courbe.</p>
      )}

      <h2 className="section-title">Répartition du travail</h2>
      {grand === 0 ? (
        <p className="empty">Aucune séance enregistrée en {year}.</p>
      ) : (
        <ul className="bars">
          {perCategory.map((c) => {
            const pct = grand ? Math.round((c.total / grand) * 100) : 0
            return (
              <li key={c.id}>
                <span className="bar-label">{c.label}</span>
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{ width: `${pct}%`, background: c.color }}
                  />
                </span>
                <span className="bar-value">
                  {pct}% <small>({c.total})</small>
                </span>
              </li>
            )
          })}
        </ul>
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
            {perCategory.map((c) => (
              <tr key={c.id}>
                <th style={{ borderLeft: `4px solid ${c.color}` }}>{c.label}</th>
                {c.byMonth.map((n, m) => (
                  <td key={m} className={n ? '' : 'zero'}>
                    {n}
                  </td>
                ))}
                <td>
                  <strong>{c.total}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
