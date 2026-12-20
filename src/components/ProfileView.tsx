import { PageHeader } from './PageHeader'

const SOON = [
  { icon: '🏆', title: 'Records', text: 'Tes meilleures perfs par exercice' },
  { icon: '🎯', title: 'Objectifs', text: 'Séances par semaine, poids cible' },
  { icon: '📋', title: 'Séances types', text: 'Programmes pré-enregistrés' },
  { icon: '👥', title: 'Amis', text: 'Comparer et s’encourager' },
]

/** Page réservée : sera remplie plus tard (compte, records, amis…). */
export function ProfileView() {
  return (
    <section className="view">
      <PageHeader title="Profil" />

      <div className="profile-card">
        <div className="avatar" aria-hidden="true">
          👤
        </div>
        <div>
          <strong>Mon profil</strong>
          <span>Les données sont pour l'instant enregistrées sur cet appareil.</span>
        </div>
      </div>

      <h2 className="section-title">Bientôt</h2>
      <ul className="soon-list">
        {SOON.map((s) => (
          <li key={s.title}>
            <span aria-hidden="true">{s.icon}</span>
            <span>
              <b>{s.title}</b>
              <br />
              <small>{s.text}</small>
            </span>
            <span className="badge">à venir</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
