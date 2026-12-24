import { useMemo } from 'react'
import { formatShort } from '../dates'
import { beats, bestByExercise, exerciseKey, formatLog, isScored } from '../records'
import { useStore } from '../store'
import { MAX_LABEL, type ExerciseLog, type SessionType } from '../types'
import { NumberField } from './NumberField'

/**
 * Perfs d'une séance détaillée : exercice + séries × reps × kg (tout facultatif).
 * Indique le record à battre et félicite quand il est battu.
 */
export function ExerciseLogs({
  date,
  type,
  logs,
  onChange,
}: {
  date: string
  type: SessionType
  logs: ExerciseLog[]
  onChange: (logs: ExerciseLog[]) => void
}) {
  const { entries } = useStore()
  const all = useMemo(() => Object.values(entries), [entries])
  const before = useMemo(() => bestByExercise(all, date), [all, date])

  // Suggestions : sous-cases du type, puis tous les exercices déjà notés.
  const suggestions = useMemo(() => {
    const names = new Map<string, string>()
    for (const n of type.groups ?? []) names.set(exerciseKey(n), n)
    for (const r of bestByExercise(all).values()) names.set(exerciseKey(r.log.name), r.log.name)
    return [...names.values()]
  }, [all, type.groups])
  const listId = `exercises-${type.id}`

  const set = (i: number, patch: Partial<ExerciseLog>) =>
    onChange(logs.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  /** Meilleure perf de la séance pour cet exercice (une seule ligne fêtée). */
  const isBestOfSession = (i: number) => {
    const key = exerciseKey(logs[i].name)
    return logs.every(
      (o, j) => j === i || exerciseKey(o.name) !== key || (j < i ? beats(logs[i], o) : !beats(o, logs[i])),
    )
  }

  return (
    <div className="logs">
      {logs.map((l, i) => {
        const prev = before.get(exerciseKey(l.name))
        const scored = isScored(l)
        let status = null
        if (scored && prev && beats(l, prev.log) && isBestOfSession(i))
          status = <p className="log-status pr">🏆 Nouveau record ! Avant : {formatLog(prev.log)}</p>
        else if (prev)
          status = (
            <p className="log-status">
              Record : {formatLog(prev.log)} · {formatShort(prev.date)}
            </p>
          )
        else if (scored && isBestOfSession(i))
          status = <p className="log-status">Première perf notée : c’est ton record de départ.</p>
        return (
          // Index en clé : les champs se recalent sur les valeurs si une ligne est retirée.
          <div className="log-row" key={i}>
            <div className="log-head">
              <input
                type="text"
                list={listId}
                maxLength={MAX_LABEL}
                placeholder="Exercice (ex. Squat)"
                aria-label="Exercice"
                value={l.name}
                onChange={(e) => set(i, { name: e.target.value })}
              />
              <button
                type="button"
                className="log-remove"
                aria-label="Retirer cette perf"
                onClick={() => onChange(logs.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </div>
            <div className="log-nums">
              <NumberField label="Séries" value={l.sets} max={100} onChange={(v) => set(i, { sets: v })} />
              <NumberField label="Reps" value={l.reps} max={1000} onChange={(v) => set(i, { reps: v })} />
              <NumberField label="Charge" unit="kg" value={l.kg} max={1000} onChange={(v) => set(i, { kg: v })} />
            </div>
            {status}
          </div>
        )
      })}
      <datalist id={listId}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      <button
        type="button"
        className="add-log"
        aria-label="Ajouter un détail : exercice, séries, reps, charge"
        onClick={() => onChange([...logs, { name: '' }])}
      >
        + Détail
      </button>
    </div>
  )
}
