import { useRef, useState, type CSSProperties } from 'react'
import { downloadBackup } from '../backup'
import { useCloud } from '../cloud'
import { migrateLegacy } from '../migrate'
import { migrateV2, newId, normalizeEntry, normalizeType } from '../model'
import { EXERCISE_KINDS, KINDS, SESSION_METRIC_INFO } from '../sessions'
import { useStore } from '../store'
import {
  MAX_LABEL,
  MAX_NOTE,
  MAX_WEIGHT,
  NEW_TYPE_COLORS,
  SESSION_METRICS,
  type BackupFile,
  type Exercise,
  type ExerciseKind,
  type LegacyCategory,
  type LegacyEntry,
  type RawEntry,
  type RawType,
  type SessionKind,
  type SessionMetric,
  type SessionType,
} from '../types'
import { ExercisePicker } from './ExercisePicker'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const COLOR_RE = /^#[0-9a-fA-F]{6}$/
const KIND_IDS = Object.keys(KINDS) as SessionKind[]
const EXERCISE_KIND_IDS = Object.keys(EXERCISE_KINDS) as ExerciseKind[]
// Anciens modèles acceptés à l'import (fichiers v2), convertis.
const V2_KINDS = ['simple', 'endurance', 'strength', 'duration']

const EXAMPLE = `{
  "app": "sport-tracker",
  "version": 3,
  "exportedAt": "2027-01-15T18:30:00.000Z",
  "types": [
    {
      "id": "dos", "label": "Dos", "color": "#2563eb",
      "kind": "exercises", "exerciseIds": ["n-tractions"]
    },
    {
      "id": "run", "label": "Running", "color": "#06b6d4",
      "kind": "exercises", "exerciseIds": ["n-footing"]
    },
    { "id": "yoga", "label": "Yoga", "color": "#84cc16", "kind": "simple" },
    {
      "id": "rando", "label": "Rando", "color": "#f59e0b",
      "kind": "metrics", "metrics": ["distance", "duration", "elevation"]
    }
  ],
  "exercises": [
    { "id": "n-tractions", "name": "Tractions", "kind": "strength" },
    { "id": "n-footing", "name": "Footing", "kind": "endurance" }
  ],
  "entries": [
    {
      "date": "2027-01-14",
      "sessions": {
        "dos": {
          "exercises": {
            "n-tractions": { "sets": [{ "count": 3, "reps": 8, "kg": 5 }] }
          }
        },
        "run": {
          "exercises": { "n-footing": { "distanceKm": 8.5, "durationMin": 45 } }
        },
        "yoga": {},
        "rando": { "metrics": { "distanceKm": 12, "durationMin": 190, "elevationM": 650 } }
      },
      "weight": 58.4,
      "note": "belle journée"
    }
  ]
}`

const isStr = (x: unknown): x is string => typeof x === 'string'
const isNum = (x: unknown) => x === undefined || typeof x === 'number'
const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x)
const isLabel = (x: unknown): x is string =>
  isStr(x) && x.trim().length > 0 && x.length <= MAX_LABEL

function validateEntryCommon(e: { date?: unknown; weight?: unknown; note?: unknown }) {
  if (!isStr(e?.date) || !DATE_RE.test(e.date))
    throw new Error(`Date invalide : « ${String(e?.date)} » (format AAAA-MM-JJ).`)
  if (e.weight !== undefined && (typeof e.weight !== 'number' || !(e.weight > 0 && e.weight < MAX_WEIGHT)))
    throw new Error(`Le jour ${e.date} : "weight" doit être un nombre entre 0 et ${MAX_WEIGHT}.`)
  if (e.note !== undefined && (!isStr(e.note) || e.note.length > MAX_NOTE))
    throw new Error(`Le jour ${e.date} : "note" doit être un texte de ${MAX_NOTE} caractères maximum.`)
}

/** Perfs d'une séance : liste de { name, sets, reps, kg } (v2) ou exerciseId -> perf (v3). */
function validExercises(ex: unknown): boolean {
  if (ex === undefined) return true
  if (Array.isArray(ex))
    return ex.every((l) => isStr(l?.name) && ['sets', 'reps', 'kg'].every((k) => isNum(l[k])))
  return (
    isObj(ex) &&
    Object.values(ex).every(
      (d) =>
        isObj(d) &&
        isNum(d.distanceKm) &&
        isNum(d.durationMin) &&
        (d.sets === undefined ||
          (Array.isArray(d.sets) &&
            d.sets.every((l) => isObj(l) && ['count', 'reps', 'kg'].every((k) => isNum(l[k]))))),
    )
  )
}

function validateEntries(entries: unknown): RawEntry[] {
  if (!Array.isArray(entries)) throw new Error('Liste "entries" manquante.')
  const dates = new Set<string>()
  for (const e of entries) {
    validateEntryCommon(e)
    if (dates.has(e.date)) throw new Error(`Le jour ${e.date} apparaît deux fois.`)
    dates.add(e.date)
    if (!isObj(e.sessions)) throw new Error(`Le jour ${e.date} : "sessions" doit être un objet.`)
    for (const s of Object.values(e.sessions)) {
      const m = isObj(s) ? s.metrics : undefined
      const okMetrics =
        m === undefined || (isObj(m) && ['distanceKm', 'durationMin', 'elevationM'].every((k) => isNum(m[k])))
      if (!isObj(s) || !validExercises(s.exercises) || !okMetrics)
        throw new Error(`Le jour ${e.date} : séance ou "exercises" invalide (voir la structure du fichier).`)
    }
  }
  return entries as RawEntry[]
}

function validateTypes(types: unknown, kinds: string[]): RawType[] {
  if (
    !Array.isArray(types) ||
    !types.every(
      (t) =>
        isStr(t?.id) &&
        t.id.length > 0 &&
        isLabel(t?.label) &&
        isStr(t?.color) &&
        COLOR_RE.test(t.color) &&
        kinds.includes(t?.kind) &&
        (t.groups === undefined || (Array.isArray(t.groups) && t.groups.every(isStr))) &&
        (t.exerciseIds === undefined || (Array.isArray(t.exerciseIds) && t.exerciseIds.every(isStr))) &&
        (t.metrics === undefined || (Array.isArray(t.metrics) && t.metrics.every(isStr))),
    )
  )
    throw new Error(
      `Liste "types" invalide (id, label de 1 à ${MAX_LABEL} caractères, color au format #RRGGBB et kind attendus ; kind : ${kinds.join(', ')}).`,
    )
  if (new Set(types.map((t) => t.id)).size !== types.length)
    throw new Error('Liste "types" invalide : deux séances ont le même "id".')
  return types as RawType[]
}

/** Vérifie le fichier ; accepte le format actuel (v3) et les anciens (v1, v2 : convertis). */
function parseBackup(text: string): BackupFile {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("Ce fichier n'est pas un JSON valide.")
  }
  if (data?.app !== 'sport-tracker')
    throw new Error(
      'Ce fichier ne vient pas de cette appli (il doit contenir "app": "sport-tracker"). Utilise un fichier créé avec « Exporter ».',
    )
  const head = { app: 'sport-tracker', version: 3, exportedAt: String(data.exportedAt ?? '') } as const

  // --- Premier format : une case par groupe musculaire ---
  if (data.version === 1) {
    const cats = data.categories as LegacyCategory[]
    const entries = data.entries as LegacyEntry[]
    if (!Array.isArray(cats) || !Array.isArray(entries))
      throw new Error('Ancien fichier invalide ("categories" et "entries" attendus).')
    for (const e of entries) {
      validateEntryCommon(e)
      if (!Array.isArray(e.done) || !e.done.every(isStr))
        throw new Error(`Le jour ${e.date} : "done" doit être une liste.`)
    }
    const v2 = migrateLegacy(cats, entries)
    return { ...head, ...migrateV2(v2.types, v2.entries) }
  }

  // --- Format v2 : types avec sous-cases, perfs par nom ---
  if (data.version === 2) {
    const types = validateTypes(data.types, V2_KINDS)
    return { ...head, ...migrateV2(types, validateEntries(data.entries)) }
  }

  if (data.version !== 3) throw new Error('Version de fichier non reconnue.')
  const types = validateTypes(data.types, KIND_IDS)
  const exercises = data.exercises as Exercise[]
  if (
    !Array.isArray(exercises) ||
    !exercises.every(
      (x) => isStr(x?.id) && x.id.length > 0 && isLabel(x?.name) && EXERCISE_KIND_IDS.includes(x?.kind),
    )
  )
    throw new Error(
      `Liste "exercises" invalide (id, name de 1 à ${MAX_LABEL} caractères et kind attendus ; kind : ${EXERCISE_KIND_IDS.join(', ')}).`,
    )
  if (new Set(exercises.map((x) => x.id)).size !== exercises.length)
    throw new Error('Liste "exercises" invalide : deux exercices ont le même "id".')
  return {
    ...head,
    types: types.map(normalizeType),
    exercises: exercises.map((x) => ({ id: x.id, name: x.name, kind: x.kind })),
    entries: validateEntries(data.entries).map(normalizeEntry),
  }
}

/** Nom modifiable : un nom vide n'est jamais enregistré (ni envoyé au compte). */
function NameInput({
  value,
  label,
  onChange,
}: {
  value: string
  label: string
  onChange: (name: string) => void
}) {
  const [text, setText] = useState(value)
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value) // renommé ailleurs (synchro)
    if (value !== text) setText(value)
  }
  return (
    <input
      type="text"
      maxLength={MAX_LABEL}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        if (e.target.value.trim()) onChange(e.target.value)
      }}
      onBlur={() => setText(value)}
      aria-label={label}
    />
  )
}

/** Édition d'une séance : nom, couleur, ordre, type, mesures ou exercices proposés. */
function TypeEditor({
  type,
  index,
  count,
  exercises,
  onChange,
  onMove,
  onRemove,
}: {
  type: SessionType
  index: number
  count: number
  exercises: Exercise[]
  onChange: (patch: Partial<SessionType>) => void
  onMove: (delta: number) => void
  onRemove: () => void
}) {
  const [adding, setAdding] = useState(false)
  const ids = (type.exerciseIds ?? []).filter((id) => exercises.some((x) => x.id === id))
  const metrics = type.metrics ?? []

  // Les exercices d'une séance suivent l'ordre de la bibliothèque.
  const toggleExercise = (id: string) => {
    const next = new Set(ids)
    if (!next.delete(id)) next.add(id)
    onChange({ exerciseIds: exercises.map((x) => x.id).filter((x) => next.has(x)) })
  }

  const toggleMetric = (m: SessionMetric) => {
    const next = metrics.includes(m) ? metrics.filter((x) => x !== m) : [...metrics, m]
    if (next.length) onChange({ metrics: SESSION_METRICS.filter((x) => next.includes(x)) })
  }

  const changeKind = (kind: SessionKind) =>
    onChange(kind === 'metrics' && !metrics.length ? { kind, metrics: [...SESSION_METRICS] } : { kind })

  return (
    <li className="type-card" style={{ '--cat': type.color } as CSSProperties}>
      <div className="type-row">
        <input
          type="color"
          value={type.color}
          onChange={(e) => onChange({ color: e.target.value })}
          aria-label={`Couleur de ${type.label}`}
        />
        <NameInput value={type.label} label="Nom de la séance" onChange={(label) => onChange({ label })} />
        <button type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Monter">
          ↑
        </button>
        <button
          type="button"
          disabled={index === count - 1}
          onClick={() => onMove(1)}
          aria-label="Descendre"
        >
          ↓
        </button>
        <button type="button" className="danger" onClick={onRemove} aria-label="Supprimer">
          ✕
        </button>
      </div>

      <label className="kind-select">
        <span>Type de séance</span>
        <select value={type.kind} onChange={(e) => changeKind(e.target.value as SessionKind)}>
          {KIND_IDS.map((k) => (
            <option key={k} value={k}>
              {KINDS[k].label}
            </option>
          ))}
        </select>
      </label>

      {type.kind === 'metrics' && (
        <div className="groups-editor">
          <span className="hint">Ce que tu notes pour cette séance :</span>
          <div className="chips">
            {SESSION_METRICS.map((m) => {
              const on = metrics.includes(m)
              return (
                <button
                  key={m}
                  type="button"
                  className={`chip${on ? ' on' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggleMetric(m)}
                >
                  {SESSION_METRIC_INFO[m].label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {type.kind === 'exercises' && (
        <div className="groups-editor">
          <span className="hint">
            Exercices proposés dans cette séance (touche pour ajouter ou retirer) :
          </span>
          <div className="chips">
            {exercises.map((x) => {
              const on = ids.includes(x.id)
              return (
                <button
                  key={x.id}
                  type="button"
                  className={`chip${on ? ' on' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggleExercise(x.id)}
                >
                  {x.name}
                </button>
              )
            })}
            <button
              type="button"
              className={`chip add${adding ? ' open' : ''}`}
              aria-expanded={adding}
              onClick={() => setAdding((a) => !a)}
            >
              + Nouvel exercice
            </button>
          </div>
          {adding && (
            <ExercisePicker library onPick={(ex) => onChange({ exerciseIds: [...ids, ex.id] })} />
          )}
        </div>
      )}
    </li>
  )
}
/** Un exercice de la bibliothèque : nom, type, séances qui le proposent. */
function ExerciseEditor({
  exercise,
  usedIn,
  onChange,
  onRemove,
}: {
  exercise: Exercise
  usedIn: string[]
  onChange: (patch: Partial<Exercise>) => void
  onRemove: () => void
}) {
  return (
    <li className="type-card">
      <div className="type-row">
        <NameInput value={exercise.name} label="Nom de l'exercice" onChange={(name) => onChange({ name })} />
        <select
          className="ex-kind"
          value={exercise.kind}
          onChange={(e) => onChange({ kind: e.target.value as ExerciseKind })}
          aria-label={`Type de ${exercise.name}`}
        >
          {EXERCISE_KIND_IDS.map((k) => (
            <option key={k} value={k}>
              {EXERCISE_KINDS[k].label}
            </option>
          ))}
        </select>
        <button type="button" className="danger" onClick={onRemove} aria-label={`Supprimer ${exercise.name}`}>
          ✕
        </button>
      </div>
      <span className="hint">
        {usedIn.length ? `Dans : ${usedIn.join(', ')}` : 'Proposé dans aucune séance'}
      </span>
    </li>
  )
}

/** Onglet Séances : les séances (type, mesures, exercices proposés) et la bibliothèque d'exercices. */
export function SessionSettings() {
  const { types, setTypes, exercises, setExercises, entries } = useStore()
  const [creating, setCreating] = useState(false)
  const update = (id: string, patch: Partial<SessionType>) =>
    setTypes(types.map((t) => (t.id === id ? { ...t, ...patch } : t)))

  const move = (index: number, delta: number) => {
    const next = [...types]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    setTypes(next)
  }

  const remove = (t: SessionType) => {
    const used = Object.values(entries).filter((e) => t.id in e.sessions).length
    const warn = used
      ? `« ${t.label} » est utilisée sur ${used} jour(s). Elle disparaîtra de l'affichage. Supprimer ?`
      : `Supprimer « ${t.label} » ?`
    if (confirm(warn)) setTypes(types.filter((x) => x.id !== t.id))
  }

  const add = () => {
    const color = NEW_TYPE_COLORS[types.length % NEW_TYPE_COLORS.length]
    setTypes([...types, { id: newId('type'), label: 'Nouvelle séance', color, kind: 'simple' }])
  }

  const updateExercise = (id: string, patch: Partial<Exercise>) =>
    setExercises(exercises.map((x) => (x.id === id ? { ...x, ...patch } : x)))

  const removeExercise = (x: Exercise) => {
    const used = Object.values(entries).filter((e) =>
      Object.values(e.sessions).some((s) => s.exercises && x.id in s.exercises),
    ).length
    const warn = used
      ? `« ${x.name} » est noté sur ${used} jour(s) : ces perfs et ses records disparaîtront de l'affichage. Supprimer ?`
      : `Supprimer « ${x.name} » ?`
    if (!confirm(warn)) return
    setExercises(exercises.filter((e) => e.id !== x.id))
    if (types.some((t) => t.exerciseIds?.includes(x.id)))
      setTypes(types.map((t) => ({ ...t, exerciseIds: t.exerciseIds?.filter((id) => id !== x.id) })))
  }

  return (
    <>
      <h2 className="section-title">Séances</h2>
      <p className="hint">
        Ce que tu coches dans la journée (Dos, Running, Yoga…). <b>Simple</b> : une case à
        cocher. <b>Avec métriques</b> : tu notes la distance, la durée ou le dénivelé.{' '}
        <b>Avec exercices</b> : tu coches ensuite les exercices faits, et tu peux noter ta perf.
      </p>
      <ul className="type-list">
        {types.map((t, i) => (
          <TypeEditor
            key={t.id}
            type={t}
            index={i}
            count={types.length}
            exercises={exercises}
            onChange={(patch) => update(t.id, patch)}
            onMove={(d) => move(i, d)}
            onRemove={() => remove(t)}
          />
        ))}
      </ul>
      <button type="button" className="secondary" onClick={add}>
        + Ajouter une séance
      </button>

      <h2 className="section-title">Exercices</h2>
      <p className="hint">
        Ta bibliothèque d’exercices : un même exercice peut être proposé dans plusieurs séances.{' '}
        <b>Musculation</b> : séries × reps × charge. <b>Endurance</b> : distance et durée.
      </p>
      <ul className="type-list">
        {exercises.map((x) => (
          <ExerciseEditor
            key={x.id}
            exercise={x}
            usedIn={types.filter((t) => t.exerciseIds?.includes(x.id)).map((t) => t.label)}
            onChange={(patch) => updateExercise(x.id, patch)}
            onRemove={() => removeExercise(x)}
          />
        ))}
      </ul>
      {creating ? (
        <ExercisePicker library />
      ) : (
        <button type="button" className="secondary" onClick={() => setCreating(true)}>
          + Ajouter un exercice
        </button>
      )}
    </>
  )
}

/** Onglet Profil : sauvegarde et import des données. */
export function DataSettings() {
  const { exportBackup, importBackup } = useStore()
  const cloud = useCloud()
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const notify = (text: string, error = false) => {
    setMessage(text)
    setIsError(error)
  }
  const doExport = () => {
    downloadBackup(exportBackup())
    notify('Sauvegarde téléchargée.')
  }

  const doImport = async (file: File) => {
    try {
      const data = parseBackup(await file.text())
      if (
        !confirm(
          `Remplacer TOUTES les données actuelles${cloud.user ? ' (y compris celles de ton compte)' : ''} par ce fichier (${data.entries.length} jour(s), ${data.types.length} séance(s), ${data.exercises.length} exercice(s)) ?`,
        )
      )
        return
      await importBackup(data)
      notify(`Import terminé : ${data.entries.length} jour(s).`)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Fichier invalide.', true)
    }
  }

  return (
    <>
      <h2 className="section-title">Données</h2>
      <p className="hint">
        Tes données sont stockées sur cet appareil et fonctionnent hors ligne. Avec un
        compte (en haut de cette page), elles sont aussi copiées en ligne et synchronisées entre
        tes appareils. Fais quand même une sauvegarde de temps en temps : le service
        gratuit n'en fait pas automatiquement.
      </p>
      <div className="format-box">
        <strong>Format des fichiers</strong>
        <ul>
          <li>
            <b>Exporter</b> : télécharge un fichier <code>.json</code> nommé{' '}
            <code>suivi-sport-AAAA-MM-JJ.json</code> avec tes séances, tes exercices et tous tes
            jours.
          </li>
          <li>
            <b>Importer</b> : choisis un fichier <code>.json</code> créé par « Exporter ».
            Les fichiers des versions précédentes sont convertis automatiquement.
          </li>
          <li>
            <b>Attention</b> : l'import <b>remplace</b> toutes les données actuelles.
            Exporte d'abord si tu veux garder une copie.
          </li>
        </ul>
        <details>
          <summary>Voir la structure du fichier</summary>
          <pre>{EXAMPLE}</pre>
          <ul>
            <li>
              <code>types</code> : les séances. <code>kind</code> : <code>simple</code>,{' '}
              <code>metrics</code> (avec métriques : <code>metrics</code> parmi{' '}
              <code>distance</code>, <code>duration</code>, <code>elevation</code>) ou{' '}
              <code>exercises</code> (avec exercices, listés dans <code>exerciseIds</code>).
            </li>
            <li>
              <code>exercises</code> : la bibliothèque. <code>kind</code> :{' '}
              <code>strength</code> (musculation) ou <code>endurance</code>.
            </li>
            <li>
              <code>date</code> : AAAA-MM-JJ. <code>sessions</code> : une entrée par séance
              faite (clé : <code>id</code> de la séance), avec les exercices faits (clé :{' '}
              <code>id</code> de l'exercice) : <code>sets</code> (lignes <code>count</code> ×{' '}
              <code>reps</code> × <code>kg</code>) ou <code>distanceKm</code> et{' '}
              <code>durationMin</code> (minutes). Une séance avec métriques a un objet{' '}
              <code>metrics</code> : <code>distanceKm</code>, <code>durationMin</code>,{' '}
              <code>elevationM</code> (mètres). Sur le jour : <code>weight</code> (kg) et{' '}
              <code>note</code>. Tout est facultatif.
            </li>
          </ul>
        </details>
      </div>
      <div className="row-buttons">
        <button type="button" className="secondary" onClick={doExport}>
          Exporter (.json)
        </button>
        <button type="button" className="secondary" onClick={() => fileRef.current?.click()}>
          Importer
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void doImport(f)
            e.target.value = ''
          }}
        />
      </div>
      {message && <p className={isError ? 'msg-error' : 'hint'}>{message}</p>}
    </>
  )
}
