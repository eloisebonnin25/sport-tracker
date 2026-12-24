/**
 * Test du moteur de synchronisation avec un faux serveur en mémoire.
 * Le faux serveur reproduit la règle du schéma SQL : une modification plus
 * ancienne que celle déjà enregistrée est ignorée.
 *
 * Lancer : npm test (lancé aussi avant chaque mise en ligne, voir .github/workflows/deploy.yml)
 */
import assert from 'node:assert/strict'
import {
  applyLink,
  entryFromRow,
  pendingCount,
  prepareLink,
  syncOnce,
} from '../src/sync/engine.ts'
import type {
  EntryUpsert,
  RemoteApi,
  RemoteEntry,
  RemoteExercise,
  RemoteType,
  SyncContext,
  SyncState,
  ExerciseUpsert,
  TypeUpsert,
} from '../src/sync/types.ts'
import { DEFAULT_START } from '../src/onboarding.ts'
import type { Entry, Exercise, SessionType } from '../src/types.ts'

const T0 = Date.UTC(2026, 11, 1, 10, 0, 0)
const at = (minutes: number) => T0 + minutes * 60_000

class Server {
  tick = 0
  entries = new Map<string, RemoteEntry>()
  types = new Map<string, RemoteType>()
  exercises = new Map<string, RemoteExercise>()
  stamp() {
    this.tick++
    return new Date(1_800_000_000_000 + this.tick * 1000).toISOString()
  }
  api(): RemoteApi {
    return {
      fetchEntries: async (since) =>
        structuredClone(
          [...this.entries.values()]
            .filter((r) => !since || r.updated_at >= since)
            .sort((a, b) => a.updated_at.localeCompare(b.updated_at) || a.date.localeCompare(b.date)),
        ),
      fetchTypes: async () => structuredClone([...this.types.values()]),
      upsertEntries: async (rows: EntryUpsert[]) => {
        const updated_at = this.stamp() // un lot = une même heure d'arrivée
        for (const r of rows) {
          const old = this.entries.get(r.date)
          if (old && Date.parse(r.edited_at) < Date.parse(old.edited_at)) continue
          this.entries.set(r.date, structuredClone({ ...r, updated_at }))
        }
      },
      upsertTypes: async (rows: TypeUpsert[]) => {
        const updated_at = this.stamp()
        for (const r of rows) {
          const old = this.types.get(r.id)
          if (old && Date.parse(r.edited_at) < Date.parse(old.edited_at)) continue
          this.types.set(r.id, structuredClone({ ...r, updated_at }))
        }
      },
      deleteTypes: async (ids, editedAt) => this.softDelete(this.types, ids, editedAt),
      fetchExercises: async () => structuredClone([...this.exercises.values()]),
      upsertExercises: async (rows: ExerciseUpsert[]) => {
        const updated_at = this.stamp()
        for (const r of rows) {
          const old = this.exercises.get(r.id)
          if (old && Date.parse(r.edited_at) < Date.parse(old.edited_at)) continue
          this.exercises.set(r.id, structuredClone({ ...r, updated_at }))
        }
      },
      deleteExercises: async (ids, editedAt) => this.softDelete(this.exercises, ids, editedAt),
    }
  }
  softDelete<R extends { edited_at: string; deleted_at: string | null; updated_at: string }>(
    map: Map<string, R>,
    ids: string[],
    editedAt: string,
  ) {
    const updated_at = this.stamp()
    for (const id of ids) {
      const old = map.get(id)
      if (!old || Date.parse(editedAt) < Date.parse(old.edited_at)) continue
      map.set(id, { ...old, deleted_at: editedAt, edited_at: editedAt, updated_at })
    }
  }
  activeIds(map: Map<string, { deleted_at: string | null }>) {
    return [...map].filter(([, r]) => !r.deleted_at).map(([id]) => id)
  }
  activeDays() {
    return [...this.entries.values()].filter((r) => !r.deleted_at).map((r) => entryFromRow(r))
  }
}

class Device {
  entries = new Map<string, Entry>()
  types: SessionType[] = structuredClone(DEFAULT_START.types)
  exercises: Exercise[] = structuredClone(DEFAULT_START.exercises)
  state: SyncState = { pending: {} }
  clock = T0
  name: string
  server: Server
  constructor(name: string, server: Server) {
    this.name = name
    this.server = server
  }

  ctx(): SyncContext {
    return {
      remote: this.server.api(),
      now: () => this.clock,
      state: {
        get: () => this.state,
        update: (fn) => fn(this.state),
      },
      local: {
        read: () => ({
          entries: [...this.entries.values()],
          types: this.types,
          exercises: this.exercises,
        }),
        apply: (p) => {
          for (const e of p.upserts) this.entries.set(e.date, structuredClone(e))
          for (const d of p.deletes) this.entries.delete(d)
          if (p.types) this.types = structuredClone(p.types)
          if (p.exercises) this.exercises = structuredClone(p.exercises)
        },
      },
    }
  }

  /** Comme le fait le store à chaque modification locale. */
  edit(date: string, entry: Entry | null, when: number) {
    if (entry) this.entries.set(date, structuredClone(entry))
    else this.entries.delete(date)
    if (this.state.userId) this.state.pending[date] = { op: entry ? 'put' : 'delete', at: when }
  }
  editTypes(types: SessionType[], when: number) {
    this.types = structuredClone(types)
    if (this.state.userId) this.state.typesPendingAt = when
  }
  editExercises(exercises: Exercise[], when: number) {
    this.exercises = structuredClone(exercises)
    if (this.state.userId) this.state.exercisesPendingAt = when
  }
  async link(userId: string, confirm = true) {
    const plan = await prepareLink(this.ctx())
    if (plan.needsConfirm && !confirm) return plan
    await applyLink(this.ctx(), plan, userId)
    await syncOnce(this.ctx())
    return plan
  }
  sync = () => syncOnce(this.ctx())
  day(date: string) {
    return this.entries.get(date)
  }
}

const day = (w: number, extra: Partial<Entry> = {}): Entry => ({
  date: '',
  sessions: { run: { exercises: { 'n-footing': { distanceKm: w } } } },
  weight: w,
  ...extra,
})
const withDate = (date: string, e: Entry): Entry => ({ ...e, date })
const NAGE: SessionType = {
  id: 'nage',
  label: 'Natation',
  color: '#0ea5e9',
  kind: 'exercises',
  exerciseIds: ['n-crawl'],
}

let passed = 0
async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    passed++
    console.log('  ok  ', name)
  } catch (err) {
    console.error('  FAIL', name)
    throw err
  }
}

await test('premier appareil : tout part au compte (compte vide, sans confirmation)', async () => {
  const s = new Server()
  const a = new Device('A', s)
  a.entries.set('2026-11-01', withDate('2026-11-01', day(60)))
  a.entries.set('2026-11-02', withDate('2026-11-02', day(61)))
  a.types = [...a.types, NAGE]
  const plan = await a.link('u1')
  assert.equal(plan.needsConfirm, false)
  assert.equal(s.activeDays().length, 2)
  assert.equal(s.activeIds(s.types).length, a.types.length)
  assert.equal(s.activeIds(s.exercises).length, a.exercises.length)
  assert.equal(pendingCount(a.state), 0)
  assert.equal(a.state.userId, 'u1')
})

await test('second appareil vierge : récupère tout, sans rien envoyer', async () => {
  const s = new Server()
  const a = new Device('A', s)
  a.entries.set('2026-11-01', withDate('2026-11-01', day(60)))
  a.types = [...a.types, NAGE]
  await a.link('u1')

  const b = new Device('B', s)
  const plan = await b.link('u1')
  assert.equal(plan.needsConfirm, false)
  assert.deepEqual(b.day('2026-11-01'), a.day('2026-11-01'))
  assert.deepEqual(
    b.types.map((t) => t.id),
    a.types.map((t) => t.id),
  )
})

await test('appareil neuf avec d’autres types de départ : prend ceux du compte, sans les polluer', async () => {
  const s = new Server()
  const a = new Device('A', s)
  a.entries.set('2026-11-01', withDate('2026-11-01', day(60)))
  await a.link('u1')
  const before = [...s.types.values()].filter((t) => !t.deleted_at).map((t) => t.id).sort()

  const b = new Device('B', s)
  b.types = [
    { id: 'danse', label: 'Danse', color: '#8b5cf6', kind: 'simple' },
    { id: 'natation', label: 'Natation', color: '#0ea5e9', kind: 'exercises', exerciseIds: ['n-crawl'] },
  ]
  await b.link('u1')
  assert.deepEqual(
    b.types.map((t) => t.id),
    a.types.map((t) => t.id),
  )
  assert.deepEqual(
    [...s.types.values()].filter((t) => !t.deleted_at).map((t) => t.id).sort(),
    before,
  )
})

await test('types : un nom vide ou trop long est corrigé avant l’envoi (sinon refus du serveur)', async () => {
  const s = new Server()
  const a = new Device('A', s)
  a.entries.set('2026-11-01', withDate('2026-11-01', day(60)))
  await a.link('u1')
  a.editTypes(
    [
      { id: 'vide', label: '   ', color: '#111111', kind: 'simple' },
      { id: 'long', label: 'x'.repeat(80), color: '#222222', kind: 'simple' },
    ],
    at(5),
  )
  await a.sync()
  assert.equal(s.types.get('vide')?.label, 'Sans nom')
  assert.equal(s.types.get('long')?.label.length, 60)
})

await test('une modification passe d’un appareil à l’autre', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  a.entries.set('2026-11-01', withDate('2026-11-01', day(60)))
  await a.link('u1')
  await b.link('u1')

  b.edit('2026-11-01', withDate('2026-11-01', day(59)), at(5))
  b.edit('2026-11-03', withDate('2026-11-03', day(70)), at(6))
  await b.sync()
  await a.sync()
  assert.equal(a.day('2026-11-01')?.weight, 59)
  assert.equal(a.day('2026-11-03')?.weight, 70)
})

await test('conflit hors ligne : la modification la plus récente gagne (ancienne envoyée tard)', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  a.entries.set('2026-11-02', withDate('2026-11-02', day(61)))
  await a.link('u1')
  await b.link('u1')

  a.edit('2026-11-02', withDate('2026-11-02', day(100)), at(10)) // A hors ligne, 10:10
  b.edit('2026-11-02', withDate('2026-11-02', day(200)), at(20)) // B, 10:20
  await b.sync()
  await a.sync() // A envoie sa modification plus ancienne, qui doit être ignorée
  assert.equal(s.activeDays().find((e) => e.date === '2026-11-02')?.weight, 200)
  assert.equal(a.day('2026-11-02')?.weight, 200, 'A récupère la version de B')
  assert.equal(pendingCount(a.state), 0)
})

await test('conflit hors ligne : si la mienne est la plus récente, elle gagne partout', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  a.entries.set('2026-11-02', withDate('2026-11-02', day(61)))
  await a.link('u1')
  await b.link('u1')

  b.edit('2026-11-02', withDate('2026-11-02', day(200)), at(20))
  a.edit('2026-11-02', withDate('2026-11-02', day(300)), at(30))
  await b.sync()
  await a.sync()
  await b.sync()
  assert.equal(a.day('2026-11-02')?.weight, 300)
  assert.equal(b.day('2026-11-02')?.weight, 300)
})

await test('une suppression est propagée, puis un jour peut être recréé', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  a.entries.set('2026-11-04', withDate('2026-11-04', day(60)))
  await a.link('u1')
  await b.link('u1')
  assert.ok(b.day('2026-11-04'))

  b.edit('2026-11-04', null, at(5))
  await b.sync()
  await a.sync()
  assert.equal(a.day('2026-11-04'), undefined)

  a.edit('2026-11-04', withDate('2026-11-04', day(65)), at(15))
  await a.sync()
  await b.sync()
  assert.equal(b.day('2026-11-04')?.weight, 65)
})

await test('suppression plus ancienne qu’une modification : le jour est conservé', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  a.entries.set('2026-11-05', withDate('2026-11-05', day(60)))
  await a.link('u1')
  await b.link('u1')

  a.edit('2026-11-05', null, at(10)) // A supprime hors ligne
  b.edit('2026-11-05', withDate('2026-11-05', day(62)), at(20)) // B modifie après
  await b.sync()
  await a.sync()
  assert.equal(a.day('2026-11-05')?.weight, 62)
})

await test('association avec données des deux côtés : confirmation, compte prioritaire', async () => {
  const s = new Server()
  const a = new Device('A', s)
  a.entries.set('2026-11-01', withDate('2026-11-01', day(60)))
  a.entries.set('2026-11-02', withDate('2026-11-02', day(61)))
  await a.link('u1')

  const c = new Device('C', s)
  c.entries.set('2026-11-01', withDate('2026-11-01', day(99))) // en commun
  c.entries.set('2026-11-09', withDate('2026-11-09', day(80))) // seulement ici
  const plan = await c.link('u1', false)
  assert.equal(plan.needsConfirm, true)
  assert.deepEqual(plan.common, ['2026-11-01'])
  assert.deepEqual(plan.localOnly, ['2026-11-09'])
  assert.deepEqual(plan.remoteOnly, ['2026-11-02'])
  assert.equal(c.state.userId, undefined, 'rien n’est modifié avant confirmation')
  assert.equal(c.day('2026-11-01')?.weight, 99)

  await c.link('u1', true)
  assert.equal(c.day('2026-11-01')?.weight, 60, 'version du compte conservée')
  assert.equal(c.day('2026-11-02')?.weight, 61)
  assert.equal(c.day('2026-11-09')?.weight, 80)
  assert.equal(s.activeDays().find((e) => e.date === '2026-11-09')?.weight, 80)
})

await test('types : ajout, renommage et suppression circulent entre appareils', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  await a.link('u1')
  await b.link('u1')

  a.editTypes(
    [
      ...a.types.filter((t) => t.id !== 'yoga'),
      NAGE,
    ].map((t) => (t.id === 'dos' ? { ...t, label: 'Salle - Dos' } : t)),
    at(5),
  )
  await a.sync()
  await b.sync()
  assert.ok(b.types.some((t) => t.id === 'nage'))
  assert.ok(!b.types.some((t) => t.id === 'yoga'))
  assert.equal(b.types.find((t) => t.id === 'dos')?.label, 'Salle - Dos')
  assert.deepEqual(
    b.types.map((t) => t.id),
    a.types.map((t) => t.id),
  )
})

await test('types : un type ajouté ailleurs n’est pas supprimé par un appareil qui ne l’a jamais vu', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  await a.link('u1')
  await b.link('u1')

  b.editTypes([...b.types, NAGE], at(5))
  await b.sync()
  // A modifie un autre type sans avoir encore reçu « nage »
  a.editTypes(a.types.map((t) => (t.id === 'yoga' ? { ...t, label: 'Yoga doux' } : t)), at(10))
  await a.sync()
  await b.sync()
  for (const d of [a, b]) {
    assert.ok(d.types.some((t) => t.id === 'nage'), `${d.name} garde « nage »`)
    assert.equal(d.types.find((t) => t.id === 'yoga')?.label, 'Yoga doux')
  }
})

await test('séance avec métriques : type et mesures circulent entre appareils', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  await a.link('u1')
  await b.link('u1')
  const rando: SessionType = {
    id: 'rando',
    label: 'Rando',
    color: '#f59e0b',
    kind: 'metrics',
    metrics: ['distance', 'elevation'],
  }
  a.editTypes([...a.types, rando], at(5))
  a.edit(
    '2026-11-08',
    { date: '2026-11-08', sessions: { rando: { metrics: { distanceKm: 12, elevationM: 650 } } } },
    at(6),
  )
  await a.sync()
  await b.sync()
  assert.deepEqual(b.types.find((t) => t.id === 'rando'), rando)
  assert.deepEqual(b.day('2026-11-08')?.sessions.rando, { metrics: { distanceKm: 12, elevationM: 650 } })
})

await test('exercices : ajout, renommage et suppression circulent entre appareils', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  await a.link('u1')
  await b.link('u1')

  a.editExercises(
    [
      ...a.exercises.filter((x) => x.id !== 'n-dips'),
      { id: 'x-gainage', name: 'Gainage', kind: 'endurance' },
    ].map((x) => (x.id === 'n-squat' ? { ...x, name: 'Squat barre' } : x)),
    at(5),
  )
  await a.sync()
  await b.sync()
  assert.deepEqual(b.exercises, a.exercises)
  assert.ok(!s.activeIds(s.exercises).includes('n-dips'))
  assert.equal(s.exercises.get('x-gainage')?.kind, 'endurance')
})

await test('exercices : un exercice créé ailleurs n’est pas supprimé par un appareil qui ne l’a jamais vu', async () => {
  const s = new Server()
  const a = new Device('A', s)
  const b = new Device('B', s)
  await a.link('u1')
  await b.link('u1')

  b.editExercises([...b.exercises, { id: 'x-burpees', name: 'Burpees', kind: 'strength' }], at(5))
  await b.sync()
  a.editExercises(a.exercises.map((x) => (x.id === 'n-crunch' ? { ...x, name: 'Crunchs' } : x)), at(10))
  await a.sync()
  await b.sync()
  for (const d of [a, b]) {
    assert.ok(d.exercises.some((x) => x.id === 'x-burpees'), `${d.name} garde « Burpees »`)
    assert.equal(d.exercises.find((x) => x.id === 'n-crunch')?.name, 'Crunchs')
  }
})

await test('ancien format reçu du compte (appareil pas encore à jour) : converti à la lecture', async () => {
  const s = new Server()
  const a = new Device('A', s)
  await a.link('u1')
  s.types.set('run', { ...s.types.get('run')!, kind: 'endurance', exercise_ids: null })
  s.entries.set('2026-11-07', {
    date: '2026-11-07',
    sessions: { run: { distanceKm: 10, durationMin: 50 } },
    weight: null,
    note: null,
    updated_at: s.stamp(),
    edited_at: new Date(at(1)).toISOString(),
    deleted_at: null,
  })
  await a.sync()
  assert.deepEqual(a.types.find((t) => t.id === 'run')?.exerciseIds, ['t-run'])
  assert.deepEqual(a.day('2026-11-07')?.sessions.run, {
    exercises: { 't-run': { distanceKm: 10, durationMin: 50 } },
  })
})

await test('modification pendant que le réseau coupe : rien n’est perdu, repris ensuite', async () => {
  const s = new Server()
  const a = new Device('A', s)
  await a.link('u1')
  a.edit('2026-11-06', withDate('2026-11-06', day(60)), at(5))
  const real = a.server.api()
  const broken: SyncContext = {
    ...a.ctx(),
    remote: { ...real, upsertEntries: async () => { throw new Error('hors ligne') } },
  }
  await assert.rejects(() => syncOnce(broken), /hors ligne/)
  assert.equal(pendingCount(a.state), 1)
  await a.sync()
  assert.equal(pendingCount(a.state), 0)
  assert.equal(s.activeDays().length, 1)
})

await test('énorme historique : envoi par lots', async () => {
  const s = new Server()
  const a = new Device('A', s)
  for (let i = 0; i < 1300; i++) {
    const date = new Date(Date.UTC(2023, 0, 1 + i)).toISOString().slice(0, 10)
    a.entries.set(date, withDate(date, day(50 + (i % 10))))
  }
  await a.link('u1')
  assert.equal(s.activeDays().length, 1300)
  const b = new Device('B', s)
  await b.link('u1')
  assert.equal(b.entries.size, 1300)
})

console.log(`\n${passed} tests réussis`)
