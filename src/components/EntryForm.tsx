import { useState } from 'react'
import { useStore } from '../store'

/** Édition d'une journée : cases à cocher par catégorie, poids, note. */
export function EntryForm({ date }: { date: string }) {
  const { categories, getEntry, toggleCategory, updateEntry } = useStore()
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

  return (
    <div className="entry-form">
      <div className="cat-grid">
        {categories.map((c) => {
          const on = entry.done.includes(c.id)
          return (
            <button
              key={c.id}
              type="button"
              className={`cat-btn${on ? ' on' : ''}`}
              style={{ '--cat': c.color } as React.CSSProperties}
              aria-pressed={on}
              onClick={() => toggleCategory(date, c.id)}
            >
              <span className="cat-check">{on ? '✓' : ''}</span>
              {c.label}
            </button>
          )
        })}
      </div>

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
        <span>Notes</span>
        <textarea
          rows={2}
          placeholder="Ex. 1ère traction !"
          value={noteText}
          onChange={(e) => onNote(e.target.value)}
        />
      </label>
    </div>
  )
}
