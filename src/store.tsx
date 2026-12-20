import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import * as db from './db'
import {
  DEFAULT_CATEGORIES,
  type BackupFile,
  type Category,
  type Entry,
} from './types'

interface Store {
  ready: boolean
  entries: Record<string, Entry>
  categories: Category[]
  getEntry: (date: string) => Entry
  updateEntry: (date: string, patch: Partial<Omit<Entry, 'date'>>) => void
  toggleCategory: (date: string, categoryId: string) => void
  setCategories: (categories: Category[]) => void
  exportBackup: () => BackupFile
  importBackup: (backup: BackupFile) => Promise<void>
}

const Ctx = createContext<Store | null>(null)

const isEmpty = (e: Entry) =>
  e.done.length === 0 && e.weight === undefined && !e.note?.trim()

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [entries, setEntries] = useState<Record<string, Entry>>({})
  const [categories, setCategoriesState] = useState<Category[]>(DEFAULT_CATEGORIES)
  // Référence synchrone : évite les écritures perdues si deux modifs s'enchaînent.
  const entriesRef = useRef(entries)

  useEffect(() => {
    db.loadAll().then(({ entries: list, categories: cats }) => {
      const map = Object.fromEntries(list.map((e) => [e.date, e]))
      entriesRef.current = map
      setEntries(map)
      setCategoriesState(cats)
      setReady(true)
    })
    // Demande à iOS/Android de ne pas purger les données locales.
    navigator.storage?.persist?.()
  }, [])

  const commit = useCallback((entry: Entry) => {
    const next = { ...entriesRef.current }
    if (isEmpty(entry)) {
      delete next[entry.date]
      void db.deleteEntry(entry.date)
    } else {
      next[entry.date] = entry
      void db.putEntry(entry)
    }
    entriesRef.current = next
    setEntries(next)
  }, [])

  const getEntry = useCallback(
    (date: string): Entry => entries[date] ?? { date, done: [] },
    [entries],
  )

  const updateEntry = useCallback<Store['updateEntry']>(
    (date, patch) => {
      const current = entriesRef.current[date] ?? { date, done: [] }
      commit({ ...current, ...patch, date })
    },
    [commit],
  )

  const toggleCategory = useCallback<Store['toggleCategory']>(
    (date, categoryId) => {
      const current = entriesRef.current[date] ?? { date, done: [] }
      const done = current.done.includes(categoryId)
        ? current.done.filter((c) => c !== categoryId)
        : [...current.done, categoryId]
      commit({ ...current, done })
    },
    [commit],
  )

  const setCategories = useCallback((cats: Category[]) => {
    setCategoriesState(cats)
    void db.putCategories(cats)
  }, [])

  const exportBackup = useCallback(
    (): BackupFile => ({
      app: 'sport-tracker',
      version: 1,
      exportedAt: new Date().toISOString(),
      categories,
      entries: Object.values(entriesRef.current).sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    }),
    [categories],
  )

  const importBackup = useCallback(async (backup: BackupFile) => {
    await db.replaceAll(backup.entries, backup.categories)
    const map = Object.fromEntries(backup.entries.map((e) => [e.date, e]))
    entriesRef.current = map
    setEntries(map)
    setCategoriesState(backup.categories)
  }, [])

  const value = useMemo<Store>(
    () => ({
      ready,
      entries,
      categories,
      getEntry,
      updateEntry,
      toggleCategory,
      setCategories,
      exportBackup,
      importBackup,
    }),
    [
      ready,
      entries,
      categories,
      getEntry,
      updateEntry,
      toggleCategory,
      setCategories,
      exportBackup,
      importBackup,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore doit être utilisé dans <StoreProvider>')
  return s
}
