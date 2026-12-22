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
| E-mails (confirmation, mot de passe oublié) | Brevo, compte créé avec l'e-mail perso | adresse expéditrice : voir Supabase → SMTP Settings (non écrite ici : dépôt public) |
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

## Comptes, synchro, sauvegarde : ce qu'il faut savoir

### Avec ou sans compte

| | Sans compte | Avec compte |
|---|---|---|
| Où sont les données | dans le navigateur de l'appareil (IndexedDB) | dans le navigateur **et** dans Supabase |
| Plusieurs appareils | non (sauf export / import à la main) | oui, après connexion |
| Hors connexion | oui | oui : les modifications attendent la prochaine connexion |
| Conflit (même jour modifié sur 2 appareils) | sans objet | la dernière modification écrase l'autre |

Au premier login, les données locales existantes sont envoyées sur le compte (avec confirmation).
_État : la connexion et la synchro sont en cours de développement ; pour l'instant l'app est
100 % locale._

### Sauvegarde

L'offre gratuite de Supabase ne fait **aucune sauvegarde automatique** : si des données sont
supprimées ou abîmées, il n'y a rien à restaurer côté serveur.

Guide :
1. Dans l'app : **Réglages → Exporter** → un fichier `.json` est téléchargé.
2. Le ranger **hors de l'appareil** (cloud perso, clé USB…). Idéalement une fois par mois, et
   avant toute grosse modification.
3. Pour restaurer : **Réglages → Importer** et choisir le fichier (formats documentés dans
   l'écran Réglages).

> Ne pas automatiser de sauvegarde dans ce dépôt : il est public et les fichiers produits par
> GitHub Actions seraient téléchargeables par tout le monde.

### Pause du projet gratuit et `keepalive`

Supabase met un projet gratuit **en pause après 7 jours sans aucune requête**. Pendant la pause,
la synchro et la connexion ne marchent plus (l'app locale continue de fonctionner).

- Le workflow `.github/workflows/keepalive.yml` appelle la fonction `ping` de la base **tous les
  3 jours** (06:17 UTC). `ping` répond `ok` et ne lit aucune donnée.
- Il ne tourne qu'une fois fusionné sur `main` et si les secrets `SUPABASE_URL` et
  `SUPABASE_ANON_KEY` existent.
- Sur un dépôt public, GitHub **désactive les tâches planifiées après 60 jours sans activité**
  du dépôt.

Guide si le projet est en pause :
1. Supabase → tableau de bord du projet → bouton **Restore** (quelques minutes).
2. Vérifier que le workflow tourne : GitHub → onglet **Actions** → *Garder Supabase éveillé*.
3. S'il est désactivé : le réactiver (bouton *Enable workflow*), puis *Run workflow* pour tester.

### Changer l'adresse expéditrice des e-mails

Aucun impact sur les comptes ou les données ; les e-mails déjà envoyés gardent l'ancien expéditeur.

1. Brevo → **Senders** → ajouter la nouvelle adresse, cliquer le lien de validation reçu dessus.
2. Supabase → **Authentication → Notifications → Emails → SMTP Settings** → changer
   **Sender email** (et **Sender name** si besoin) → **Save**.
3. Tester avec la création d'un compte de test.

À faire avant d'inviter d'autres personnes : l'adresse apparaît dans leurs e-mails.

### Calculs côté app et sécurité

Les statistiques (vitesse, répartition, courbe de poids…) sont calculées dans l'app : ce sont
de simples affichages, sans secret. La **sécurité ne dépend jamais de l'app** (le code du
navigateur peut être modifié par n'importe qui) mais des règles côté Supabase : sécurité par
ligne (chacun ne voit que ses lignes), droits limités aux utilisateurs connectés, contraintes
de taille et de valeurs dans `supabase/schema.sql`. Au pire, quelqu'un peut abîmer **ses propres**
données.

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
