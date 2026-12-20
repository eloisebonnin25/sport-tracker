import {
  DEFAULT_TYPES,
  type Entry,
  type LegacyCategory,
  type LegacyEntry,
  type SessionData,
  type SessionType,
} from './types'

/** Catégories par défaut de la version 1 (utilisées si jamais modifiées). */
export const LEGACY_DEFAULT_CATEGORIES: LegacyCategory[] = [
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

const STRENGTH_IDS = ['dos', 'bras', 'epaules', 'abdos', 'fesses', 'jambes']
const SALLE_ID = 'salle'

/**
 * v1 -> v2 :
 * - les groupes musculaires deviennent les groupes d'un type « Salle » ;
 * - run devient un type « distance & durée », yoga/équitation un type « durée » ;
 * - les éventuelles catégories ajoutées par l'utilisateur deviennent des types simples.
 * Fonction pure : ne modifie jamais les données d'origine.
 */
export function migrateLegacy(
  categories: LegacyCategory[],
  entries: LegacyEntry[],
): { types: SessionType[]; entries: Entry[] } {
  const cats = categories.length ? categories : LEGACY_DEFAULT_CATEGORIES
  const byId = new Map(cats.map((c) => [c.id, c]))

  const types: SessionType[] = []
  const strengthLabels = new Map<string, string>()
  for (const c of cats) {
    if (STRENGTH_IDS.includes(c.id)) {
      if (!strengthLabels.size) {
        types.push({
          id: SALLE_ID,
          label: 'Salle',
          color: '#3b82f6',
          kind: 'strength',
          groups: [],
        })
      }
      strengthLabels.set(c.id, c.label)
      types.find((t) => t.id === SALLE_ID)!.groups!.push(c.label)
    } else if (c.id === 'run') {
      types.push({ id: c.id, label: c.label, color: c.color, kind: 'endurance' })
    } else if (c.id === 'yoga' || c.id === 'equitation') {
      types.push({ id: c.id, label: c.label, color: c.color, kind: 'duration' })
    } else {
      types.push({ id: c.id, label: c.label, color: c.color, kind: 'simple' })
    }
  }

  const out: Entry[] = []
  for (const e of entries) {
    const sessions: Record<string, SessionData> = {}
    for (const id of e.done ?? []) {
      const cat = byId.get(id)
      if (!cat) continue
      if (STRENGTH_IDS.includes(id)) {
        const s = (sessions[SALLE_ID] ??= { groups: [] })
        s.groups!.push(strengthLabels.get(id) ?? cat.label)
      } else {
        sessions[id] = {}
      }
    }
    const entry: Entry = { date: e.date, sessions }
    if (e.weight !== undefined) entry.weight = e.weight
    if (e.note) entry.note = e.note
    if (Object.keys(sessions).length || entry.weight !== undefined || entry.note)
      out.push(entry)
  }
  return { types: types.length ? types : DEFAULT_TYPES, entries: out }
}
