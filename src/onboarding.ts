import { nameId } from './model'
import type { Exercise, ExerciseKind, SessionType } from './types'

/** Sports proposés à la première ouverture. */
export type SportId =
  | 'salle'
  | 'run'
  | 'velo'
  | 'natation'
  | 'yoga'
  | 'fitness'
  | 'danse'
  | 'autre'

export const SPORTS: { id: SportId; label: string; color: string }[] = [
  { id: 'salle', label: 'Salle de sport', color: '#3b82f6' },
  { id: 'run', label: 'Running', color: '#06b6d4' },
  { id: 'velo', label: 'Vélo', color: '#f59e0b' },
  { id: 'natation', label: 'Natation', color: '#0ea5e9' },
  { id: 'yoga', label: 'Yoga', color: '#84cc16' },
  { id: 'fitness', label: 'Fitness', color: '#ec4899' },
  { id: 'danse', label: 'Danse', color: '#8b5cf6' },
  { id: 'autre', label: 'Autre', color: '#64748b' },
]

/** Séance de départ : [id, nom, couleur, exercices (nom, type)]. */
type Preset = [string, string, string, [string, ExerciseKind][]]

const S = 'strength'
const E = 'endurance'

const PRESETS: Record<SportId, Preset[]> = {
  // La salle : une séance par groupe musculaire, avec ses exercices.
  salle: [
    ['dos', 'Dos', '#2563eb', [['Tractions', S], ['Rowing', S], ['Tirage vertical', S], ['Soulevé de terre', S]]],
    ['pecs', 'Pecs', '#7c3aed', [['Développé couché', S], ['Pompes', S], ['Écarté', S]]],
    ['epaules', 'Épaules', '#db2777', [['Développé militaire', S], ['Élévations latérales', S], ['Oiseau', S]]],
    ['bras', 'Bras', '#ea580c', [['Curl biceps', S], ['Extensions triceps', S], ['Dips', S]]],
    ['abdos', 'Abdos', '#16a34a', [['Crunch', S], ['Relevés de jambes', S], ['Russian twist', S]]],
    ['fesses', 'Fesses', '#e11d48', [['Hip thrust', S], ['Fentes', S], ['Abduction', S]]],
    ['jambes', 'Jambes', '#0d9488', [['Squat', S], ['Presse', S], ['Leg curl', S], ['Mollets', S]]],
  ],
  run: [['run', 'Running', '#06b6d4', [['Footing', E], ['Fractionné', E]]]],
  velo: [['velo', 'Vélo', '#f59e0b', [['Sortie vélo', E]]]],
  natation: [['natation', 'Natation', '#0ea5e9', [['Crawl', E], ['Brasse', E]]]],
  yoga: [['yoga', 'Yoga', '#84cc16', []]],
  fitness: [['fitness', 'Fitness', '#ec4899', []]],
  danse: [['danse', 'Danse', '#8b5cf6', []]],
  autre: [['autre', 'Autre', '#64748b', []]],
}

/** Séances et exercices de départ, dans l'ordre de la liste des sports. */
export function buildStart(selected: SportId[]): { types: SessionType[]; exercises: Exercise[] } {
  const types: SessionType[] = []
  const exercises = new Map<string, Exercise>()
  for (const s of SPORTS) {
    if (!selected.includes(s.id)) continue
    for (const [id, label, color, list] of PRESETS[s.id]) {
      const ids = list.map(([name, kind]) => {
        const ex = { id: nameId(name), name, kind }
        if (!exercises.has(ex.id)) exercises.set(ex.id, ex)
        return ex.id
      })
      types.push(
        ids.length
          ? { id, label, color, kind: 'exercises', exerciseIds: ids }
          : { id, label, color, kind: 'simple' },
      )
    }
  }
  return { types, exercises: [...exercises.values()] }
}

/** Avant l'accueil, ou après effacement de l'appareil. */
export const DEFAULT_START = buildStart(['salle', 'run', 'velo', 'yoga'])
