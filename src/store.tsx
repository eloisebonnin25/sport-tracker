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
  loadSyncState,
  markEntries,
  markEntry,
  markTypes,
  resetSyncState,
} from './sync/state'
import type { RemotePatch } from './sync/types'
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
  /** Pour la synchro : lecture synchrone des données locales. */
  readLocal: () => { entries: Entry[]; types: SessionType[] }
  /** Pour la synchro : applique des changements venus du compte (sans les renvoyer). */
  applyRemote: (patch: RemotePatch) => Promise<void>
  /** Efface les données de cet appareil et remet les types par défaut. */
  resetLocal: () => Promise<void>
  /** Faux tant que l'accueil (choix des sports) n'a pas été fait sur cet appareil. */
  onboarded: boolean
  /** Termine l'accueil ; avec `types`, remplace les types de départ. */
  finishOnboarding: (types?: SessionType[]) => void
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
  const typesRef = useRef<SessionType[]>(DEFAULT_TYPES)
  const [onboarded, setOnboarded] = useState(true)

  useEffect(() => {
    Promise.all([db.loadAll(), loadSyncState(), db.loadOnboarded()]).then(
      ([{ entries: list, types: loaded }, , done]) => {
        const map = Object.fromEntries(list.map((e) => [e.date, e]))
        entriesRef.current = map
        typesRef.current = loaded
        setEntries(map)
        setTypesState(loaded)
        // Appareil déjà utilisé (versions précédentes) : pas d'accueil.
        setOnboarded(done || list.length > 0)
        setReady(true)
      },
    )
    // Demande au navigateur de ne pas purger les données locales.
    navigator.storage?.persist?.()
  }, [])

  const commit = useCallback((entry: Entry) => {
    const next = { ...entriesRef.current }
    if (isEmpty(entry)) {
      const existed = entry.date in next
      delete next[entry.date]
      void db.deleteEntry(entry.date)
      if (existed) markEntry(entry.date, 'delete')
    } else {
      next[entry.date] = entry
      void db.putEntry(entry)
      markEntry(entry.date, 'put')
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
    typesRef.current = next
    setTypesState(next)
    void db.putTypes(next)
    markTypes()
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
    const before = Object.keys(entriesRef.current)
    await db.replaceAll(backup.entries, backup.types)
    const map = Object.fromEntries(backup.entries.map((e) => [e.date, e]))
    entriesRef.current = map
    typesRef.current = backup.types
    setEntries(map)
    setTypesState(backup.types)
    // Avec un compte : l'import remplace aussi les données du compte.
    markEntries([
      ...before.filter((d) => !(d in map)).map((date) => ({ date, op: 'delete' as const })),
      ...backup.entries.map((e) => ({ date: e.date, op: 'put' as const })),
    ])
    markTypes()
  }, [])

  const readLocal = useCallback(
    () => ({ entries: Object.values(entriesRef.current), types: typesRef.current }),
    [],
  )

  const applyRemote = useCallback(async (patch: RemotePatch) => {
    const next = { ...entriesRef.current }
    for (const e of patch.upserts) next[e.date] = e
    for (const d of patch.deletes) delete next[d]
    entriesRef.current = next
    setEntries(next)
    if (patch.types) {
      typesRef.current = patch.types
      setTypesState(patch.types)
    }
    await db.applyPatch(patch.upserts, patch.deletes, patch.types)
  }, [])

  const finishOnboarding = useCallback(
    (next?: SessionType[]) => {
      if (next?.length) setTypes(next)
      setOnboarded(true)
      void db.saveOnboarded()
    },
    [setTypes],
  )

  const resetLocal = useCallback(async () => {
    entriesRef.current = {}
    typesRef.current = DEFAULT_TYPES
    setEntries({})
    setTypesState(DEFAULT_TYPES)
    resetSyncState()
    await db.replaceAll([], DEFAULT_TYPES)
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
      readLocal,
      applyRemote,
      resetLocal,
      onboarded,
      finishOnboarding,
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
      readLocal,
      applyRemote,
      resetLocal,
      onboarded,
      finishOnboarding,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore doit être utilisé dans <StoreProvider>')
  return s
}
