export interface Category {
  id: string
  label: string
  color: string
}

/** Une journée. N'existe que si au moins une info est renseignée. */
export interface Entry {
  /** Clé locale "YYYY-MM-DD" */
  date: string
  /** ids des catégories cochées */
  done: string[]
  weight?: number
  note?: string
}

export interface BackupFile {
  app: 'sport-tracker'
  version: 1
  exportedAt: string
  categories: Category[]
  entries: Entry[]
}

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'dos', label: 'Dos', color: '#3b82f6' },
  { id: 'bras', label: 'Bras', color: '#ef4444' },
  { id: 'epaules', label: 'Épaules', color: '#f59e0b' },
  { id: 'abdos', label: 'Abdos', color: '#10b981' },
  { id: 'fesses', label: 'Fesses', color: '#ec4899' },
  { id: 'jambes', label: 'Jambes', color: '#8b5cf6' },
  { id: 'run', label: 'Run', color: '#06b6d4' },
  { id: 'yoga', label: 'Yoga', color: '#84cc16' },
  { id: 'equitation', label: 'Équitation', color: '#a16207' },
]
