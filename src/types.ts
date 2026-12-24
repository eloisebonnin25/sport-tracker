/**
 * Modèle de données v3 : deux niveaux, Séance > Exercices.
 * - On coche une SÉANCE (Salle - Dos, Running, Yoga…) : simple (une case) ou avec exercices.
 * - Une séance « avec exercices » propose des EXERCICES, pris dans une bibliothèque
 *   commune (un exercice peut servir dans plusieurs séances). On les coche à leur tour
 *   et on peut noter la perf, selon le type d'exercice (musculation ou endurance).
 */
/** Mesures notées sur une séance « avec métriques » (pas sur un exercice). */
export type SessionMetric = 'distance' | 'duration' | 'elevation'
export const SESSION_METRICS: SessionMetric[] = ['distance', 'duration', 'elevation']

export type SessionKind = 'simple' | 'metrics' | 'exercises'

export interface SessionType {
  id: string
  label: string
  color: string
  kind: SessionKind
  /** Mesures proposées (kind = metrics). */
  metrics?: SessionMetric[]
  /** Exercices proposés, dans l'ordre d'affichage (kind = exercises). */
  exerciseIds?: string[]
}

export type ExerciseKind = 'strength' | 'endurance'

export interface Exercise {
  id: string
  name: string
  kind: ExerciseKind
}

/** Une ligne de séries : « 3 × 8 à 40 kg ». Tout est facultatif. */
export interface SetLine {
  count?: number
  reps?: number
  kg?: number
}

/** Perf notée pour un exercice coché. Coché sans détail = {}. */
export interface ExerciseData {
  /** Musculation : une ligne en général, plusieurs si les séries diffèrent. */
  sets?: SetLine[]
  /** Endurance : la vitesse est calculée. */
  distanceKm?: number
  durationMin?: number
}

/** Valeurs notées d'une séance « avec métriques ». */
export interface SessionMetrics {
  distanceKm?: number
  durationMin?: number
  /** Dénivelé positif, en mètres. */
  elevationM?: number
}

/** Une séance cochée. Sans rien de noté = {}. */
export interface SessionData {
  /** Séance avec métriques : distance, durée, dénivelé. */
  metrics?: SessionMetrics
  /** exerciseId -> perf. Présence de la clé = exercice fait. */
  exercises?: Record<string, ExerciseData>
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
  version: 3
  exportedAt: string
  types: SessionType[]
  exercises: Exercise[]
  entries: Entry[]
}

/* ---------- Formats lus pour migration (v2 et données encore à l'ancien format) ---------- */

/** Ancienne perf (v2) : un nom libre, pas d'identifiant d'exercice. */
export interface V2ExerciseLog {
  name: string
  sets?: number
  reps?: number
  kg?: number
}

/** Type de séance tel que stocké : ancien modèle (endurance, strength + groups…) ou actuel. */
export interface RawType {
  id: string
  label: string
  color: string
  kind: string
  groups?: string[]
  exerciseIds?: string[]
  metrics?: string[]
}

export interface RawSessionData {
  /** v2 : sous-cases cochées. */
  groups?: string[]
  /** v2 : liste de perfs ; v3 : exerciseId -> perf. */
  exercises?: V2ExerciseLog[] | Record<string, ExerciseData>
  /** v2 : distance & durée au niveau de la séance. */
  durationMin?: number
  distanceKm?: number
  /** v3 : métriques d'une séance « avec métriques ». */
  metrics?: SessionMetrics
  note?: string
}

export interface RawEntry {
  date: string
  sessions: Record<string, RawSessionData>
  weight?: number
  note?: string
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

/** Limites identiques aux règles du serveur (supabase/schema.sql). */
export const MAX_LABEL = 60 // nom d'une séance ou d'un exercice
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
