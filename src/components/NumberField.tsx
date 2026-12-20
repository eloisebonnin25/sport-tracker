import { useState } from 'react'
import { fmtNum } from '../sessions'

/** Champ numérique (virgule ou point). Vide = valeur absente. */
export function NumberField({
  label,
  unit,
  value,
  onChange,
  max = 100000,
}: {
  label: string
  unit: string
  value?: number
  onChange: (v: number | undefined) => void
  max?: number
}) {
  const [text, setText] = useState(value !== undefined ? fmtNum(value) : '')

  const handle = (t: string) => {
    setText(t)
    if (t.trim() === '') return onChange(undefined)
    const n = parseFloat(t.replace(',', '.'))
    if (!Number.isNaN(n) && n > 0 && n < max) onChange(n)
  }

  return (
    <label className="num-field">
      <span>
        {label} <small>({unit})</small>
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
