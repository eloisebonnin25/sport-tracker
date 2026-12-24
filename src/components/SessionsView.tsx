import { PageHeader } from './PageHeader'
import { SessionSettings } from './SettingsSections'

/** Onglet « Séances » : créer et régler ses séances et sa bibliothèque d'exercices. */
export function SessionsView() {
  return (
    <section className="view">
      <PageHeader eyebrow="Réglages" title="Séances et exercices" />
      <SessionSettings />
    </section>
  )
}
