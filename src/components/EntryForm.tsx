import { useState } from 'react'
import { fmtNum, formatPace, hasDistance, speedKmh } from '../sessions'
import { useStore } from '../store'
import type { SessionData, SessionType } from '../types'
import { NumberField } from './NumberField'

/** Note propre à une séance (la place des futurs records). */
function SessionNote({
  value,
  onChange,
}: {
  value?: string
  onChange: (note: string | undefined) => void
}) {
  const [text, setText] = useState(value ?? '')
  return (
    <textarea
      className="session-note"
      rows={2}
      placeholder="Note de la séance"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        onChange(e.target.value.trim() ? e.target.value : undefined)
      }}
    />
  )
}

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
          <p className="hint">Ajoute des exercices ou muscles dans Réglages → Types de séance.</p>
        ))}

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

      <SessionNote
        value={data.note}
        onChange={(note) => patch({ note })}
      />
    </div>
  )
}

/** Édition d'une journée : types de séance cochés, détails, poids, note. */
export function EntryForm({ date }: { date: string }) {
  const { types, getEntry, toggleSession, updateEntry } = useStore()
  const entry = getEntry(date)
  const [weightText, setWeightText] = useState(
    entry.weight !== undefined ? String(entry.weight).replace('.', ',') : '',
  )
  const [noteText, setNoteText] = useState(entry.note ?? '')

  const onWeight = (text: string) => {
    setWeightText(text)
    const value = parseFloat(text.replace(',', '.'))
    if (text.trim() === '') updateEntry(date, { weight: undefined })
    else if (!Number.isNaN(value) && value > 0 && value < 500)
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
          placeholder="—"
          value={weightText}
          onChange={(e) => onWeight(e.target.value)}
        />
      </label>

      <label className="field">
        <span>Note du jour</span>
        <textarea
          rows={2}
          placeholder="Ex. repos, malade…"
          value={noteText}
          onChange={(e) => onNote(e.target.value)}
        />
      </label>
    </div>
  )
}
