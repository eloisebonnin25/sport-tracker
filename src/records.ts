import { fmtNum, speedKmh } from './sessions'
import type { Entry, ExerciseData, SetLine } from './types'

/**
 * Records par exercice, calculés à partir des perfs notées (rien n'est stocké à part).
 * - Musculation : charge max (la plus lourde ; à charge égale ou sans charge, le plus
 *   de reps : les tractions comptent donc en reps) et reps max (en une ligne).
 * - Endurance : distance, durée et vitesse max.
 * Un « record battu » (🏆) : charge, distance, durée ou vitesse meilleure que tous les
 * jours précédents. Le tout premier essai d'un exercice n'en est pas un.
 */

export interface Dated<T> {
  value: T
  date: string
}

export interface ExerciseRecords {
  load?: Dated<SetLine>
  reps?: Dated<SetLine>
  distance?: Dated<number>
  duration?: Dated<number>
  speed?: Dated<number>
}

export type Metric = keyof ExerciseRecords

/** Records qui donnent un 🏆 (les reps max sont déjà prises en compte par la charge). */
const TROPHY: Metric[] = ['load', 'distance', 'duration', 'speed']

/** Une ligne compte si elle a une charge ou des reps. */
export const isScored = (l: SetLine) => l.kg !== undefined || l.reps !== undefined

/** `a` fait strictement mieux que `b` : plus lourd, puis plus de reps. */
export function beats(a: SetLine, b: SetLine): boolean {
  const ka = a.kg ?? 0
  const kb = b.kg ?? 0
  if (ka !== kb) return ka > kb
  return (a.reps ?? 0) > (b.reps ?? 0)
}

/** Plus de reps, puis plus lourd. */
function beatsReps(a: SetLine, b: SetLine): boolean {
  const ra = a.reps ?? 0
  const rb = b.reps ?? 0
  if (ra !== rb) return ra > rb
  return (a.kg ?? 0) > (b.kg ?? 0)
}

/** Meilleures valeurs d'une perf (une séance, ou un jour entier). */
export interface Perf {
  load?: SetLine
  reps?: SetLine
  distance?: number
  duration?: number
  speed?: number
}

type Value = SetLine | number

/** `a` fait strictement mieux que `b` pour cette mesure. */
function better(k: Metric, a: Value, b: Value): boolean {
  if (k === 'load') return beats(a as SetLine, b as SetLine)
  if (k === 'reps') return beatsReps(a as SetLine, b as SetLine)
  return (a as number) > (b as number)
}

const valueOf = (p: Perf, k: Metric) => (p as Record<Metric, Value | undefined>)[k]
const recordOf = (r: ExerciseRecords, k: Metric): Value | undefined => r[k]?.value

export function perfOf(d: ExerciseData): Perf {
  const p: Perf = {}
  for (const l of d.sets ?? []) {
    if (!isScored(l)) continue
    if (!p.load || beats(l, p.load)) p.load = l
    if (l.reps !== undefined && (!p.reps || beatsReps(l, p.reps))) p.reps = l
  }
  if (d.distanceKm) p.distance = d.distanceKm
  if (d.durationMin) p.duration = d.durationMin
  const speed = speedKmh(d)
  if (speed) p.speed = speed
  return p
}

function mergePerf(a: Perf, b: Perf): Perf {
  const out = { ...a } as Record<Metric, Value | undefined>
  for (const k of Object.keys(b) as Metric[]) {
    const v = valueOf(b, k)
    const cur = out[k]
    if (v !== undefined && (cur === undefined || better(k, v, cur))) out[k] = v
  }
  return out as Perf
}

/** Records de `rec` battus par `perf` (sans compter les records encore inexistants). */
export function beaten(rec: ExerciseRecords | undefined, perf: Perf, metrics = TROPHY): Metric[] {
  if (!rec) return []
  return metrics.filter((k) => {
    const v = valueOf(perf, k)
    const r = recordOf(rec, k)
    return v !== undefined && r !== undefined && better(k, v, r)
  })
}

function improve(rec: ExerciseRecords, perf: Perf, date: string): ExerciseRecords {
  const out = { ...rec } as Record<Metric, Dated<Value> | undefined>
  for (const k of Object.keys(perf) as Metric[]) {
    const v = valueOf(perf, k)
    const r = recordOf(rec, k)
    if (v !== undefined && (r === undefined || better(k, v, r))) out[k] = { value: v, date }
  }
  return out as ExerciseRecords
}

/** Perfs regroupées par jour (ordre chronologique), puis par exercice. */
function byDay(entries: Iterable<Entry>) {
  const days: { date: string; perfs: Map<string, { perf: Perf; sessions: [string, Perf][] }> }[] = []
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date))) {
    const perfs = new Map<string, { perf: Perf; sessions: [string, Perf][] }>()
    for (const [typeId, s] of Object.entries(e.sessions)) {
      for (const [exId, d] of Object.entries(s.exercises ?? {})) {
        const p = perfOf(d)
        if (!Object.keys(p).length) continue
        const cur = perfs.get(exId)
        if (cur) {
          cur.perf = mergePerf(cur.perf, p)
          cur.sessions.push([typeId, p])
        } else perfs.set(exId, { perf: p, sessions: [[typeId, p]] })
      }
    }
    if (perfs.size) days.push({ date: e.date, perfs })
  }
  return days
}

/**
 * Records de chaque exercice (clé : identifiant). Avec `before`, seuls les jours
 * antérieurs comptent : ce sont les records « à battre » ce jour-là.
 * À égalité, le record reste au premier jour où il a été fait.
 */
export function recordsByExercise(entries: Iterable<Entry>, before?: string) {
  const out = new Map<string, ExerciseRecords>()
  for (const { date, perfs } of byDay(entries)) {
    if (before !== undefined && date >= before) break
    for (const [exId, { perf }] of perfs) out.set(exId, improve(out.get(exId) ?? {}, perf, date))
  }
  return out
}

/** Jours où un record a été battu → séances où c'est arrivé. */
export function recordDays(entries: Iterable<Entry>): Map<string, Set<string>> {
  const recs = new Map<string, ExerciseRecords>()
  const days = new Map<string, Set<string>>()
  for (const { date, perfs } of byDay(entries)) {
    // Les perfs d'un même jour sont comparées aux jours précédents seulement.
    for (const [exId, { sessions }] of perfs) {
      for (const [typeId, p] of sessions) {
        if (beaten(recs.get(exId), p).length) {
          if (!days.has(date)) days.set(date, new Set())
          days.get(date)!.add(typeId)
        }
      }
    }
    for (const [exId, { perf }] of perfs) recs.set(exId, improve(recs.get(exId) ?? {}, perf, date))
  }
  return days
}

/** « 3 × 8 · 40 kg », « 12 reps », « 40 kg »… */
export function formatLine(l: SetLine): string {
  const parts: string[] = []
  if (l.count !== undefined && l.reps !== undefined) parts.push(`${fmtNum(l.count)} × ${fmtNum(l.reps)}`)
  else if (l.reps !== undefined) parts.push(`${fmtNum(l.reps)} reps`)
  else if (l.count !== undefined) parts.push(`${fmtNum(l.count)} séries`)
  if (l.kg !== undefined) parts.push(`${fmtNum(l.kg)} kg`)
  return parts.join(' · ')
}
