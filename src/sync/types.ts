import type { Entry, SessionData, SessionKind, SessionType } from '../types'

/**
 * Synchronisation : l'appareil reste la référence pour l'affichage (IndexedDB) ;
 * le serveur sert de copie commune. Ce fichier ne contient que des types.
 */

/** Modification locale pas encore envoyée au serveur. `at` = heure de la modification (ms). */
export interface PendingEntry {
  op: 'put' | 'delete'
  at: number
}

/** État de synchro propre à cet appareil (enregistré localement). */
export interface SyncState {
  /** Compte auquel les données de cet appareil sont associées. */
  userId?: string
  /** Plus grande date « updated_at » déjà reçue pour les jours. */
  entriesCursor?: string
  /** Jours modifiés localement, à envoyer. */
  pending: Record<string, PendingEntry>
  /** Défini = la liste des types a changé localement (valeur : heure de la modification). */
  typesPendingAt?: number
  /** Identifiants de types connus du serveur à la dernière synchro. */
  typeIds?: string[]
}

export const emptySyncState = (): SyncState => ({ pending: {} })

/* ---------- Lignes côté serveur ---------- */

export interface RemoteEntry {
  date: string
  sessions: Record<string, SessionData>
  weight: number | null
  note: string | null
  updated_at: string
  edited_at: string
  deleted_at: string | null
}

export interface RemoteType {
  id: string
  label: string
  color: string
  kind: SessionKind
  groups: string[]
  position: number
  updated_at: string
  edited_at: string
  deleted_at: string | null
}

export interface EntryUpsert {
  date: string
  sessions: Record<string, SessionData>
  weight: number | null
  note: string | null
  edited_at: string
  deleted_at: string | null
}

export interface TypeUpsert {
  id: string
  label: string
  color: string
  kind: SessionKind
  groups: string[]
  position: number
  edited_at: string
  deleted_at: null
}

/** Ce dont le moteur a besoin côté serveur (implémenté avec Supabase, ou en test). */
export interface RemoteApi {
  /** Jours modifiés depuis `since` (inclus), y compris les suppressions. */
  fetchEntries(since?: string): Promise<RemoteEntry[]>
  /** Tous les types (y compris supprimés) : il y en a peu. */
  fetchTypes(): Promise<RemoteType[]>
  upsertEntries(rows: EntryUpsert[]): Promise<void>
  upsertTypes(rows: TypeUpsert[]): Promise<void>
  deleteTypes(ids: string[], editedAt: string): Promise<void>
}

/** Changement venu du serveur, à appliquer à l'appareil. */
export interface RemotePatch {
  upserts: Entry[]
  deletes: string[]
  types?: SessionType[]
}

/** Accès aux données locales. */
export interface LocalPort {
  read(): { entries: Entry[]; types: SessionType[] }
  apply(patch: RemotePatch): Promise<void> | void
}

export interface StatePort {
  get(): SyncState
  update(fn: (s: SyncState) => void): void
}

export interface SyncContext {
  remote: RemoteApi
  local: LocalPort
  state: StatePort
  now(): number
}

/** Résultat de l'étape « préparer l'association » d'un appareil à un compte. */
export interface LinkPlan {
  remoteEntries: RemoteEntry[]
  remoteTypes: RemoteType[]
  /** Jours présents ici et pas dans le compte : seront envoyés. */
  localOnly: string[]
  /** Jours présents des deux côtés : la version du compte est conservée. */
  common: string[]
  /** Jours présents dans le compte et pas ici : seront récupérés. */
  remoteOnly: string[]
  localCount: number
  remoteCount: number
  /** Les deux côtés contiennent des données : demander confirmation. */
  needsConfirm: boolean
  /** Les données de l'appareil viennent d'un autre compte précédemment connecté ici. */
  fromOtherAccount?: boolean
}
