import { useEffect, useState } from 'react'

const pad = (n: number) => String(n).padStart(2, '0')

/** Date locale -> "YYYY-MM-DD" (jamais via toISOString : décalage UTC). */
export function toKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const todayKey = () => toKey(new Date())

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

export function monthKeys(year: number, month: number): string[] {
  return Array.from({ length: daysInMonth(year, month) }, (_, i) =>
    toKey(new Date(year, month, i + 1)),
  )
}

/** Mois numérotés en continu (année × 12 + mois) : facile à comparer et à décaler. */
export const monthIndex = (key: string) => {
  const d = fromKey(key)
  return d.getFullYear() * 12 + d.getMonth()
}
export const splitMonth = (index: number) => ({
  year: Math.floor(index / 12),
  month: ((index % 12) + 12) % 12,
})

const fmtLong = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
})
const fmtWeekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' })
const fmtMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long' })
const fmtMonthShort = new Intl.DateTimeFormat('fr-FR', { month: 'short' })

const fmtShort = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

export const formatLong = (key: string) => fmtLong.format(fromKey(key))
/** « 12 déc. 2026 » */
export const formatShort = (key: string) => fmtShort.format(fromKey(key))
export const formatWeekday = (key: string) => fmtWeekday.format(fromKey(key))
export const monthName = (month: number) => fmtMonth.format(new Date(2000, month, 1))
export const monthNameShort = (month: number) =>
  fmtMonthShort.format(new Date(2000, month, 1))

/** Clé du jour courant, mise à jour si l'app reste ouverte après minuit. */
export function useTodayKey(): string {
  const [key, setKey] = useState(todayKey)
  useEffect(() => {
    const refresh = () => setKey(todayKey())
    document.addEventListener('visibilitychange', refresh)
    const id = window.setInterval(refresh, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.clearInterval(id)
    }
  }, [])
  return key
}
