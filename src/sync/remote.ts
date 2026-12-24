import type { SupabaseClient } from '@supabase/supabase-js'
import type { RemoteApi, RemoteEntry, RemoteExercise, RemoteType } from './types'

/** Lecture par pages (le serveur limite le nombre de lignes par requête). */
const PAGE = 500

function fail(error: { message: string; code?: string }): never {
  throw Object.assign(new Error(error.message), { code: error.code })
}

/** Accès aux tables Supabase pour le compte `userId`. */
export function createRemote(client: SupabaseClient, userId: string): RemoteApi {
  async function upsert(table: string, rows: object[], onConflict: string) {
    if (!rows.length) return
    const { error } = await client
      .from(table)
      .upsert(
        rows.map((r) => ({ ...r, user_id: userId })),
        { onConflict },
      )
    if (error) fail(error)
  }

  async function softDelete(table: string, ids: string[], editedAt: string) {
    if (!ids.length) return
    const { error } = await client
      .from(table)
      .update({ deleted_at: editedAt, edited_at: editedAt })
      .eq('user_id', userId)
      .in('id', ids)
    if (error) fail(error)
  }

  return {
    async fetchEntries(since) {
      const out: RemoteEntry[] = []
      for (let from = 0; ; from += PAGE) {
        let q = client
          .from('entries')
          .select('date,sessions,weight,note,updated_at,edited_at,deleted_at')
        if (since) q = q.gte('updated_at', since)
        const { data, error } = await q
          .order('updated_at', { ascending: true })
          .order('date', { ascending: true })
          .range(from, from + PAGE - 1)
        if (error) fail(error)
        const rows = (data ?? []) as RemoteEntry[]
        out.push(...rows)
        if (rows.length < PAGE) break
      }
      return out
    },

    async fetchTypes() {
      const { data, error } = await client
        .from('session_types')
        .select('id,label,color,kind,groups,exercise_ids,metrics,position,updated_at,edited_at,deleted_at')
        .order('position', { ascending: true })
        .order('id', { ascending: true })
      if (error) fail(error)
      return (data ?? []) as RemoteType[]
    },

    async fetchExercises() {
      const { data, error } = await client
        .from('exercises')
        .select('id,name,kind,position,updated_at,edited_at,deleted_at')
        .order('position', { ascending: true })
        .order('id', { ascending: true })
      if (error) fail(error)
      return (data ?? []) as RemoteExercise[]
    },

    upsertEntries: (rows) => upsert('entries', rows, 'user_id,date'),
    upsertTypes: (rows) => upsert('session_types', rows, 'user_id,id'),
    deleteTypes: (ids, editedAt) => softDelete('session_types', ids, editedAt),
    upsertExercises: (rows) => upsert('exercises', rows, 'user_id,id'),
    deleteExercises: (ids, editedAt) => softDelete('exercises', ids, editedAt),
  }
}
