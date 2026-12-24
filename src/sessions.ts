import type {
  Entry,
  Exercise,
  ExerciseData,
  ExerciseKind,
  SessionData,
  SessionKind,
  SessionType,
} from './types'

export const KINDS: Record<SessionKind, { label: string; help: string }> = {
  simple: { label: 'Simple', help: 'une case à cocher' },
  exercises: { label: 'Avec exercices', help: 'des exercices à cocher dedans' },
}

export const EXERCISE_KINDS: Record<ExerciseKind, { label: string; help: string }> = {
  strength: { label: 'Musculation', help: 'séries × reps × charge' },
  endurance: { label: 'Endurance', help: 'distance & durée' },
}

export const hasSession = (e?: Entry) => !!e && Object.keys(e.sessions).length > 0

/** Nombre affiché à la française (virgule, 2 décimales au plus). */
export const fmtNum = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

/** Nombre saisi avec une virgule ou un point ; undefined si illisible. */
export function parseNum(text: string): number | undefined {
  const n = parseFloat(text.replace(',', '.'))
  return Number.isNaN(n) ? undefined : n
}

export function formatDuration(min: number): string {
  if (min < 60) return `${fmtNum(min)} min`
  const h = Math.floor(min / 60)
  const m = Math.round(min - h * 60)
  return `${h}h${String(m).padStart(2, '0')}`
}

export function speedKmh(d: ExerciseData): number | undefined {
  if (!d.durationMin || !d.distanceKm) return undefined
  return d.distanceKm / (d.durationMin / 60)
}

/** Allure en min/km à partir d'une vitesse, ex. 5'30/km */
export function formatPace(kmh: number): string {
  const pace = 60 / kmh
  let m = Math.floor(pace)
  let s = Math.round((pace - m) * 60)
  if (s === 60) {
    m += 1
    s = 0
  }
  return `${m}'${String(s).padStart(2, '0')}/km`
}

/** Exercices cochés d'une séance, dans l'ordre de la séance (exercices supprimés exclus). */
export function doneExercises(
  type: SessionType,
  data: SessionData,
  byId: Map<string, Exercise>,
): { exercise: Exercise; data: ExerciseData }[] {
  const done = data.exercises ?? {}
  const order = [...(type.exerciseIds ?? []), ...Object.keys(done)]
  return [...new Set(order)]
    .filter((id) => id in done && byId.has(id))
    .map((id) => ({ exercise: byId.get(id)!, data: done[id] }))
}

/** Petits morceaux de texte décrivant une séance (liste du journal). */
export function summarize(
  type: SessionType,
  data: SessionData,
  byId: Map<string, Exercise>,
): string[] {
  if (type.kind !== 'exercises') return []
  const names = doneExercises(type, data, byId).map(({ exercise, data: d }) =>
    exercise.kind === 'endurance' && d.distanceKm
      ? `${exercise.name} ${fmtNum(d.distanceKm)} km`
      : exercise.name,
  )
  return names.length ? [names.join(', ')] : []
}
