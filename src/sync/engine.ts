import { normalizeEntry, normalizeType } from '../model'
import type { Entry, Exercise, SessionType } from '../types'
import type {
  EntryUpsert,
  LinkPlan,
  LocalData,
  RemoteApi,
  RemoteEntry,
  RemoteExercise,
  RemotePatch,
  RemoteType,
  SyncContext,
  SyncState,
} from './types'

/**
 * Moteur de synchronisation (sans dépendance au navigateur ni à Supabase :
 * testable seul, voir scripts/test-sync.ts).
 *
 * Règles :
 * - Les jours sont envoyés puis reçus en premier : une erreur sur les séances ou
 *   les exercices (serveur pas encore mis à jour…) ne les bloque pas.
 * - Conflit sur un même jour : la modification la plus RÉCENTE gagne (le serveur
 *   ignore les modifications plus anciennes, voir supabase/schema.sql).
 * - Les suppressions sont propagées par des « pierres tombales » (deleted_at).
 * - Séances et exercices : listes envoyées en entier quand elles changent ici.
 */

const CHUNK = 500

const iso = (ms: number) => new Date(ms).toISOString()

/** Plus grande valeur d'une liste de dates ISO de même format. */
const maxIso = (values: string[]): string | undefined =>
  values.reduce<string | undefined>((m, v) => (m === undefined || v > m ? v : m), undefined)

export function entryFromRow(r: RemoteEntry): Entry {
  const e = normalizeEntry({ date: r.date, sessions: r.sessions ?? {} })
  if (r.weight !== null && r.weight !== undefined) e.weight = Number(r.weight)
  if (r.note) e.note = r.note
  return e
}

/**
 * Le serveur refuserait tout l'envoi si une limite était dépassée (voir supabase/schema.sql).
 * Copie de MAX_LABEL (types.ts) : ce fichier n'importe que des types et model.ts.
 */
const MAX_LABEL = 60
const MAX_IDS = 200
const clampLabel = (s: string, fallback: string) => s.trim().slice(0, MAX_LABEL) || fallback

/* ---------- Listes (séances, exercices) ---------- */

interface Row {
  id: string
  position: number
  deleted_at: string | null
}

/** Ce qui distingue la synchro des séances de celle des exercices. */
interface ListSpec<T extends { id: string }, R extends Row> {
  pendingKey: 'typesPendingAt' | 'exercisesPendingAt'
  knownKey: 'typeIds' | 'exerciseIds'
  local: (d: LocalData) => T[]
  fetch: (api: RemoteApi) => Promise<R[]>
  upsert: (api: RemoteApi, list: T[], editedAt: string) => Promise<void>
  remove: (api: RemoteApi, ids: string[], editedAt: string) => Promise<void>
  fromRow: (r: R) => T
  canon: (t: T) => string
  patch: (list: T[]) => Pick<RemotePatch, 'types' | 'exercises'>
}

const TYPES: ListSpec<SessionType, RemoteType> = {
  pendingKey: 'typesPendingAt',
  knownKey: 'typeIds',
  local: (d) => d.types,
  fetch: (api) => api.fetchTypes(),
  upsert: (api, list, editedAt) =>
    api.upsertTypes(
      list.map((t, position) => ({
        id: t.id,
        label: clampLabel(t.label, 'Sans nom'),
        color: t.color,
        kind: t.kind,
        groups: [],
        exercise_ids: (t.exerciseIds ?? []).slice(0, MAX_IDS),
        metrics: t.metrics ?? [],
        position,
        edited_at: editedAt,
        deleted_at: null,
      })),
    ),
  remove: (api, ids, editedAt) => api.deleteTypes(ids, editedAt),
  fromRow: (r) =>
    normalizeType({
      id: r.id,
      label: r.label,
      color: r.color,
      kind: r.kind,
      groups: r.groups ?? [],
      exerciseIds: r.exercise_ids ?? [],
      metrics: r.metrics ?? [],
    }),
  canon: (t) => JSON.stringify([t.id, t.label, t.color, t.kind, t.exerciseIds ?? [], t.metrics ?? []]),
  patch: (types) => ({ types }),
}

const EXERCISES: ListSpec<Exercise, RemoteExercise> = {
  pendingKey: 'exercisesPendingAt',
  knownKey: 'exerciseIds',
  local: (d) => d.exercises,
  fetch: (api) => api.fetchExercises(),
  upsert: (api, list, editedAt) =>
    api.upsertExercises(
      list.map((x, position) => ({
        id: x.id,
        name: clampLabel(x.name, 'Sans nom'),
        kind: x.kind,
        position,
        edited_at: editedAt,
        deleted_at: null,
      })),
    ),
  remove: (api, ids, editedAt) => api.deleteExercises(ids, editedAt),
  fromRow: (r) => ({ id: r.id, name: r.name, kind: r.kind === 'endurance' ? 'endurance' : 'strength' }),
  canon: (x) => JSON.stringify([x.id, x.name, x.kind]),
  patch: (exercises) => ({ exercises }),
}

function activeOf<T extends { id: string }, R extends Row>(spec: ListSpec<T, R>, rows: R[]): T[] {
  return rows
    .filter((r) => !r.deleted_at)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map(spec.fromRow)
}

function sameList<T extends { id: string }, R extends Row>(spec: ListSpec<T, R>, a: T[], b: T[]) {
  return a.length === b.length && a.every((t, i) => spec.canon(t) === spec.canon(b[i]))
}

async function pushList<T extends { id: string }, R extends Row>(ctx: SyncContext, spec: ListSpec<T, R>) {
  const at = ctx.state.get()[spec.pendingKey]
  if (at === undefined) return
  const list = spec.local(ctx.local.read())
  const known = ctx.state.get()[spec.knownKey] ?? []
  const localIds = new Set(list.map((t) => t.id))
  // Supprimés ici depuis la dernière synchro (et non « jamais vus » ici).
  const removed = known.filter((id) => !localIds.has(id))

  await spec.upsert(ctx.remote, list, iso(at))
  if (removed.length) await spec.remove(ctx.remote, removed, iso(at))
  ctx.state.update((s) => {
    if (s[spec.pendingKey] === at) delete s[spec.pendingKey]
  })
}

async function pullList<T extends { id: string }, R extends Row>(ctx: SyncContext, spec: ListSpec<T, R>) {
  const active = activeOf(spec, await spec.fetch(ctx.remote))
  // Modifications locales encore à envoyer : on ne les écrase pas.
  if (ctx.state.get()[spec.pendingKey] !== undefined) return
  const local = spec.local(ctx.local.read())
  if (active.length && !sameList(spec, local, active)) {
    await ctx.local.apply({ upserts: [], deletes: [], ...spec.patch(active) })
  }
  ctx.state.update((s) => {
    s[spec.knownKey] = active.map((t) => t.id)
  })
}

export const pendingCount = (s: SyncState) =>
  Object.keys(s.pending).length +
  (s.typesPendingAt !== undefined ? 1 : 0) +
  (s.exercisesPendingAt !== undefined ? 1 : 0)

/* ---------- Jours ---------- */

async function pushEntries(ctx: SyncContext) {
  const snapshot = { ...ctx.state.get().pending }
  const dates = Object.keys(snapshot).sort()
  if (!dates.length) return
  const byDate = new Map(ctx.local.read().entries.map((e) => [e.date, e]))

  for (let i = 0; i < dates.length; i += CHUNK) {
    const part = dates.slice(i, i + CHUNK)
    const rows: EntryUpsert[] = part.map((date) => {
      const p = snapshot[date]
      const entry = byDate.get(date)
      if (p.op === 'put' && entry) {
        return {
          date,
          sessions: entry.sessions,
          weight: entry.weight ?? null,
          note: entry.note ?? null,
          edited_at: iso(p.at),
          deleted_at: null,
        }
      }
      return {
        date,
        sessions: {},
        weight: null,
        note: null,
        edited_at: iso(p.at),
        deleted_at: iso(p.at),
      }
    })
    await ctx.remote.upsertEntries(rows)
    // On ne retire que ce qui n'a pas été re-modifié pendant l'envoi.
    ctx.state.update((s) => {
      for (const d of part) {
        const cur = s.pending[d]
        if (cur && cur.at === snapshot[d].at && cur.op === snapshot[d].op) delete s.pending[d]
      }
    })
  }
}

async function pullEntries(ctx: SyncContext) {
  const rows = await ctx.remote.fetchEntries(ctx.state.get().entriesCursor)
  if (!rows.length) return

  // État relu APRÈS l'attente réseau : il peut avoir changé entre-temps.
  const { pending } = ctx.state.get()
  const upserts: Entry[] = []
  const deletes: string[] = []
  const dropPending: string[] = []
  let held = false

  for (const r of rows) {
    const p = pending[r.date]
    if (p) {
      if (Date.parse(r.edited_at) > p.at) dropPending.push(r.date) // le serveur est plus récent
      else {
        held = true // ma modification est plus récente : elle sera envoyée
        continue
      }
    }
    if (r.deleted_at) deletes.push(r.date)
    else upserts.push(entryFromRow(r))
  }

  if (dropPending.length) {
    ctx.state.update((s) => {
      for (const d of dropPending) delete s.pending[d]
    })
  }
  if (upserts.length || deletes.length) await ctx.local.apply({ upserts, deletes })
  // Si on a laissé de côté une ligne, on ne fait pas avancer le curseur : on la reverra.
  if (!held) {
    const cursor = maxIso(rows.map((r) => r.updated_at))
    ctx.state.update((s) => {
      s.entriesCursor = cursor
    })
  }
}

/** Une synchronisation complète : envoyer puis recevoir. */
export async function syncOnce(ctx: SyncContext): Promise<void> {
  await pushEntries(ctx)
  await pullEntries(ctx)
  await pushList(ctx, TYPES)
  await pullList(ctx, TYPES)
  await pushList(ctx, EXERCISES)
  await pullList(ctx, EXERCISES)
}

/* ---------- Association d'un appareil à un compte ---------- */

/** Compare les données de l'appareil et celles du compte (rien n'est modifié). */
export async function prepareLink(ctx: SyncContext): Promise<LinkPlan> {
  const [remoteEntries, remoteTypes, remoteExercises] = await Promise.all([
    ctx.remote.fetchEntries(undefined),
    ctx.remote.fetchTypes(),
    ctx.remote.fetchExercises(),
  ])
  const localDates = ctx.local.read().entries.map((e) => e.date)
  const remoteActive = new Set(remoteEntries.filter((r) => !r.deleted_at).map((r) => r.date))
  const localSet = new Set(localDates)
  const common = localDates.filter((d) => remoteActive.has(d))
  const localOnly = localDates.filter((d) => !remoteActive.has(d))
  const remoteOnly = [...remoteActive].filter((d) => !localSet.has(d))
  return {
    remoteEntries,
    remoteTypes,
    remoteExercises,
    localOnly,
    common,
    remoteOnly,
    localCount: localDates.length,
    remoteCount: remoteActive.size,
    needsConfirm: localDates.length > 0 && remoteActive.size > 0,
  }
}

/**
 * Liste après association : celle du compte, plus ce qui n'existe que sur cet
 * appareil (sauf appareil neuf, sans aucun jour : il prend simplement celle du compte).
 */
function mergeList<T extends { id: string }, R extends Row>(
  spec: ListSpec<T, R>,
  local: T[],
  rows: R[],
  deviceIsNew: boolean,
): { list: T[]; changed: boolean } {
  const remoteIds = new Set(rows.map((r) => r.id))
  const remoteActive = activeOf(spec, rows)
  const localOnly = local.filter((t) => !remoteIds.has(t.id))
  if (deviceIsNew && remoteActive.length > 0) return { list: remoteActive, changed: false }
  const list = [...remoteActive, ...localOnly]
  // Le compte n'a plus rien : on garde la liste de l'appareil.
  if (!list.length) return { list: local, changed: local.length > 0 }
  return { list, changed: localOnly.length > 0 || rows.length === 0 }
}

/**
 * Associe l'appareil au compte :
 * - jours en commun : la version du compte est conservée ;
 * - jours uniquement ici : ils seront envoyés ;
 * - jours uniquement dans le compte : ils sont récupérés ;
 * - séances et exercices : voir mergeList.
 */
export async function applyLink(
  ctx: SyncContext,
  plan: LinkPlan,
  userId: string,
): Promise<void> {
  const local = ctx.local.read()
  const deviceIsNew = plan.localCount === 0
  const types = mergeList(TYPES, local.types, plan.remoteTypes, deviceIsNew)
  const exercises = mergeList(EXERCISES, local.exercises, plan.remoteExercises, deviceIsNew)

  await ctx.local.apply({
    upserts: plan.remoteEntries.filter((r) => !r.deleted_at).map(entryFromRow),
    deletes: [],
    types: types.list,
    exercises: exercises.list,
  })

  const at = ctx.now()
  ctx.state.update((s) => {
    s.userId = userId
    s.entriesCursor = maxIso(plan.remoteEntries.map((r) => r.updated_at))
    s.pending = Object.fromEntries(plan.localOnly.map((d) => [d, { op: 'put' as const, at }]))
    s.typeIds = activeOf(TYPES, plan.remoteTypes).map((t) => t.id)
    s.exerciseIds = activeOf(EXERCISES, plan.remoteExercises).map((t) => t.id)
    if (types.changed) s.typesPendingAt = at
    else delete s.typesPendingAt
    if (exercises.changed) s.exercisesPendingAt = at
    else delete s.exercisesPendingAt
  })
}
