/**
 * Tests du passage au modèle Séance > Exercices (src/model.ts) et des séances de départ.
 * Lancer : npm test
 */
import assert from 'node:assert/strict'
import { exerciseKey, migrateV2, nameId, normalizeEntry, normalizeType } from '../src/model.ts'
import { buildStart } from '../src/onboarding.ts'
import type { RawEntry, RawType } from '../src/types.ts'

let passed = 0
function test(name: string, fn: () => void) {
  try {
    fn()
    passed++
    console.log('  ok  ', name)
  } catch (err) {
    console.error('  FAIL', name)
    throw err
  }
}

test('un exercice est reconnu malgré majuscules, accents et espaces', () => {
  assert.equal(exerciseKey('  Développé   Couché '), exerciseKey('developpe couche'))
  assert.equal(nameId('Développé couché'), 'n-developpe-couche')
  assert.equal(nameId('développé  COUCHÉ'), 'n-developpe-couche')
  assert.match(nameId('瑜伽'), /^n-[a-z0-9]+$/)
})

test('séances : ancien modèle → simple ou avec exercices', () => {
  assert.deepEqual(normalizeType({ id: 'yoga', label: 'Yoga', color: '#84cc16', kind: 'simple' }), {
    id: 'yoga',
    label: 'Yoga',
    color: '#84cc16',
    kind: 'simple',
  })
  assert.equal(normalizeType({ id: 'x', label: 'X', color: '#000000', kind: 'duration' }).kind, 'simple')
  assert.deepEqual(
    normalizeType({ id: 'run', label: 'Running', color: '#06b6d4', kind: 'endurance' }).exerciseIds,
    ['t-run'],
  )
  assert.deepEqual(
    normalizeType({
      id: 'salle',
      label: 'Salle',
      color: '#3b82f6',
      kind: 'strength',
      groups: ['Dos', 'Bras', 'dos'],
    }),
    { id: 'salle', label: 'Salle', color: '#3b82f6', kind: 'exercises', exerciseIds: ['n-dos', 'n-bras'] },
  )
})

test('séance avec métriques : mesures valides, toutes proposées par défaut', () => {
  const t = (metrics?: string[]) =>
    normalizeType({ id: 'rando', label: 'Rando', color: '#f59e0b', kind: 'metrics', metrics })
  assert.deepEqual(t(['elevation', 'distance', 'vitesse']).metrics, ['distance', 'elevation'])
  assert.deepEqual(t().metrics, ['distance', 'duration', 'elevation'])
  const e: RawEntry = {
    date: '2026-12-03',
    sessions: { rando: { metrics: { distanceKm: 12, durationMin: 190, elevationM: 650 } } },
  }
  assert.deepEqual(normalizeEntry(e), e)
})

test('une séance repassée en simple garde ses exercices pour un retour', () => {
  const t = normalizeType({ id: 'a', label: 'A', color: '#000000', kind: 'simple', exerciseIds: ['n-x'] })
  assert.equal(t.kind, 'simple')
  assert.deepEqual(t.exerciseIds, ['n-x'])
})

test('jours : anciennes perfs → exercices de la séance', () => {
  const e = normalizeEntry({
    date: '2026-12-01',
    weight: 60,
    sessions: {
      salle: {
        groups: ['Jambes'],
        exercises: [
          { name: 'Squat', sets: 3, reps: 8, kg: 40 },
          { name: 'squat ', sets: 1, reps: 5, kg: 50 },
          { name: '  ' },
        ],
      },
      run: { distanceKm: 10, durationMin: 55, note: 'pluie' },
      yoga: {},
    },
  })
  assert.deepEqual(e, {
    date: '2026-12-01',
    weight: 60,
    sessions: {
      salle: {
        exercises: {
          'n-jambes': {},
          'n-squat': {
            sets: [
              { count: 3, reps: 8, kg: 40 },
              { count: 1, reps: 5, kg: 50 },
            ],
          },
        },
      },
      run: { exercises: { 't-run': { distanceKm: 10, durationMin: 55 } }, note: 'pluie' },
      yoga: {},
    },
  })
})

test('jour déjà au nouveau format : inchangé', () => {
  const raw: RawEntry = {
    date: '2026-12-02',
    sessions: { dos: { exercises: { 'n-tractions': { sets: [{ reps: 10 }] } } } },
  }
  assert.deepEqual(normalizeEntry(raw), raw)
})

test('migration complète : bibliothèque d’exercices tirée des anciennes données', () => {
  const types: RawType[] = [
    { id: 'salle', label: 'Salle', color: '#3b82f6', kind: 'strength', groups: ['Dos'] },
    { id: 'run', label: 'Running', color: '#06b6d4', kind: 'endurance' },
  ]
  const entries: RawEntry[] = [
    { date: '2026-11-01', sessions: { salle: { groups: ['Dos'], exercises: [{ name: 'Tractions', reps: 8 }] } } },
    { date: '2026-11-02', sessions: { velo: { distanceKm: 30 } } }, // séance supprimée depuis
  ]
  const m = migrateV2(types, entries)
  assert.deepEqual(m.exercises, [
    { id: 'n-dos', name: 'Dos', kind: 'strength' },
    { id: 't-run', name: 'Running', kind: 'endurance' },
    { id: 'n-tractions', name: 'Tractions', kind: 'strength' },
    { id: 't-velo', name: 'Endurance', kind: 'endurance' },
  ])
  assert.deepEqual(m.entries[0].sessions.salle, {
    exercises: { 'n-dos': {}, 'n-tractions': { sets: [{ reps: 8 }] } },
  })
  // Deux appareils qui migrent les mêmes données obtiennent les mêmes identifiants.
  assert.deepEqual(migrateV2(types, entries), m)
})

test('séances de départ : un exercice partagé n’est créé qu’une fois', () => {
  const { types, exercises } = buildStart(['salle', 'run', 'yoga'])
  assert.deepEqual(
    types.map((t) => t.id),
    ['dos', 'pecs', 'epaules', 'bras', 'abdos', 'fesses', 'jambes', 'run', 'yoga'],
  )
  assert.equal(types.find((t) => t.id === 'yoga')?.kind, 'simple')
  assert.equal(new Set(exercises.map((x) => x.id)).size, exercises.length)
  const ids = new Set(exercises.map((x) => x.id))
  for (const t of types) for (const id of t.exerciseIds ?? []) assert.ok(ids.has(id), id)
  assert.equal(exercises.find((x) => x.id === 'n-footing')?.kind, 'endurance')
})

console.log(`\n${passed} tests réussis`)
