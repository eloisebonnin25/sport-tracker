import { useRef, useState } from 'react'
import { downloadBackup } from '../backup'
import { useCloud } from '../cloud'
import { migrateLegacy } from '../migrate'
import { KINDS, normalizeTypes } from '../sessions'
import { useStore } from '../store'
import {
  MAX_LABEL,
  MAX_NOTE,
  MAX_WEIGHT,
  NEW_TYPE_COLORS,
  type BackupFile,
  type LegacyCategory,
  type LegacyEntry,
  type SessionKind,
  type SessionType,
} from '../types'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const COLOR_RE = /^#[0-9a-fA-F]{6}$/
const KIND_IDS = Object.keys(KINDS) as SessionKind[]
// "duration" : ancien modèle accepté à l'import, converti en "simple".
const ACCEPTED_KINDS = [...KIND_IDS, 'duration']

const EXAMPLE = `{
  "app": "sport-tracker",
  "version": 2,
  "exportedAt": "2027-01-15T18:30:00.000Z",
  "types": [
    {
      "id": "salle", "label": "Salle", "color": "#3b82f6",
      "kind": "strength", "groups": ["Dos", "Tractions"]
    },
    { "id": "velo", "label": "Vélo", "color": "#f59e0b", "kind": "endurance" },
    { "id": "yoga", "label": "Yoga", "color": "#84cc16", "kind": "simple" }
  ],
  "entries": [
    {
      "date": "2027-01-14",
      "sessions": {
        "salle": {
          "groups": ["Dos"],
          "exercises": [{ "name": "Tractions", "sets": 3, "reps": 8, "kg": 5 }]
        },
        "velo": { "distanceKm": 22.5, "durationMin": 55 }
      },
      "weight": 58.4,
      "note": "belle journée"
    }
  ]
}`

const isStr = (x: unknown): x is string => typeof x === 'string'

function validateEntryCommon(e: { date?: unknown; weight?: unknown; note?: unknown }) {
  if (!isStr(e?.date) || !DATE_RE.test(e.date))
    throw new Error(`Date invalide : « ${String(e?.date)} » (format AAAA-MM-JJ).`)
  if (e.weight !== undefined && (typeof e.weight !== 'number' || !(e.weight > 0 && e.weight < MAX_WEIGHT)))
    throw new Error(`Le jour ${e.date} : "weight" doit être un nombre entre 0 et ${MAX_WEIGHT}.`)
  if (e.note !== undefined && (!isStr(e.note) || e.note.length > MAX_NOTE))
    throw new Error(`Le jour ${e.date} : "note" doit être un texte de ${MAX_NOTE} caractères maximum.`)
}

/** Vérifie le fichier ; accepte le format actuel (v2) et l'ancien (v1, converti). */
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

  // --- Ancien format : une case par groupe musculaire ---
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
    const m = migrateLegacy(cats, entries)
    return {
      app: 'sport-tracker',
      version: 2,
      exportedAt: String(data.exportedAt ?? ''),
      ...m,
    }
  }

  if (data.version !== 2) throw new Error('Version de fichier non reconnue.')

  const types = data.types as SessionType[]
  const entries = data.entries as BackupFile['entries']
  if (
    !Array.isArray(types) ||
    !types.every(
      (t) =>
        isStr(t?.id) &&
        t.id.length > 0 &&
        isStr(t?.label) &&
        t.label.trim().length > 0 &&
        t.label.length <= MAX_LABEL &&
        isStr(t?.color) &&
        COLOR_RE.test(t.color) &&
        ACCEPTED_KINDS.includes(t?.kind as string) &&
        (t.groups === undefined || (Array.isArray(t.groups) && t.groups.every(isStr))),
    )
  )
    throw new Error(
      `Liste "types" invalide (id, label de 1 à ${MAX_LABEL} caractères, color au format #RRGGBB et kind attendus ; kind : ` +
        KIND_IDS.join(', ') +
        ').',
    )
  if (new Set(types.map((t) => t.id)).size !== types.length)
    throw new Error('Liste "types" invalide : deux types ont le même "id".')
  if (!Array.isArray(entries)) throw new Error('Liste "entries" manquante.')
  const dates = new Set<string>()
  for (const e of entries) {
    validateEntryCommon(e)
    if (dates.has(e.date)) throw new Error(`Le jour ${e.date} apparaît deux fois.`)
    dates.add(e.date)
    if (typeof e.sessions !== 'object' || e.sessions === null || Array.isArray(e.sessions))
      throw new Error(`Le jour ${e.date} : "sessions" doit être un objet.`)
    for (const s of Object.values(e.sessions)) {
      const ex: unknown = s?.exercises
      if (
        ex !== undefined &&
        !(
          Array.isArray(ex) &&
          ex.every(
            (l) =>
              isStr(l?.name) &&
              ['sets', 'reps', 'kg'].every((k) => l[k] === undefined || typeof l[k] === 'number'),
          )
        )
      )
        throw new Error(
          `Le jour ${e.date} : "exercises" doit être une liste de { name, sets, reps, kg }.`,
        )
    }
  }
  return { ...(data as unknown as BackupFile), types: normalizeTypes(types) }
}

/** Édition d'un type de séance : nom, couleur, modèle, groupes musculaires. */
function TypeEditor({
  type,
  index,
  count,
  onChange,
  onMove,
  onRemove,
}: {
  type: SessionType
  index: number
  count: number
  onChange: (patch: Partial<SessionType>) => void
  onMove: (delta: number) => void
  onRemove: () => void
}) {
  const [newGroup, setNewGroup] = useState('')
  // Texte en cours de saisie : un nom vide n'est jamais enregistré (ni envoyé au compte).
  const [label, setLabel] = useState(type.label)
  const [seenLabel, setSeenLabel] = useState(type.label)
  if (seenLabel !== type.label) {
    setSeenLabel(type.label) // renommé ailleurs (synchro)
    if (type.label !== label) setLabel(type.label)
  }
  const groups = type.groups ?? []

  const editLabel = (text: string) => {
    setLabel(text)
    if (text.trim()) onChange({ label: text })
  }

  const addGroup = () => {
    const g = newGroup.trim()
    if (!g || groups.some((x) => x.toLowerCase() === g.toLowerCase())) return
    onChange({ groups: [...groups, g] })
    setNewGroup('')
  }

  return (
    <li className="type-card">
      <div className="type-row">
        <input
          type="color"
          value={type.color}
          onChange={(e) => onChange({ color: e.target.value })}
          aria-label={`Couleur de ${type.label}`}
        />
        <input
          type="text"
          maxLength={MAX_LABEL}
          value={label}
          onChange={(e) => editLabel(e.target.value)}
          onBlur={() => setLabel(type.label)}
          aria-label="Nom du type"
        />
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMove(-1)}
          aria-label="Monter"
        >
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
        <span>Modèle</span>
        <select
          value={type.kind}
          onChange={(e) => {
            const kind = e.target.value as SessionKind
            onChange({ kind, groups: kind === 'strength' ? (type.groups ?? []) : type.groups })
          }}
        >
          {KIND_IDS.map((k) => (
            <option key={k} value={k}>
              {KINDS[k].label} — {KINDS[k].help}
            </option>
          ))}
        </select>
      </label>

      {type.kind === 'strength' && (
        <div className="groups-editor">
          <span className="hint">Sous-cases proposées (muscles, exercices…) :</span>
          <div className="chips">
            {groups.map((g) => (
              <span key={g} className="chip removable">
                {g}
                <button
                  type="button"
                  aria-label={`Retirer ${g}`}
                  onClick={() => onChange({ groups: groups.filter((x) => x !== g) })}
                >
                  ✕
                </button>
              </span>
            ))}
          </div>
          <div className="add-group">
            <input
              type="text"
              placeholder="Ex. Bras, Épaules, Tractions…"
              maxLength={MAX_LABEL}
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addGroup()}
            />
            <button type="button" className="secondary" onClick={addGroup}>
              Ajouter
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

/** Réglages personnels affichés dans l'onglet Profil : types de séance, données. */
export function SettingsSections() {
  const { types, setTypes, exportBackup, importBackup, entries } = useStore()
  const cloud = useCloud()
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const notify = (text: string, error = false) => {
    setMessage(text)
    setIsError(error)
  }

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
    const id = `type-${Date.now().toString(36)}`
    const color = NEW_TYPE_COLORS[types.length % NEW_TYPE_COLORS.length]
    setTypes([...types, { id, label: 'Nouvelle séance', color, kind: 'simple' }])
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
          `Remplacer TOUTES les données actuelles${cloud.user ? ' (y compris celles de ton compte)' : ''} par ce fichier (${data.entries.length} jour(s), ${data.types.length} type(s) de séance) ?`,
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
      <h2 className="section-title">Types de séance</h2>
      <p className="hint">
        Crée tes types (Salle, Running, Yoga…) et choisis leur modèle : <b>Simple</b> (une case
        à cocher), <b>Distance & durée</b> (vitesse calculée) ou <b>Détaillée</b> (des
        sous-cases, ex. Bras, Épaules, Jambes pour la salle).
      </p>
      <ul className="type-list">
        {types.map((t, i) => (
          <TypeEditor
            key={t.id}
            type={t}
            index={i}
            count={types.length}
            onChange={(patch) => update(t.id, patch)}
            onMove={(d) => move(i, d)}
            onRemove={() => remove(t)}
          />
        ))}
      </ul>
      <button type="button" className="secondary" onClick={add}>
        + Ajouter un type de séance
      </button>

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
            <code>suivi-sport-AAAA-MM-JJ.json</code> avec tes types de séance et tous tes
            jours.
          </li>
          <li>
            <b>Importer</b> : choisis un fichier <code>.json</code> créé par « Exporter ».
            Les anciens fichiers (version « une case par muscle ») sont convertis
            automatiquement.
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
              <code>date</code> : AAAA-MM-JJ. <code>sessions</code> : une entrée par séance
              faite, avec l'identifiant (<code>id</code>) du type.
            </li>
            <li>
              <code>kind</code> : <code>simple</code>, <code>endurance</code> (distance &
              durée) ou <code>strength</code> (détaillée : sous-cases).
            </li>
            <li>
              Dans une séance : <code>groups</code> (sous-cases cochées),{' '}
              <code>exercises</code> (perfs : <code>name</code>, <code>sets</code>,{' '}
              <code>reps</code>, <code>kg</code>),{' '}
              <code>distanceKm</code> et <code>durationMin</code> (minutes). Sur le jour :{' '}
              <code>weight</code> (kg) et <code>note</code>. Tout est facultatif.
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
