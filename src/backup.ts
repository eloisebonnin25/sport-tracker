import { todayKey } from './dates'
import type { BackupFile } from './types'

/** Télécharge une sauvegarde .json (nommée avec la date du jour). */
export function downloadBackup(backup: BackupFile) {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `suivi-sport-${todayKey()}.json`
  a.click()
  // Libéré plus tard : Safari (iPhone) lit le fichier après le clic.
  window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
