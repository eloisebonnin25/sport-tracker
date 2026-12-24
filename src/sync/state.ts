import * as db from '../db'
import { emptySyncState, type StatePort, type SyncState } from './types'

/**
 * État de synchro de cet appareil : gardé en mémoire (modifications
 * synchrones, pas de course entre deux modifs) et recopié dans IndexedDB.
 */
let state: SyncState = emptySyncState()
let lastAt = 0

const stateListeners = new Set<() => void>()
const changeListeners = new Set<() => void>()

function persist() {
  void db.saveSyncState(structuredClone(state))
  stateListeners.forEach((fn) => fn())
}

/** Heure strictement croissante : deux modifs ne partagent jamais la même. */
function stamp() {
  lastAt = Math.max(Date.now(), lastAt + 1)
  return lastAt
}

export async function loadSyncState() {
  const saved = await db.loadSyncState()
  state = saved ? { ...emptySyncState(), ...saved } : emptySyncState()
}

export const syncStatePort: StatePort = {
  get: () => state,
  update(fn) {
    fn(state)
    persist()
  },
}

/** Notifié à chaque changement de l'état (nombre de modifs en attente…). */
export function subscribeState(fn: () => void) {
  stateListeners.add(fn)
  return () => void stateListeners.delete(fn)
}

/** Notifié à chaque modification faite par l'utilisateur (déclenche l'envoi). */
export function subscribeLocalChange(fn: () => void) {
  changeListeners.add(fn)
  return () => void changeListeners.delete(fn)
}

const isLinked = () => state.userId !== undefined

/** Des jours viennent d'être modifiés ou supprimés sur cet appareil. */
export function markEntries(changes: { date: string; op: 'put' | 'delete' }[]) {
  if (!isLinked() || !changes.length) return
  for (const c of changes) state.pending[c.date] = { op: c.op, at: stamp() }
  persist()
  changeListeners.forEach((fn) => fn())
}

export const markEntry = (date: string, op: 'put' | 'delete') =>
  markEntries([{ date, op }])

/** La liste des séances vient de changer sur cet appareil. */
export function markTypes() {
  if (!isLinked()) return
  state.typesPendingAt = stamp()
  persist()
  changeListeners.forEach((fn) => fn())
}

/** La bibliothèque d'exercices vient de changer sur cet appareil. */
export function markExercises() {
  if (!isLinked()) return
  state.exercisesPendingAt = stamp()
  persist()
  changeListeners.forEach((fn) => fn())
}

/** Repart de zéro (déconnexion avec effacement, compte supprimé…). */
export function resetSyncState() {
  state = emptySyncState()
  persist()
}
