import {
  MAX_LABEL,
  SESSION_METRICS,
  type Entry,
  type Exercise,
  type ExerciseData,
  type RawEntry,
  type RawSessionData,
  type RawType,
  type SessionData,
  type SessionType,
  type SetLine,
  type V2ExerciseLog,
} from './types'

/**
 * Passage au modèle Séance > Exercices, sans dépendance au navigateur (testé seul :
 * scripts/test-model.ts).
 *
 * Les données à l'ancien format ne sont jamais réécrites d'office : elles sont
 * converties à la lecture (au chargement, à la réception depuis le compte, à
 * l'import). Un jour repasse au nouveau format quand on le modifie.
 * Les identifiants d'exercices issus de la migration sont tirés des noms : deux
 * appareils qui migrent les mêmes données obtiennent les mêmes exercices.
 */

/** Un même nom malgré majuscules, accents et espaces : « Développé couché » = « developpe  couche ». */
export const exerciseKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Identifiant stable d'un exercice tiré de son nom (« Développé couché » → « n-developpe-couche »). */
export function nameId(name: string): string {
  const key = exerciseKey(name)
  const slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (slug) return `n-${slug}`
  // Nom sans lettre latine ni chiffre : petite empreinte du nom.
  let h = 0
  for (const c of key) h = (h * 31 + c.codePointAt(0)!) >>> 0
  return `n-${h.toString(36)}`
}

/** Exercice d'endurance qui reprend la distance et la durée d'une ancienne séance « distance & durée ». */
export const typeExerciseId = (typeId: string) => `t-${typeId}`

/** Nouvel identifiant (séance ou exercice créé par l'utilisateur). */
export const newId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const unique = (ids: string[]) => [...new Set(ids)]

/**
 * Ancien modèle → actuel :
 * - simple (et l'ancien « duration ») → simple ;
 * - endurance (Running…) → avec exercices, un exercice d'endurance du même nom ;
 * - strength (sous-cases) → avec exercices, chaque sous-case devient un exercice.
 */
export function normalizeType(t: RawType): SessionType {
  const base = { id: t.id, label: t.label, color: t.color }
  const metrics = SESSION_METRICS.filter((m) => t.metrics?.includes(m))
  // Une séance qui change de type garde ses réglages (exercices, mesures) pour un éventuel retour.
  const extras = {
    ...(metrics.length ? { metrics } : {}),
    ...(t.exerciseIds?.length ? { exerciseIds: unique(t.exerciseIds) } : {}),
  }
  switch (t.kind) {
    case 'exercises':
      return { ...base, ...extras, kind: 'exercises', exerciseIds: unique(t.exerciseIds ?? []) }
    case 'metrics':
      return { ...base, ...extras, kind: 'metrics', metrics: metrics.length ? metrics : [...SESSION_METRICS] }
    case 'endurance':
      return { ...base, kind: 'exercises', exerciseIds: [typeExerciseId(t.id)] }
    case 'strength':
      return { ...base, kind: 'exercises', exerciseIds: unique((t.groups ?? []).map(nameId)) }
    default:
      return { ...base, ...extras, kind: 'simple' }
  }
}

const isOldSession = (d: RawSessionData) =>
  Array.isArray(d.exercises) ||
  d.groups !== undefined ||
  d.distanceKm !== undefined ||
  d.durationMin !== undefined

function lineFromLog(log: V2ExerciseLog): SetLine {
  const line: SetLine = {}
  if (typeof log.sets === 'number') line.count = log.sets
  if (typeof log.reps === 'number') line.reps = log.reps
  if (typeof log.kg === 'number') line.kg = log.kg
  return line
}

export function normalizeSession(typeId: string, d: RawSessionData): SessionData {
  if (!isOldSession(d)) return d as SessionData
  const exercises: Record<string, ExerciseData> = {}
  for (const g of d.groups ?? []) if (exerciseKey(g)) exercises[nameId(g)] ??= {}
  for (const log of Array.isArray(d.exercises) ? d.exercises : []) {
    if (typeof log?.name !== 'string' || !exerciseKey(log.name)) continue
    const cur = (exercises[nameId(log.name)] ??= {})
    const line = lineFromLog(log)
    if (Object.keys(line).length) (cur.sets ??= []).push(line)
  }
  if (d.distanceKm !== undefined || d.durationMin !== undefined) {
    const cur = (exercises[typeExerciseId(typeId)] ??= {})
    if (d.distanceKm !== undefined) cur.distanceKm = d.distanceKm
    if (d.durationMin !== undefined) cur.durationMin = d.durationMin
  }
  const out: SessionData = {}
  if (Object.keys(exercises).length) out.exercises = exercises
  if (d.note) out.note = d.note
  return out
}

export function normalizeEntry(e: RawEntry): Entry {
  const sessions: Record<string, SessionData> = {}
  for (const [typeId, d] of Object.entries(e.sessions ?? {})) {
    sessions[typeId] = normalizeSession(typeId, d ?? {})
  }
  const out: Entry = { date: e.date, sessions }
  if (e.weight !== undefined) out.weight = e.weight
  if (e.note) out.note = e.note
  return out
}

/**
 * Bibliothèque d'exercices tirée des données à l'ancien format : sous-cases et
 * perfs notées (musculation), séances « distance & durée » (endurance).
 */
export function deriveExercises(types: RawType[], entries: RawEntry[]): Exercise[] {
  const out = new Map<string, Exercise>()
  const add = (id: string, name: string, kind: Exercise['kind']) => {
    const clean = name.trim().slice(0, MAX_LABEL)
    if (clean && !out.has(id)) out.set(id, { id, name: clean, kind })
  }
  const labels = new Map(types.map((t) => [t.id, t.label]))
  for (const t of types) {
    if (t.kind === 'endurance') add(typeExerciseId(t.id), t.label, 'endurance')
    if (t.kind === 'strength') for (const g of t.groups ?? []) add(nameId(g), g, 'strength')
  }
  for (const e of entries) {
    for (const [typeId, d] of Object.entries(e.sessions ?? {})) {
      if (!d || !isOldSession(d)) continue
      for (const g of d.groups ?? []) add(nameId(g), g, 'strength')
      for (const log of Array.isArray(d.exercises) ? d.exercises : []) {
        if (typeof log?.name === 'string') add(nameId(log.name), log.name, 'strength')
      }
      if (d.distanceKm !== undefined || d.durationMin !== undefined) {
        add(typeExerciseId(typeId), labels.get(typeId) ?? 'Endurance', 'endurance')
      }
    }
  }
  return [...out.values()]
}

/** Données complètes à l'ancien format (fichier v2, ancienne base) → modèle actuel. */
export function migrateV2(types: RawType[], entries: RawEntry[]) {
  return {
    types: types.map(normalizeType),
    exercises: deriveExercises(types, entries),
    entries: entries.map(normalizeEntry),
  }
}
