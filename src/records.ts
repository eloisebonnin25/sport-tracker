import { fmtNum } from './sessions'
import type { Entry, ExerciseLog } from './types'

/**
 * Records de musculation, calculés à partir des perfs notées (rien n'est stocké à part).
 * Un même exercice est reconnu malgré les majuscules, accents et espaces :
 * « Développé couché » = « developpe  couche ».
 * Meilleure perf = la plus lourde ; à charge égale (ou sans charge), le plus de répétitions.
 */

export interface PersonalRecord {
  log: ExerciseLog
  date: string
}

export const exerciseKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** Une perf compte pour les records si elle a un nom et une charge ou des répétitions. */
export const isScored = (l: ExerciseLog) =>
  typeof l.name === 'string' && exerciseKey(l.name) !== '' && (l.kg !== undefined || l.reps !== undefined)

/** `a` fait strictement mieux que `b`. */
export function beats(a: ExerciseLog, b: ExerciseLog): boolean {
  const ka = a.kg ?? 0
  const kb = b.kg ?? 0
  if (ka !== kb) return ka > kb
  return (a.reps ?? 0) > (b.reps ?? 0)
}

/** Toutes les perfs comptées, triées par date. */
function scoredLogs(entries: Iterable<Entry>) {
  const out: { date: string; typeId: string; log: ExerciseLog }[] = []
  for (const e of entries) {
    for (const [typeId, s] of Object.entries(e.sessions)) {
      for (const log of s.exercises ?? []) if (isScored(log)) out.push({ date: e.date, typeId, log })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * Record de chaque exercice (clé : exerciseKey). Avec `before`, seuls les jours
 * antérieurs comptent : c'est le record « à battre » ce jour-là.
 */
export function bestByExercise(entries: Iterable<Entry>, before?: string) {
  const best = new Map<string, PersonalRecord>()
  for (const { date, log } of scoredLogs(entries)) {
    if (before !== undefined && date >= before) break
    const key = exerciseKey(log.name)
    const cur = best.get(key)
    // À égalité, le record reste au premier jour où il a été fait.
    if (!cur || beats(log, cur.log)) best.set(key, { log, date })
  }
  return best
}

/**
 * Records battus (pas le tout premier essai d'un exercice) :
 * jour → types de séance où c'est arrivé.
 */
export function recordDays(entries: Iterable<Entry>): Map<string, Set<string>> {
  const best = new Map<string, ExerciseLog>()
  const days = new Map<string, Set<string>>()
  const logs = scoredLogs(entries)
  // Les perfs d'un même jour sont comparées aux jours précédents seulement.
  for (let i = 0; i < logs.length; ) {
    const date = logs[i].date
    const sameDay: typeof logs = []
    while (i < logs.length && logs[i].date === date) sameDay.push(logs[i++])
    for (const { typeId, log } of sameDay) {
      const prev = best.get(exerciseKey(log.name))
      if (prev && beats(log, prev)) {
        if (!days.has(date)) days.set(date, new Set())
        days.get(date)!.add(typeId)
      }
    }
    for (const { log } of sameDay) {
      const key = exerciseKey(log.name)
      const prev = best.get(key)
      if (!prev || beats(log, prev)) best.set(key, log)
    }
  }
  return days
}

/** « 3 × 8 · 40 kg », « 12 reps », « 40 kg »… */
export function formatLog(l: ExerciseLog): string {
  const parts: string[] = []
  if (l.sets !== undefined && l.reps !== undefined) parts.push(`${fmtNum(l.sets)} × ${fmtNum(l.reps)}`)
  else if (l.reps !== undefined) parts.push(`${fmtNum(l.reps)} reps`)
  else if (l.sets !== undefined) parts.push(`${fmtNum(l.sets)} séries`)
  if (l.kg !== undefined) parts.push(`${fmtNum(l.kg)} kg`)
  return parts.join(' · ')
}
