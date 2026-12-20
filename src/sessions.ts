import type { Entry, SessionData, SessionKind, SessionType } from './types'

export const KINDS: Record<SessionKind, { label: string; help: string }> = {
  simple: { label: 'Simple', help: 'Juste cocher la séance' },
  duration: { label: 'Durée', help: 'Cocher + durée facultative' },
  endurance: {
    label: 'Distance & durée',
    help: 'Course, vélo, natation… la vitesse est calculée',
  },
  strength: { label: 'Musculation', help: 'Choisir les groupes musculaires travaillés' },
}

export const hasDuration = (k: SessionKind) => k !== 'simple'
export const hasDistance = (k: SessionKind) => k === 'endurance'

export const hasSession = (e?: Entry) => !!e && Object.keys(e.sessions).length > 0

export const fmtNum = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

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
  if (data.distanceKm) parts.push(`${fmtNum(data.distanceKm)} km`)
  if (data.durationMin) parts.push(formatDuration(data.durationMin))
  return parts
}
