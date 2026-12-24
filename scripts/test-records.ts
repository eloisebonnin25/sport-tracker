/**
 * Tests des records de musculation (src/records.ts).
 * Lancer : npm test
 */
import assert from 'node:assert/strict'
import { beats, bestByExercise, exerciseKey, formatLog, isScored, recordDays } from '../src/records.ts'
import type { Entry, ExerciseLog } from '../src/types.ts'

const day = (date: string, ...exercises: ExerciseLog[]): Entry => ({
  date,
  sessions: { salle: { groups: ['Jambes'], exercises } },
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

test('un exercice est reconnu malgré majuscules, accents et espaces', () => {
  assert.equal(exerciseKey('  Développé   Couché '), exerciseKey('developpe couche'))
})

test('une perf compte seulement avec un nom et une charge ou des reps', () => {
  assert.equal(isScored({ name: 'Squat', kg: 40 }), true)
  assert.equal(isScored({ name: 'Tractions', reps: 8 }), true)
  assert.equal(isScored({ name: 'Squat', sets: 3 }), false)
  assert.equal(isScored({ name: '  ', kg: 40 }), false)
})

test('meilleure perf : la plus lourde, puis le plus de reps', () => {
  assert.equal(beats({ name: 'a', kg: 42, reps: 3 }, { name: 'a', kg: 40, reps: 10 }), true)
  assert.equal(beats({ name: 'a', kg: 40, reps: 10 }, { name: 'a', kg: 40, reps: 8 }), true)
  assert.equal(beats({ name: 'a', kg: 40, reps: 8 }, { name: 'a', kg: 40, reps: 8 }), false)
  assert.equal(beats({ name: 'a', reps: 12 }, { name: 'a', reps: 10 }), true)
})

const history = [
  day('2026-12-01', { name: 'Squat', sets: 3, reps: 8, kg: 40 }, { name: 'Tractions', reps: 5 }),
  day('2026-12-05', { name: 'squat', sets: 3, reps: 8, kg: 40 }), // égalité : pas de record
  day('2026-12-10', { name: 'Squat', sets: 3, reps: 6, kg: 45 }, { name: 'Tractions', reps: 7 }),
  day('2026-12-12', { name: 'Curl biceps', kg: 8 }), // premier essai : pas un « record battu »
]

test('record de chaque exercice (égalité : le premier jour garde le record)', () => {
  const best = bestByExercise(history)
  assert.deepEqual(best.get(exerciseKey('Squat')), {
    date: '2026-12-10',
    log: { name: 'Squat', sets: 3, reps: 6, kg: 45 },
  })
  assert.equal(best.get(exerciseKey('Tractions'))?.log.reps, 7)
  const before10 = bestByExercise(history, '2026-12-10')
  assert.equal(before10.get(exerciseKey('Squat'))?.date, '2026-12-01')
})

test('jours de record battu : ni égalité, ni premier essai', () => {
  assert.deepEqual(
    [...recordDays(history)].map(([date, types]) => [date, [...types]]),
    [['2026-12-10', ['salle']]],
  )
})

test('affichage d’une perf', () => {
  assert.equal(formatLog({ name: 'Squat', sets: 3, reps: 8, kg: 42.5 }), '3 × 8 · 42,5 kg')
  assert.equal(formatLog({ name: 'Tractions', reps: 12 }), '12 reps')
  assert.equal(formatLog({ name: 'Curl', kg: 8 }), '8 kg')
})

console.log(`\n${passed} tests réussis`)
