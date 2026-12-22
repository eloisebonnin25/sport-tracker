import type { SessionType } from './types'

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

/** Salle : une case « Salle de sport » + muscles, ou une case par muscle + exercices. */
export type GymMode = 'session' | 'muscles'

export const SPORTS: SessionType[] = [
  {
    id: 'salle',
    label: 'Salle de sport',
    color: '#3b82f6',
    kind: 'strength',
    groups: ['Dos', 'Pecs', 'Épaules', 'Bras', 'Abdos', 'Fesses', 'Jambes'],
  },
  { id: 'run', label: 'Running', color: '#06b6d4', kind: 'endurance' },
  { id: 'velo', label: 'Vélo', color: '#f59e0b', kind: 'endurance' },
  { id: 'natation', label: 'Natation', color: '#0ea5e9', kind: 'endurance' },
  { id: 'yoga', label: 'Yoga', color: '#84cc16', kind: 'simple' },
  { id: 'fitness', label: 'Fitness', color: '#ec4899', kind: 'simple' },
  { id: 'danse', label: 'Danse', color: '#8b5cf6', kind: 'simple' },
  { id: 'autre', label: 'Autre', color: '#64748b', kind: 'simple' },
]

/** Mode « une case par muscle » : chaque groupe devient un type, avec ses exercices. */
export const MUSCLE_TYPES: SessionType[] = [
  { id: 'dos', label: 'Dos', color: '#2563eb', kind: 'strength', groups: ['Tractions', 'Rowing', 'Tirage vertical', 'Soulevé de terre'] },
  { id: 'pecs', label: 'Pecs', color: '#7c3aed', kind: 'strength', groups: ['Développé couché', 'Pompes', 'Écarté'] },
  { id: 'epaules', label: 'Épaules', color: '#db2777', kind: 'strength', groups: ['Développé militaire', 'Élévations latérales', 'Oiseau'] },
  { id: 'bras', label: 'Bras', color: '#ea580c', kind: 'strength', groups: ['Curl biceps', 'Extensions triceps', 'Dips'] },
  { id: 'abdos', label: 'Abdos', color: '#16a34a', kind: 'strength', groups: ['Crunch', 'Gainage', 'Relevés de jambes'] },
  { id: 'fesses', label: 'Fesses', color: '#e11d48', kind: 'strength', groups: ['Hip thrust', 'Fentes', 'Abduction'] },
  { id: 'jambes', label: 'Jambes', color: '#0d9488', kind: 'strength', groups: ['Squat', 'Presse', 'Leg curl', 'Mollets'] },
]

/** Types de séance de départ, dans l'ordre de la liste des sports. */
export function buildTypes(selected: SportId[], gymMode: GymMode): SessionType[] {
  return SPORTS.filter((s) => selected.includes(s.id as SportId)).flatMap((s) =>
    s.id === 'salle' && gymMode === 'muscles' ? MUSCLE_TYPES : [s],
  )
}
