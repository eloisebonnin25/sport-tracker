import { openDB } from 'idb'
import { LEGACY_DEFAULT_CATEGORIES, migrateLegacy } from './migrate'
import { normalizeTypes } from './sessions'
import type { SyncState } from './sync/types'
import {
  DEFAULT_TYPES,
  type Entry,
  type LegacyCategory,
  type LegacyEntry,
  type SessionType,
} from './types'

/**
 * Stockage local (IndexedDB) : fonctionne hors ligne.
 *
 * Base v2 = 'sport-tracker-2'. L'ancienne base 'sport-tracker' (v1) n'est
 * JAMAIS modifiée : elle est seulement lue une fois pour migrer. On peut donc
 * revenir à l'ancienne version de l'app sans rien perdre de l'ancien historique.
 */
const dbPromise = openDB('sport-tracker-2', 1, {
  upgrade(db) {
    db.createObjectStore('entries', { keyPath: 'date' })
    db.createObjectStore('meta')
  },
})

async function readLegacy(): Promise<{
  categories: LegacyCategory[]
  entries: LegacyEntry[]
} | null> {
  try {
    if (typeof indexedDB.databases === 'function') {
      const list = await indexedDB.databases()
      if (!list.some((d) => d.name === 'sport-tracker')) return null
    }
    // Même signature que l'ancienne version : ne change jamais son schéma.
    const old = await openDB('sport-tracker', 1, {
      upgrade(db) {
        db.createObjectStore('entries', { keyPath: 'date' })
        db.createObjectStore('meta')
      },
    })
    const entries = (await old.getAll('entries')) as LegacyEntry[]
    const categories = (await old.get('meta', 'categories')) as
      | LegacyCategory[]
      | undefined
    old.close()
    return { entries, categories: categories ?? LEGACY_DEFAULT_CATEGORIES }
  } catch {
    return null
  }
}

export async function loadAll(): Promise<{ entries: Entry[]; types: SessionType[] }> {
  const db = await dbPromise
  let types = (await db.get('meta', 'types')) as SessionType[] | undefined
  if (!types) {
    const legacy = await readLegacy()
    if (legacy && legacy.entries.length) {
      const migrated = migrateLegacy(legacy.categories, legacy.entries)
      await replaceAll(migrated.entries, migrated.types)
      types = migrated.types
    } else {
      types = DEFAULT_TYPES
      await db.put('meta', types, 'types')
    }
  }
  const entries = (await db.getAll('entries')) as Entry[]
  return { entries, types: normalizeTypes(types) }
}

export async function putEntry(entry: Entry) {
  await (await dbPromise).put('entries', entry)
}

export async function deleteEntry(date: string) {
  await (await dbPromise).delete('entries', date)
}

export async function putTypes(types: SessionType[]) {
  await (await dbPromise).put('meta', types, 'types')
}

/** Accueil de première ouverture déjà fait (choix des sports). */
export async function loadOnboarded(): Promise<boolean> {
  return (await (await dbPromise).get('meta', 'onboarded')) === true
}

export async function saveOnboarded() {
  await (await dbPromise).put('meta', true, 'onboarded')
}

/** État de synchro (clé « sync » du magasin « meta » : la base garde le même schéma). */
export async function loadSyncState(): Promise<SyncState | undefined> {
  return (await (await dbPromise).get('meta', 'sync')) as SyncState | undefined
}

export async function saveSyncState(state: SyncState) {
  await (await dbPromise).put('meta', state, 'sync')
}

/** Applique des changements venus du serveur, en une seule transaction. */
export async function applyPatch(
  upserts: Entry[],
  deletes: string[],
  types?: SessionType[],
) {
  const db = await dbPromise
  const tx = db.transaction(['entries', 'meta'], 'readwrite')
  for (const e of upserts) await tx.objectStore('entries').put(e)
  for (const d of deletes) await tx.objectStore('entries').delete(d)
  if (types) await tx.objectStore('meta').put(types, 'types')
  await tx.done
}

export async function replaceAll(entries: Entry[], types: SessionType[]) {
  const db = await dbPromise
  const tx = db.transaction(['entries', 'meta'], 'readwrite')
  await tx.objectStore('entries').clear()
  for (const e of entries) await tx.objectStore('entries').put(e)
  await tx.objectStore('meta').put(types, 'types')
  await tx.done
}
