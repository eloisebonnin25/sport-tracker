import type { Entry, SessionType } from '../types'
import type {
  EntryUpsert,
  LinkPlan,
  RemoteEntry,
  RemoteType,
  SyncContext,
  SyncState,
} from './types'

/**
 * Moteur de synchronisation (sans dépendance au navigateur ni à Supabase :
 * testable seul, voir scripts/test-sync.ts).
 *
 * Règles :
 * - Les modifications locales sont envoyées d'abord, puis on récupère les
 *   changements des autres appareils.
 * - Conflit sur un même jour : la modification la plus RÉCENTE gagne (le serveur
 *   ignore les modifications plus anciennes, voir supabase/schema.sql).
 * - Les suppressions sont propagées par des « pierres tombales » (deleted_at).
 */

const CHUNK = 500

const iso = (ms: number) => new Date(ms).toISOString()

/** Plus grande valeur d'une liste de dates ISO de même format. */
const maxIso = (values: string[]): string | undefined =>
  values.reduce<string | undefined>((m, v) => (m === undefined || v > m ? v : m), undefined)

export function entryFromRow(r: RemoteEntry): Entry {
  const e: Entry = { date: r.date, sessions: r.sessions ?? {} }
  if (r.weight !== null && r.weight !== undefined) e.weight = Number(r.weight)
  if (r.note) e.note = r.note
  return e
}

function typeFromRow(r: RemoteType): SessionType {
  const t: SessionType = { id: r.id, label: r.label, color: r.color, kind: r.kind }
  if (r.kind === 'strength' || r.groups.length) t.groups = [...r.groups]
  return t
}

const canon = (t: SessionType) =>
  JSON.stringify([t.id, t.label, t.color, t.kind, t.groups ?? []])

const sameTypes = (a: SessionType[], b: SessionType[]) =>
  a.length === b.length && a.every((t, i) => canon(t) === canon(b[i]))

const activeTypes = (rows: RemoteType[]): SessionType[] =>
  rows
    .filter((r) => !r.deleted_at)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map(typeFromRow)

export const pendingCount = (s: SyncState) =>
  Object.keys(s.pending).length + (s.typesPendingAt !== undefined ? 1 : 0)

/* ---------- Envoi ---------- */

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

/**
 * Le serveur refuserait tout l'envoi si une limite était dépassée (voir supabase/schema.sql).
 * Copie de MAX_LABEL (types.ts) : ce fichier n'importe que des types, pour rester testable avec Node seul.
 */
const MAX_LABEL = 60
const MAX_GROUPS = 100
const clampLabel = (s: string, fallback: string) => s.trim().slice(0, MAX_LABEL) || fallback

async function pushTypes(ctx: SyncContext) {
  const at = ctx.state.get().typesPendingAt
  if (at === undefined) return
  const types = ctx.local.read().types
  const known = ctx.state.get().typeIds ?? []
  const localIds = new Set(types.map((t) => t.id))
  // Supprimés ici depuis la dernière synchro (et non « jamais vus » ici).
  const removed = known.filter((id) => !localIds.has(id))

  await ctx.remote.upsertTypes(
    types.map((t, position) => ({
      id: t.id,
      label: clampLabel(t.label, 'Sans nom'),
      color: t.color,
      kind: t.kind,
      groups: (t.groups ?? []).slice(0, MAX_GROUPS),
      position,
      edited_at: iso(at),
      deleted_at: null,
    })),
  )
  if (removed.length) await ctx.remote.deleteTypes(removed, iso(at))
  ctx.state.update((s) => {
    if (s.typesPendingAt === at) delete s.typesPendingAt
  })
}

/* ---------- Réception ---------- */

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

async function pullTypes(ctx: SyncContext) {
  const active = activeTypes(await ctx.remote.fetchTypes())
  // Modifications locales encore à envoyer : on ne les écrase pas.
  if (ctx.state.get().typesPendingAt !== undefined) return
  const local = ctx.local.read().types
  if (active.length && !sameTypes(local, active)) {
    await ctx.local.apply({ upserts: [], deletes: [], types: active })
  }
  ctx.state.update((s) => {
    s.typeIds = active.map((t) => t.id)
  })
}

/** Une synchronisation complète : envoyer puis recevoir. */
export async function syncOnce(ctx: SyncContext): Promise<void> {
  await pushEntries(ctx)
  await pushTypes(ctx)
  await pullEntries(ctx)
  await pullTypes(ctx)
}

/* ---------- Association d'un appareil à un compte ---------- */

/** Compare les données de l'appareil et celles du compte (rien n'est modifié). */
export async function prepareLink(ctx: SyncContext): Promise<LinkPlan> {
  const [remoteEntries, remoteTypes] = await Promise.all([
    ctx.remote.fetchEntries(undefined),
    ctx.remote.fetchTypes(),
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
    localOnly,
    common,
    remoteOnly,
    localCount: localDates.length,
    remoteCount: remoteActive.size,
    needsConfirm: localDates.length > 0 && remoteActive.size > 0,
  }
}

/**
 * Associe l'appareil au compte :
 * - jours en commun : la version du compte est conservée ;
 * - jours uniquement ici : ils seront envoyés ;
 * - jours uniquement dans le compte : ils sont récupérés ;
 * - types : ceux du compte, plus ceux qui n'existent que sur cet appareil
 *   (sauf appareil neuf, sans aucun jour : il prend simplement ceux du compte).
 */
export async function applyLink(
  ctx: SyncContext,
  plan: LinkPlan,
  userId: string,
): Promise<void> {
  const local = ctx.local.read()
  const remoteIds = new Set(plan.remoteTypes.map((t) => t.id))
  const remoteActive = activeTypes(plan.remoteTypes)
  const localOnlyTypes = local.types.filter((t) => !remoteIds.has(t.id))
  let types = [...remoteActive, ...localOnlyTypes]
  let typesChanged = localOnlyTypes.length > 0 || plan.remoteTypes.length === 0
  if (plan.localCount === 0 && remoteActive.length > 0) {
    // Appareil neuf (aucun jour saisi) : ses types de départ ne sont qu'un modèle,
    // on prend ceux du compte sans les compléter.
    types = remoteActive
    typesChanged = false
  } else if (types.length === 0) {
    types = local.types // le compte n'a plus aucun type : on garde ceux de l'appareil
    typesChanged = true
  }

  await ctx.local.apply({
    upserts: plan.remoteEntries.filter((r) => !r.deleted_at).map(entryFromRow),
    deletes: [],
    types,
  })

  const at = ctx.now()
  ctx.state.update((s) => {
    s.userId = userId
    s.entriesCursor = maxIso(plan.remoteEntries.map((r) => r.updated_at))
    s.pending = Object.fromEntries(plan.localOnly.map((d) => [d, { op: 'put' as const, at }]))
    s.typeIds = remoteActive.map((t) => t.id)
    if (typesChanged) s.typesPendingAt = at
    else delete s.typesPendingAt
  })
}
