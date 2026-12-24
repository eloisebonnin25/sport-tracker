import { useState } from 'react'
import { fmtNum, formatPace, hasDistance, parseNum, speedKmh } from '../sessions'
import { useStore } from '../store'
import { MAX_NOTE, MAX_WEIGHT, type SessionData, type SessionType } from '../types'
import { ExerciseLogs } from './ExerciseLogs'
import { NumberField } from './NumberField'

/** Détails facultatifs d'une séance cochée, selon son modèle. */
function SessionCard({
  date,
  type,
  data,
}: {
  date: string
  type: SessionType
  data: SessionData
}) {
  const { updateSession } = useStore()
  const patch = (p: Partial<SessionData>) => updateSession(date, type.id, p)

  const selected = data.groups ?? []
  // On affiche aussi les groupes déjà cochés qui auraient été retirés de la liste.
  const groups = [...(type.groups ?? []), ...selected.filter((g) => !type.groups?.includes(g))]

  const speed = speedKmh(data)
  const pace = formatPace(data)

  return (
    <div className="session-card" style={{ '--cat': type.color } as React.CSSProperties}>
      <div className="session-title">
        <i className="dot" />
        {type.label}
      </div>

      {type.kind === 'strength' &&
        (groups.length ? (
          <div className="chips">
            {groups.map((g) => {
              const on = selected.includes(g)
              return (
                <button
                  key={g}
                  type="button"
                  className={`chip${on ? ' on' : ''}`}
                  aria-pressed={on}
                  onClick={() =>
                    patch({
                      groups: on ? selected.filter((x) => x !== g) : [...selected, g],
                    })
                  }
                >
                  {g}
                </button>
              )
            })}
          </div>
        ) : (
          <p className="hint">Ajoute des sous-cases dans Profil → Types de séance.</p>
        ))}

      {type.kind === 'strength' && (
        <ExerciseLogs
          date={date}
          type={type}
          logs={data.exercises ?? []}
          onChange={(exercises) => patch({ exercises: exercises.length ? exercises : undefined })}
        />
      )}

      {hasDistance(type.kind) && (
        <div className="num-grid">
          <NumberField
            label="Distance"
            unit="km"
            value={data.distanceKm}
            onChange={(v) => patch({ distanceKm: v })}
          />
          <NumberField
            label="Durée"
            unit="min"
            value={data.durationMin}
            onChange={(v) => patch({ durationMin: v })}
          />
        </div>
      )}

      {speed !== undefined && (
        <p className="computed">
          ≈ {fmtNum(speed)} km/h · {pace}
        </p>
      )}
    </div>
  )
}

/** Édition d'une journée : types de séance cochés, détails, poids, note. */
export function EntryForm({ date }: { date: string }) {
  const { types, getEntry, toggleSession, updateEntry } = useStore()
  const entry = getEntry(date)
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

  const active = types.filter((t) => t.id in entry.sessions)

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
              style={{ '--cat': t.color } as React.CSSProperties}
              aria-pressed={on}
              onClick={() => toggleSession(date, t.id)}
            >
              <span className="cat-check">{on ? '✓' : ''}</span>
              {t.label}
            </button>
          )
        })}
      </div>

      {active.map((t) => (
        <SessionCard key={t.id} date={date} type={t} data={entry.sessions[t.id]} />
      ))}

      <label className="field">
        <span>Poids (kg)</span>
        <input
          type="text"
          inputMode="decimal"
          placeholder="Ex. 58,5"
          value={weightText}
          onChange={(e) => onWeight(e.target.value)}
        />
      </label>

      <label className="field">
        <span>Note du jour</span>
        <textarea
          rows={2}
          maxLength={MAX_NOTE}
          placeholder="Commente ta journée : forme, ressenti, repos…"
          value={noteText}
          onChange={(e) => onNote(e.target.value)}
        />
      </label>
    </div>
  )
}
