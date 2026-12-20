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
  DEFAULT_TYPES,
  type BackupFile,
  type Entry,
  type SessionData,
  type SessionType,
} from './types'

interface Store {
  ready: boolean
  entries: Record<string, Entry>
  types: SessionType[]
  getEntry: (date: string) => Entry
  updateEntry: (date: string, patch: Partial<Pick<Entry, 'weight' | 'note'>>) => void
  /** Coche / décoche une séance pour ce jour. */
  toggleSession: (date: string, typeId: string) => void
  updateSession: (date: string, typeId: string, patch: Partial<SessionData>) => void
  setTypes: (types: SessionType[]) => void
  exportBackup: () => BackupFile
  importBackup: (backup: BackupFile) => Promise<void>
}

const Ctx = createContext<Store | null>(null)

const isEmpty = (e: Entry) =>
  Object.keys(e.sessions).length === 0 && e.weight === undefined && !e.note?.trim()

const blank = (date: string): Entry => ({ date, sessions: {} })

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [entries, setEntries] = useState<Record<string, Entry>>({})
  const [types, setTypesState] = useState<SessionType[]>(DEFAULT_TYPES)
  // Référence synchrone : évite les écritures perdues si deux modifs s'enchaînent.
  const entriesRef = useRef(entries)

  useEffect(() => {
    db.loadAll().then(({ entries: list, types: loaded }) => {
      const map = Object.fromEntries(list.map((e) => [e.date, e]))
      entriesRef.current = map
      setEntries(map)
      setTypesState(loaded)
      setReady(true)
    })
    // Demande au navigateur de ne pas purger les données locales.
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
    (date: string): Entry => entries[date] ?? blank(date),
    [entries],
  )

  const updateEntry = useCallback<Store['updateEntry']>(
    (date, patch) => {
      const current = entriesRef.current[date] ?? blank(date)
      commit({ ...current, ...patch, date })
    },
    [commit],
  )

  const toggleSession = useCallback<Store['toggleSession']>(
    (date, typeId) => {
      const current = entriesRef.current[date] ?? blank(date)
      const sessions = { ...current.sessions }
      if (typeId in sessions) delete sessions[typeId]
      else sessions[typeId] = {}
      commit({ ...current, sessions })
    },
    [commit],
  )

  const updateSession = useCallback<Store['updateSession']>(
    (date, typeId, patch) => {
      const current = entriesRef.current[date] ?? blank(date)
      const data = { ...(current.sessions[typeId] ?? {}), ...patch }
      commit({ ...current, sessions: { ...current.sessions, [typeId]: data } })
    },
    [commit],
  )

  const setTypes = useCallback((next: SessionType[]) => {
    setTypesState(next)
    void db.putTypes(next)
  }, [])

  const exportBackup = useCallback(
    (): BackupFile => ({
      app: 'sport-tracker',
      version: 2,
      exportedAt: new Date().toISOString(),
      types,
      entries: Object.values(entriesRef.current).sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    }),
    [types],
  )

  const importBackup = useCallback(async (backup: BackupFile) => {
    await db.replaceAll(backup.entries, backup.types)
    const map = Object.fromEntries(backup.entries.map((e) => [e.date, e]))
    entriesRef.current = map
    setEntries(map)
    setTypesState(backup.types)
  }, [])

  const value = useMemo<Store>(
    () => ({
      ready,
      entries,
      types,
      getEntry,
      updateEntry,
      toggleSession,
      updateSession,
      setTypes,
      exportBackup,
      importBackup,
    }),
    [
      ready,
      entries,
      types,
      getEntry,
      updateEntry,
      toggleSession,
      updateSession,
      setTypes,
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
