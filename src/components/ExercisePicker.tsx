import { useId, useState } from 'react'
import { exerciseKey, newId } from '../model'
import { EXERCISE_KINDS } from '../sessions'
import { useStore } from '../store'
import { MAX_LABEL, type Exercise, type ExerciseKind } from '../types'

const KIND_IDS = Object.keys(EXERCISE_KINDS) as ExerciseKind[]

/**
 * Ajout d'un exercice par son nom : un nom déjà dans la bibliothèque reprend cet
 * exercice (suggestions au fil de la frappe), un nouveau nom le crée, avec son type.
 * `library` : création seule (un nom existant est refusé).
 */
export function ExercisePicker({
  exclude = [],
  library = false,
  onPick,
}: {
  /** Exercices déjà présents (pas proposés en suggestion). */
  exclude?: string[]
  library?: boolean
  onPick?: (exercise: Exercise) => void
}) {
  const { exercises, setExercises } = useStore()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<ExerciseKind>('strength')
  const listId = useId()
  const key = exerciseKey(name)
  const match = key ? exercises.find((x) => exerciseKey(x.name) === key) : undefined
  const blocked = !key || (library && !!match)

  const submit = () => {
    if (blocked) return
    let ex = match
    if (!ex) {
      ex = { id: newId('x'), name: name.trim().slice(0, MAX_LABEL), kind }
      setExercises([...exercises, ex])
    }
    onPick?.(ex)
    setName('')
  }

  return (
    <div className="ex-picker">
      <div className="add-group">
        <input
          type="text"
          list={listId}
          maxLength={MAX_LABEL}
          placeholder={library ? 'Nouvel exercice (ex. Squat)' : 'Exercice (ex. Squat)'}
          aria-label="Nom de l'exercice"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <button type="button" className="secondary" disabled={blocked} onClick={submit}>
          {match && !library ? 'Ajouter' : 'Créer'}
        </button>
      </div>
      {!library && (
        <datalist id={listId}>
          {exercises
            .filter((x) => !exclude.includes(x.id))
            .map((x) => (
              <option key={x.id} value={x.name} />
            ))}
        </datalist>
      )}
      {key && !match && (
        <div className="seg kind-seg" role="radiogroup" aria-label="Type d'exercice">
          {KIND_IDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              className={kind === k ? 'on' : ''}
              onClick={() => setKind(k)}
            >
              {EXERCISE_KINDS[k].label}
              <small>{EXERCISE_KINDS[k].help}</small>
            </button>
          ))}
        </div>
      )}
      {match && (
        <p className="hint">
          {library
            ? `« ${match.name} » existe déjà.`
            : exclude.includes(match.id)
              ? `« ${match.name} » est déjà dans cette séance.`
              : `Exercice existant : ${EXERCISE_KINDS[match.kind].label.toLowerCase()}.`}
        </p>
      )}
    </div>
  )
}
