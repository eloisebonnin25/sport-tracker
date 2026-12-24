/**
 * Modèle de données v2 : on coche un TYPE DE SÉANCE (Salle, Running…), dont le
 * modèle (kind) décide des champs facultatifs à remplir.
 */
export type SessionKind = 'simple' | 'endurance' | 'strength'

export interface SessionType {
  id: string
  label: string
  color: string
  kind: SessionKind
  /** Sous-cases proposées (kind = strength, affiché « Détaillée »). */
  groups?: string[]
}

/** Une perf notée pendant une séance détaillée : tout est facultatif sauf le nom. */
export interface ExerciseLog {
  name: string
  sets?: number
  reps?: number
  kg?: number
}

/** Détails facultatifs d'une séance. Une séance cochée sans détail = {}. */
export interface SessionData {
  /** Sous-cases cochées (kind = strength). */
  groups?: string[]
  /** Perfs (séries × reps × kg) notées pour cette séance (kind = strength) : base des records. */
  exercises?: ExerciseLog[]
  /** Distance & durée (kind = endurance) : la vitesse est calculée. */
  durationMin?: number
  distanceKm?: number
  /** Ancienne note par séance : plus saisie, conservée pour les données existantes. */
  note?: string
}

/** Une journée. N'existe que si au moins une info est renseignée. */
export interface Entry {
  /** Clé locale "YYYY-MM-DD" */
  date: string
  /** typeId -> détails. Présence de la clé = séance faite ce jour-là. */
  sessions: Record<string, SessionData>
  weight?: number
  note?: string
}

export interface BackupFile {
  app: 'sport-tracker'
  version: 2
  exportedAt: string
  types: SessionType[]
  entries: Entry[]
}

/* ---------- Ancien format (v1 : une case par groupe musculaire) ---------- */
export interface LegacyCategory {
  id: string
  label: string
  color: string
}
export interface LegacyEntry {
  date: string
  done: string[]
  weight?: number
  note?: string
}

export const DEFAULT_TYPES: SessionType[] = [
  {
    id: 'salle',
    label: 'Salle',
    color: '#3b82f6',
    kind: 'strength',
    groups: ['Dos', 'Pecs', 'Épaules', 'Bras', 'Abdos', 'Fesses', 'Jambes'],
  },
  { id: 'run', label: 'Running', color: '#06b6d4', kind: 'endurance' },
  { id: 'velo', label: 'Vélo', color: '#f59e0b', kind: 'endurance' },
  { id: 'yoga', label: 'Yoga', color: '#84cc16', kind: 'simple' },
  { id: 'equitation', label: 'Équitation', color: '#a16207', kind: 'simple' },
]

/** Limites identiques aux règles du serveur (supabase/schema.sql). */
export const MAX_LABEL = 60 // nom d'un type de séance
export const MAX_WEIGHT = 500 // kg, exclu
export const MAX_NOTE = 5000 // caractères

export const NEW_TYPE_COLORS = [
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#10b981',
  '#f97316',
  '#0ea5e9',
]
