import { useState } from 'react'
import { downloadBackup } from '../backup'
import { useCloud } from '../cloud'
import { useStore } from '../store'
import { Sheet } from './Sheet'

const days = (n: number) => `${n} jour${n > 1 ? 's' : ''}`

/**
 * Première connexion sur un appareil qui contient déjà des données ET dont le
 * compte en contient aussi : on explique ce qui va se passer avant de fusionner.
 */
export function LinkSheet() {
  const { linkPlan, confirmLink, cancelLink } = useCloud()
  const { exportBackup } = useStore()
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  if (!linkPlan) return null
  const { localCount, remoteCount, common, localOnly, remoteOnly } = linkPlan

  return (
    <Sheet title="Associer cet appareil" onClose={() => void cancelLink()} closeLabel="Annuler">
      <p className="hint sheet-intro">
        Cet appareil contient {days(localCount)} et ton compte en contient {days(remoteCount)}.
        {linkPlan.fromOtherAccount &&
          ' Les données de cet appareil viennent d’un autre compte précédemment connecté ici.'}
      </p>
      <ul className="link-list">
        {common.length > 0 && (
          <li>
            <b>{days(common.length)}</b> existent des deux côtés : la version du compte est
            conservée.
          </li>
        )}
        {localOnly.length > 0 && (
          <li>
            <b>{days(localOnly.length)}</b> présents seulement ici : ajoutés au compte.
          </li>
        )}
        {remoteOnly.length > 0 && (
          <li>
            <b>{days(remoteOnly.length)}</b> du compte : ajoutés sur cet appareil.
          </li>
        )}
      </ul>

      <div className="sheet-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => {
            downloadBackup(exportBackup())
            setSaved(true)
          }}
        >
          {saved ? 'Sauvegarde téléchargée ✓' : 'Télécharger une sauvegarde de cet appareil'}
        </button>
        <button
          type="button"
          className="primary wide"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            await confirmLink() // en cas d'échec, la fenêtre reste ouverte : on peut réessayer
            setBusy(false)
          }}
        >
          {busy ? 'Synchronisation…' : 'Associer et synchroniser'}
        </button>
        <p className="hint">Annuler te déconnecte, sans rien modifier sur cet appareil.</p>
      </div>
    </Sheet>
  )
}
