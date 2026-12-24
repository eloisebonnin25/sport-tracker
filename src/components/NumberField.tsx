import { useState } from 'react'
import { fmtNum, parseNum } from '../sessions'

/** Champ numérique (virgule ou point). Vide = valeur absente. */
export function NumberField({
  label,
  unit,
  value,
  onChange,
  max = 100000,
}: {
  label: string
  unit?: string
  value?: number
  onChange: (v: number | undefined) => void
  max?: number
}) {
  const [text, setText] = useState(value !== undefined ? fmtNum(value) : '')

  // Valeur changée ailleurs (synchro) : on met le champ à jour.
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value)
    if (value !== parseNum(text)) setText(value !== undefined ? fmtNum(value) : '')
  }

  const handle = (t: string) => {
    setText(t)
    if (t.trim() === '') return onChange(undefined)
    const n = parseNum(t)
    if (n !== undefined && n > 0 && n < max) onChange(n)
  }

  return (
    <label className="num-field">
      <span>
        {label} {unit && <small>({unit})</small>}
      </span>
      <input
        type="text"
        inputMode="decimal"
        placeholder="—"
        value={text}
        onChange={(e) => handle(e.target.value)}
      />
    </label>
  )
}
