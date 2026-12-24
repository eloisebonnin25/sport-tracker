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
import { DEFAULT_START } from './onboarding'
import {
  loadSyncState,
  markEntries,
  markEntry,
  markExercises,
  markTypes,
  resetSyncState,
} from './sync/state'
import type { LocalData, RemotePatch } from './sync/types'
import type { BackupFile, Entry, Exercise, ExerciseData, SessionMetrics, SessionType } from './types'

interface Store {
  ready: boolean
  entries: Record<string, Entry>
  types: SessionType[]
  exercises: Exercise[]
  getEntry: (date: string) => Entry
  updateEntry: (date: string, patch: Partial<Pick<Entry, 'weight' | 'note'>>) => void
  /** Coche / décoche une séance pour ce jour. */
  toggleSession: (date: string, typeId: string) => void
  /** Coche / décoche un exercice dans une séance (la séance est cochée au besoin). */
  toggleExercise: (date: string, typeId: string, exerciseId: string) => void
  /** Remplace la perf notée pour un exercice coché. */
  setExerciseData: (date: string, typeId: string, exerciseId: string, data: ExerciseData) => void
  /** Remplace les métriques notées d'une séance cochée (distance, durée, dénivelé). */
  setSessionMetrics: (date: string, typeId: string, metrics: SessionMetrics) => void
  setTypes: (types: SessionType[]) => void
  setExercises: (exercises: Exercise[]) => void
  exportBackup: () => BackupFile
  importBackup: (backup: BackupFile) => Promise<void>
  /** Pour la synchro : lecture synchrone des données locales. */
  readLocal: () => LocalData
  /** Pour la synchro : applique des changements venus du compte (sans les renvoyer). */
  applyRemote: (patch: RemotePatch) => Promise<void>
  /** Efface les données de cet appareil et remet les séances de départ. */
  resetLocal: () => Promise<void>
  /** Faux tant que l'accueil (choix des sports) n'a pas été fait sur cet appareil. */
  onboarded: boolean
  /** Termine l'accueil ; avec `start`, remplace les séances et exercices de départ. */
  finishOnboarding: (start?: { types: SessionType[]; exercises: Exercise[] }) => void
}

const Ctx = createContext<Store | null>(null)

const isEmpty = (e: Entry) =>
  Object.keys(e.sessions).length === 0 && e.weight === undefined && !e.note?.trim()

const blank = (date: string): Entry => ({ date, sessions: {} })

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [entries, setEntries] = useState<Record<string, Entry>>({})
  const [types, setTypesState] = useState<SessionType[]>(DEFAULT_START.types)
  const [exercises, setExercisesState] = useState<Exercise[]>(DEFAULT_START.exercises)
  // Références synchrones : évitent les écritures perdues si deux modifs s'enchaînent.
  const entriesRef = useRef(entries)
  const typesRef = useRef<SessionType[]>(DEFAULT_START.types)
  const exercisesRef = useRef<Exercise[]>(DEFAULT_START.exercises)
  const [onboarded, setOnboarded] = useState(true)

  useEffect(() => {
    Promise.all([db.loadAll(), loadSyncState(), db.loadOnboarded()]).then(
      ([{ entries: list, types: loadedTypes, exercises: loadedExercises, migrated }, , done]) => {
        const map = Object.fromEntries(list.map((e) => [e.date, e]))
        entriesRef.current = map
        typesRef.current = loadedTypes
        exercisesRef.current = loadedExercises
        setEntries(map)
        setTypesState(loadedTypes)
        setExercisesState(loadedExercises)
        // Bibliothèque créée à partir des anciennes données : à envoyer au compte.
        if (migrated) markExercises()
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

  /** Modifie les exercices notés d'une séance de ce jour. */
  const editExercises = useCallback(
    (
      date: string,
      typeId: string,
      fn: (list: Record<string, ExerciseData>) => Record<string, ExerciseData>,
    ) => {
      const current = entriesRef.current[date] ?? blank(date)
      const session = current.sessions[typeId] ?? {}
      const list = fn({ ...(session.exercises ?? {}) })
      const data = { ...session }
      if (Object.keys(list).length) data.exercises = list
      else delete data.exercises
      commit({ ...current, sessions: { ...current.sessions, [typeId]: data } })
    },
    [commit],
  )

  const toggleExercise = useCallback<Store['toggleExercise']>(
    (date, typeId, exerciseId) =>
      editExercises(date, typeId, (list) => {
        if (exerciseId in list) delete list[exerciseId]
        else list[exerciseId] = {}
        return list
      }),
    [editExercises],
  )

  const setExerciseData = useCallback<Store['setExerciseData']>(
    (date, typeId, exerciseId, data) =>
      editExercises(date, typeId, (list) => ({ ...list, [exerciseId]: data })),
    [editExercises],
  )

  const setSessionMetrics = useCallback<Store['setSessionMetrics']>(
    (date, typeId, metrics) => {
      const current = entriesRef.current[date] ?? blank(date)
      const data = { ...(current.sessions[typeId] ?? {}) }
      if (Object.keys(metrics).length) data.metrics = metrics
      else delete data.metrics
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

  const setExercises = useCallback((next: Exercise[]) => {
    exercisesRef.current = next
    setExercisesState(next)
    void db.putExercises(next)
    markExercises()
  }, [])

  const exportBackup = useCallback(
    (): BackupFile => ({
      app: 'sport-tracker',
      version: 3,
      exportedAt: new Date().toISOString(),
      types: typesRef.current,
      exercises: exercisesRef.current,
      entries: Object.values(entriesRef.current).sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    }),
    [],
  )

  const importBackup = useCallback(async (backup: BackupFile) => {
    const before = Object.keys(entriesRef.current)
    await db.replaceAll(backup.entries, backup.types, backup.exercises)
    const map = Object.fromEntries(backup.entries.map((e) => [e.date, e]))
    entriesRef.current = map
    typesRef.current = backup.types
    exercisesRef.current = backup.exercises
    setEntries(map)
    setTypesState(backup.types)
    setExercisesState(backup.exercises)
    // Avec un compte : l'import remplace aussi les données du compte.
    markEntries([
      ...before.filter((d) => !(d in map)).map((date) => ({ date, op: 'delete' as const })),
      ...backup.entries.map((e) => ({ date: e.date, op: 'put' as const })),
    ])
    markTypes()
    markExercises()
  }, [])

  const readLocal = useCallback(
    (): LocalData => ({
      entries: Object.values(entriesRef.current),
      types: typesRef.current,
      exercises: exercisesRef.current,
    }),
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
    if (patch.exercises) {
      exercisesRef.current = patch.exercises
      setExercisesState(patch.exercises)
    }
    await db.applyPatch(patch.upserts, patch.deletes, patch.types, patch.exercises)
  }, [])

  const finishOnboarding = useCallback<Store['finishOnboarding']>(
    (start) => {
      if (start?.types.length) {
        setTypes(start.types)
        setExercises(start.exercises)
      }
      setOnboarded(true)
      void db.saveOnboarded()
    },
    [setTypes, setExercises],
  )

  const resetLocal = useCallback(async () => {
    entriesRef.current = {}
    typesRef.current = DEFAULT_START.types
    exercisesRef.current = DEFAULT_START.exercises
    setEntries({})
    setTypesState(DEFAULT_START.types)
    setExercisesState(DEFAULT_START.exercises)
    resetSyncState()
    await db.replaceAll([], DEFAULT_START.types, DEFAULT_START.exercises)
  }, [])

  const value = useMemo<Store>(
    () => ({
      ready,
      entries,
      types,
      exercises,
      getEntry,
      updateEntry,
      toggleSession,
      toggleExercise,
      setExerciseData,
      setSessionMetrics,
      setTypes,
      setExercises,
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
      exercises,
      getEntry,
      updateEntry,
      toggleSession,
      toggleExercise,
      setExerciseData,
      setSessionMetrics,
      setTypes,
      setExercises,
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
