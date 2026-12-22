# Suivi Sport

PWA (web app installable) pour suivre ses séances de sport : types de séance
personnalisables (simple, distance & durée, musculation), poids, notes, journal
mensuel, stats. Fonctionne hors ligne, sur iPhone, Android et PC.

- App en ligne : https://eloisebonnin25.github.io/sport-tracker/
- Code : https://github.com/eloisebonnin25/sport-tracker

## Comment tout est branché

```
 Téléphone / PC                GitHub                        Supabase (Europe)
┌───────────────┐  git push  ┌────────────────┐             ┌──────────────────────┐
│ App (PWA)     │ ─────────► │ dépôt + Actions│             │ Postgres (tables)    │
│ IndexedDB     │            │ build + Pages  │             │ Auth (comptes)       │
│ (copie locale)│ ◄───────── │ (héberge l'app)│             │ API REST automatique │
└──────┬────────┘   ouvre    └────────────────┘             └──────────▲───────────┘
       │                                                              │
       └──────────── synchro (URL + clé publique, après connexion) ───┘

Brevo (SMTP) ──► envoie les e-mails de confirmation / mot de passe oublié pour Supabase
```

- **Sans compte** : tout reste dans le navigateur (IndexedDB), comme avant.
- **Avec compte** (en cours de développement) : les données sont aussi copiées dans
  Supabase ; chaque personne ne voit que les siennes (sécurité par ligne, RLS).

### Où est quoi (sans secret)

| Élément | Où | Détail |
|---|---|---|
| Code + historique | GitHub `eloisebonnin25/sport-tracker` | compte GitHub `eloisebonnin25` |
| Hébergement de l'app | GitHub Pages | déploiement automatique à chaque push sur `main` |
| Base + comptes + API | Supabase, projet `sport-tracker` | [tableau de bord](https://supabase.com/dashboard/project/nadtvsnudkkubqmsvoen) |
| URL de l'API (publique) | `https://nadtvsnudkkubqmsvoen.supabase.co` | identifiant du projet : `nadtvsnudkkubqmsvoen` |
| Clé publique (`anon` / publishable) | Supabase → Project Settings → API Keys | publique par conception, sans danger seule |
| E-mails (confirmation, mot de passe oublié) | Brevo, compte créé avec l'e-mail perso | expéditeur : _(à compléter : adresse dédiée à l'app)_ |
| Branchement Brevo ↔ Supabase | Supabase → Notifications → Emails → SMTP Settings | clé SMTP stockée là et dans le gestionnaire de mots de passe |
| Éveil du projet gratuit | `.github/workflows/keepalive.yml` | appelle la base tous les 3 jours |

### Secrets : où ils vivent (jamais dans le dépôt)

| Secret | Où le retrouver | Peut-on le partager ? |
|---|---|---|
| Mot de passe de la base Postgres | gestionnaire de mots de passe | **Non**, jamais |
| Clé `service_role` Supabase | Supabase → Project Settings → API Keys | **Non**, jamais |
| Clé SMTP Brevo | Brevo → SMTP & API (regénérable) + Supabase SMTP Settings | **Non** |
| URL du projet + clé publique | secrets GitHub `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Oui (publics par conception) |

Secrets GitHub : dépôt → Settings → Secrets and variables → Actions.

### Si je perds / casse quelque chose

- **Voir ou modifier mes données** : Supabase → Table Editor (tables `entries`, `session_types`).
- **Voir les comptes, en supprimer un** : Supabase → Authentication → Users.
- **Les e-mails n'arrivent plus** : vérifier la clé SMTP (Brevo → SMTP & API, la regénérer au
  besoin, puis la remettre dans Supabase → SMTP Settings) et le quota quotidien Brevo.
- **Le projet Supabase est « en pause »** : bouton *Restore* dans le tableau de bord ; le
  workflow `keepalive.yml` sert à l'éviter.
- **Revenir à une version précédente de l'app** : voir « Branches et retour arrière ».
- **Refaire la base de zéro** : exécuter `supabase/schema.sql` puis `supabase/tests/rls.sql`
  dans Supabase → SQL Editor (le schéma est rejouable sans danger).
- **Sauvegarde** : pas de sauvegarde automatique en offre gratuite → bouton **Exporter**
  dans l'app (Réglages), à faire de temps en temps.

Guide complet de mise en place : [`docs/supabase-setup.md`](docs/supabase-setup.md).

## Développement

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # build de production (dist/)
```

Pour tester la synchro en local, créer un fichier `.env.local` (ignoré par git) :

```
VITE_SUPABASE_URL=https://nadtvsnudkkubqmsvoen.supabase.co
VITE_SUPABASE_ANON_KEY=<clé publique>
```

## Architecture

- `src/db.ts` : stockage local IndexedDB (base `sport-tracker-2`)
- `src/store.tsx` : état global + persistance
- `src/types.ts`, `src/sessions.ts`, `src/migrate.ts` : modèle des séances et migration de l'ancien format
- `src/components/*` : écrans (Aujourd'hui, Journal, Stats, Profil, Réglages)
- `vite.config.ts` : configuration PWA (manifest + service worker, mise à jour auto)
- `supabase/schema.sql` : tables, sécurité par ligne, droits, fonctions
- `supabase/tests/rls.sql` : test d'isolation entre utilisateurs

## Déploiement

Chaque `git push` sur `main` déclenche `.github/workflows/deploy.yml` et publie l'app sur
GitHub Pages. Seule la branche `main` peut déployer.

## Branches et retour arrière

- `main` : version en ligne.
- `feature/comptes` : travail en cours sur les comptes et la synchro.
- Tags : `v0.1-cases-simples` (ancienne version), `v0.2-types-de-seance` (version actuelle).
- Les anciennes données locales (base `sport-tracker`) ne sont jamais modifiées par les
  nouvelles versions : on peut revenir à un tag sans perdre de données.
