import { openDB } from 'idb'
import { DEFAULT_CATEGORIES, type Category, type Entry } from './types'

/**
 * Stockage local (IndexedDB) : fonctionne hors ligne.
 * Plus tard, une couche de synchronisation (Firebase/Supabase) pourra venir
 * se brancher ici sans toucher à l'interface.
 */
const dbPromise = openDB('sport-tracker', 1, {
  upgrade(db) {
    db.createObjectStore('entries', { keyPath: 'date' })
    db.createObjectStore('meta')
  },
})

export async function loadAll(): Promise<{ entries: Entry[]; categories: Category[] }> {
  const db = await dbPromise
  const [entries, categories] = await Promise.all([
    db.getAll('entries') as Promise<Entry[]>,
    db.get('meta', 'categories') as Promise<Category[] | undefined>,
  ])
  return { entries, categories: categories ?? DEFAULT_CATEGORIES }
}

export async function putEntry(entry: Entry) {
  await (await dbPromise).put('entries', entry)
}

export async function deleteEntry(date: string) {
  await (await dbPromise).delete('entries', date)
}

export async function putCategories(categories: Category[]) {
  await (await dbPromise).put('meta', categories, 'categories')
}

export async function replaceAll(entries: Entry[], categories: Category[]) {
  const db = await dbPromise
  const tx = db.transaction(['entries', 'meta'], 'readwrite')
  await tx.objectStore('entries').clear()
  for (const e of entries) await tx.objectStore('entries').put(e)
  await tx.objectStore('meta').put(categories, 'categories')
  await tx.done
}
