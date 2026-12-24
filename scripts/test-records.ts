/**
 * Tests des records par exercice (src/records.ts).
 * Lancer : npm test
 */
import assert from 'node:assert/strict'
import {
  beaten,
  beats,
  formatLine,
  isScored,
  perfOf,
  recordDays,
  recordsByExercise,
} from '../src/records.ts'
import type { Entry, ExerciseData } from '../src/types.ts'

/** Un jour avec une séance et ses exercices. */
const day = (date: string, typeId: string, exercises: Record<string, ExerciseData>): Entry => ({
  date,
  sessions: { [typeId]: { exercises } },
})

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

test('une ligne compte seulement avec une charge ou des reps', () => {
  assert.equal(isScored({ kg: 40 }), true)
  assert.equal(isScored({ reps: 8 }), true)
  assert.equal(isScored({ count: 3 }), false)
})

test('meilleure ligne : la plus lourde, puis le plus de reps', () => {
  assert.equal(beats({ kg: 42, reps: 3 }, { kg: 40, reps: 10 }), true)
  assert.equal(beats({ kg: 40, reps: 10 }, { kg: 40, reps: 8 }), true)
  assert.equal(beats({ kg: 40, reps: 8 }, { kg: 40, reps: 8 }), false)
  assert.equal(beats({ reps: 12 }, { reps: 10 }), true)
})

test('perf d’un exercice : meilleure ligne en charge et en reps, vitesse calculée', () => {
  const p = perfOf({
    sets: [
      { count: 2, reps: 10, kg: 40 },
      { count: 1, reps: 6, kg: 45 },
      { count: 3 },
    ],
  })
  assert.deepEqual(p.load, { count: 1, reps: 6, kg: 45 })
  assert.deepEqual(p.reps, { count: 2, reps: 10, kg: 40 })
  assert.deepEqual(perfOf({ distanceKm: 10, durationMin: 50 }), {
    distance: 10,
    duration: 50,
    speed: 12,
  })
  assert.deepEqual(perfOf({}), {})
})

const history = [
  day('2026-12-01', 'jambes', {
    'n-squat': { sets: [{ count: 3, reps: 8, kg: 40 }] },
    'n-tractions': { sets: [{ reps: 5 }] },
  }),
  day('2026-12-05', 'jambes', { 'n-squat': { sets: [{ count: 3, reps: 8, kg: 40 }] } }), // égalité
  day('2026-12-10', 'dos', {
    'n-squat': { sets: [{ count: 3, reps: 6, kg: 45 }] },
    'n-tractions': { sets: [{ reps: 7 }] },
  }),
  day('2026-12-12', 'bras', { 'n-curl': { sets: [{ kg: 8 }] } }), // premier essai
  day('2026-12-01', 'run', { 'n-footing': { distanceKm: 8, durationMin: 48 } }),
  day('2026-12-08', 'run', { 'n-footing': { distanceKm: 6, durationMin: 30 } }), // plus rapide
]

test('records de chaque exercice (égalité : le premier jour garde le record)', () => {
  const recs = recordsByExercise(history)
  assert.deepEqual(recs.get('n-squat')?.load, { value: { count: 3, reps: 6, kg: 45 }, date: '2026-12-10' })
  assert.deepEqual(recs.get('n-squat')?.reps, { value: { count: 3, reps: 8, kg: 40 }, date: '2026-12-01' })
  assert.equal(recs.get('n-tractions')?.load?.value.reps, 7)
  const run = recs.get('n-footing')!
  assert.deepEqual(run.distance, { value: 8, date: '2026-12-01' })
  assert.deepEqual(run.duration, { value: 48, date: '2026-12-01' })
  assert.deepEqual(run.speed, { value: 12, date: '2026-12-08' })
  const before10 = recordsByExercise(history, '2026-12-10')
  assert.equal(before10.get('n-squat')?.load?.date, '2026-12-01')
})

test('records battus : seulement face à un record existant', () => {
  const rec = recordsByExercise(history).get('n-squat')
  assert.deepEqual(beaten(rec, perfOf({ sets: [{ reps: 1, kg: 50 }] })), ['load'])
  assert.deepEqual(beaten(rec, perfOf({ sets: [{ reps: 6, kg: 45 }] })), [])
  assert.deepEqual(beaten(undefined, perfOf({ sets: [{ kg: 50 }] })), [])
})

test('jours de record battu (séances concernées) : ni égalité, ni premier essai', () => {
  assert.deepEqual(
    [...recordDays(history)].map(([date, types]) => [date, [...types]]),
    [
      ['2026-12-08', ['run']],
      ['2026-12-10', ['dos']],
    ],
  )
})

test('un même exercice dans deux séances : un seul record', () => {
  const recs = recordsByExercise([
    day('2026-12-01', 'dos', { 'n-tractions': { sets: [{ reps: 8 }] } }),
    day('2026-12-02', 'bras', { 'n-tractions': { sets: [{ reps: 9 }] } }),
  ])
  assert.equal(recs.size, 1)
  assert.equal(recs.get('n-tractions')?.load?.value.reps, 9)
})

test('affichage d’une ligne', () => {
  assert.equal(formatLine({ count: 3, reps: 8, kg: 42.5 }), '3 × 8 · 42,5 kg')
  assert.equal(formatLine({ reps: 12 }), '12 reps')
  assert.equal(formatLine({ kg: 8 }), '8 kg')
})

console.log(`\n${passed} tests réussis`)
