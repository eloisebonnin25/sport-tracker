import type { Entry, SessionData, SessionKind, SessionType } from './types'

export const KINDS: Record<SessionKind, { label: string; help: string }> = {
  simple: { label: 'Simple', help: 'case à cocher' },
  endurance: { label: 'Distance & durée', help: 'course, vélo, natation' },
  strength: { label: 'Détaillée', help: 'sous-cases à cocher' },
}

/** Seul le modèle « distance & durée » a une durée (pour calculer la vitesse). */
export const hasDistance = (k: SessionKind) => k === 'endurance'

export const hasSession = (e?: Entry) => !!e && Object.keys(e.sessions).length > 0

/**
 * Ancien modèle « durée » (version de test précédente) : devenu « simple ».
 * Les données déjà saisies ne sont pas supprimées.
 */
export function normalizeTypes(types: SessionType[]): SessionType[] {
  return types.map((t) =>
    (t.kind as string) === 'duration' ? { ...t, kind: 'simple' } : t,
  )
}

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

export function speedKmh(d: SessionData): number | undefined {
  if (!d.durationMin || !d.distanceKm) return undefined
  return d.distanceKm / (d.durationMin / 60)
}

/** Allure en min/km, ex. 5'30 */
export function formatPace(d: SessionData): string | undefined {
  if (!d.durationMin || !d.distanceKm) return undefined
  const pace = d.durationMin / d.distanceKm
  let m = Math.floor(pace)
  let s = Math.round((pace - m) * 60)
  if (s === 60) {
    m += 1
    s = 0
  }
  return `${m}'${String(s).padStart(2, '0')}/km`
}

/** Petits morceaux de texte décrivant une séance (liste du journal). */
export function summarize(type: SessionType, data: SessionData): string[] {
  const parts: string[] = []
  if (type.kind === 'strength' && data.groups?.length) parts.push(data.groups.join(', '))
  const perfs = data.exercises?.filter((l) => l.name.trim()).length ?? 0
  if (perfs) parts.push(`${perfs} perf${perfs > 1 ? 's' : ''}`)
  if (type.kind === 'endurance') {
    if (data.distanceKm) parts.push(`${fmtNum(data.distanceKm)} km`)
    if (data.durationMin) parts.push(formatDuration(data.durationMin))
  }
  return parts
}
