# Suivi Sport

PWA (web app installable) pour suivre ses séances de sport : séances personnalisables
(simples, ou avec exercices), exercices de musculation (séries × reps × charge) ou d'endurance
(distance & durée), records par exercice, poids, note du jour, journal continu (jours ou
calendrier), stats. Fonctionne hors ligne, sur iPhone, Android et PC.

## Modèle de données

Deux niveaux : **Séance > Exercices**.

- **Séance** (`SessionType`, table `session_types`) : nom, couleur, ordre, type
  - `simple` : on la coche ou pas (type par défaut d'une nouvelle séance) ;
  - `metrics` (avec métriques) : on la coche et on note distance, durée, dénivelé (au choix,
    `metrics`) : c'est une mesure de la séance, pas d'un exercice ;
  - `exercises` (avec exercices) : on la coche, puis les exercices faits ; la séance liste les
    exercices proposés (`exerciseIds`, choisis dans la bibliothèque en touchant des bulles).
- **Exercice** (`Exercise`, table `exercises`) : bibliothèque commune, un exercice peut être
  proposé dans plusieurs séances (ex. Tractions dans « Dos » et « Haut du corps »)
  - `strength` (musculation) : lignes séries × reps × charge, une ligne par série différente ;
  - `endurance` : distance et durée (vitesse et allure calculées).
- **Jour** (`Entry`, table `entries`) : séances cochées et, pour chacune, les exercices cochés
  avec leur perf ; plus poids et note.
- **Records** : calculés à l'affichage, jamais stockés (`src/records.ts`) : charge max (puis reps,
  ce qui couvre les tractions sans charge), reps max, distance, durée et vitesse max. 🏆 quand un
  record est battu (pas au tout premier essai). Visibles dans Stats → Performances.

Les données à l'ancien format (types « distance & durée », « détaillée » avec sous-cases) sont
converties à la lecture (`src/model.ts`), sans être réécrites d'office.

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
| Éveil du projet gratuit | `.github/workflows/keepalive.yml` | appelle la base tous les jours |

### Secrets : où ils vivent (jamais dans le dépôt)

| Secret | Où le retrouver | Peut-on le partager ? |
|---|---|---|
| Mot de passe de la base Postgres | gestionnaire de mots de passe | **Non**, jamais |
| Clé `service_role` Supabase | Supabase → Project Settings → API Keys | **Non**, jamais |
| Clé SMTP Brevo | Brevo → SMTP & API (regénérable) + Supabase SMTP Settings | **Non** |
| URL du projet + clé publique | secrets GitHub `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Oui (publics par conception) |

Secrets GitHub : dépôt → Settings → Secrets and variables → Actions.

### Si je perds / casse quelque chose

- **Voir ou modifier mes données** : Supabase → Table Editor (tables `entries`, `session_types`, `exercises`).
- **Voir les comptes, en supprimer un** : Supabase → Authentication → Users.
- **Les e-mails n'arrivent plus** : vérifier la clé SMTP (Brevo → SMTP & API, la regénérer au
  besoin, puis la remettre dans Supabase → SMTP Settings) et le quota quotidien Brevo.
- **Le projet Supabase est « en pause »** : bouton *Restore* dans le tableau de bord ; le
  workflow `keepalive.yml` sert à l'éviter.
- **Revenir à une version précédente de l'app** : voir « Branches et retour arrière ».
- **Refaire la base de zéro** : exécuter `supabase/schema.sql` puis `supabase/tests/rls.sql`
  dans Supabase → SQL Editor (le schéma est rejouable sans danger).
- **Sauvegarde** : pas de sauvegarde automatique en offre gratuite → bouton **Exporter**
  dans l'app (Profil → Données), à faire de temps en temps.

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
_État : en ligne depuis le 22/12/2026._

**Première ouverture** (appareil sans données, non connecté) : une fenêtre demande les sports
pratiqués (salle, running, vélo, natation, yoga, fitness, danse, autre). Les séances et
exercices de départ sont créés selon ces choix (`src/onboarding.ts` ; la salle donne une séance
par groupe musculaire avec ses exercices), modifiables ensuite dans Profil. Un appareil neuf
qui se connecte à un compte existant prend les séances et exercices du compte.

**E-mails** : confirmation d'inscription et mot de passe oublié par **code** à taper dans
l'app (modèles dans `supabase/email-templates/`, à coller dans Supabase).

Détail du fonctionnement :
- chaque modification est d'abord enregistrée sur l'appareil, puis envoyée au compte
  (1,5 s plus tard) ; l'app récupère aussi les changements des autres appareils à
  l'ouverture, au retour de connexion, et toutes les 2 minutes ;
- **conflit** : la modification la plus récente gagne (le serveur ignore une modification
  plus ancienne que celle qu'il a déjà : voir `edited_at` dans `supabase/schema.sql`) ;
- **suppressions** : propagées par des « pierres tombales » (`deleted_at`) ;
- **première connexion** sur un appareil qui a déjà des données et dont le compte en a
  aussi : une fenêtre explique la fusion (jours en commun : version du compte conservée) et
  propose de télécharger une sauvegarde avant ;
- **déconnexion** : au choix, garder les données sur l'appareil ou les effacer (appareil partagé).

### Sauvegarde

L'offre gratuite de Supabase ne fait **aucune sauvegarde automatique** : si des données sont
supprimées ou abîmées, il n'y a rien à restaurer côté serveur.

Guide :
1. Dans l'app : **Profil → Données → Exporter** → un fichier `.json` est téléchargé.
2. Le ranger **hors de l'appareil** (cloud perso, clé USB…). Idéalement une fois par mois, et
   avant toute grosse modification.
3. Pour restaurer : **Profil → Données → Importer** et choisir le fichier (formats documentés
   dans cette section).

> Ne pas automatiser de sauvegarde dans ce dépôt : il est public et les fichiers produits par
> GitHub Actions seraient téléchargeables par tout le monde.

### Pause du projet gratuit et `keepalive`

Supabase met un projet gratuit **en pause après 7 jours sans activité suffisante** (critère interne à Supabase, non documenté précisément ; utiliser l'app compte aussi). Pendant la pause,
la synchro et la connexion ne marchent plus (l'app locale continue de fonctionner).

- Le workflow `.github/workflows/keepalive.yml` appelle la fonction `ping` de la base **tous les
  jours** (06:17 UTC). `ping` écrit une date dans la table `keepalive` (une seule ligne, rien de
  sensible) : une simple réponse « ok » n'a pas suffi à Supabase pour juger le projet actif
  (e-mail d'avertissement reçu le 30/12/2026). Après modification de `schema.sql`, le relancer
  dans le SQL Editor.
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

Pour que l'app se connecte à Supabase en local, créer un fichier `.env.local` (ignoré par git) :

```
VITE_SUPABASE_URL=https://nadtvsnudkkubqmsvoen.supabase.co
VITE_SUPABASE_ANON_KEY=<clé publique>
```

Sans ces deux variables, l'app fonctionne en mode local seul (onglet Profil : « Mode local »).
En production, elles viennent des secrets GitHub `SUPABASE_URL` et `SUPABASE_ANON_KEY`
(voir `.github/workflows/deploy.yml`).

```bash
npm test            # migration, records, et moteur de synchro avec un faux serveur (aucun réseau)
```

### Tester les comptes avant de publier

1. Mettre à jour la base (une fois) : relancer `supabase/schema.sql` puis `supabase/tests/rls.sql`
   dans Supabase → SQL Editor.
2. Supabase → Authentication → URL Configuration → ajouter `http://localhost:5173` aux
   *Redirect URLs* (seulement utile si on revient un jour aux liens dans les e-mails).
3. `npm run dev`, ouvrir http://localhost:5173 dans deux navigateurs différents (ou un
   navigateur + une fenêtre privée) : ce sont deux « appareils ». Créer un compte, confirmer
   l'e-mail, se connecter des deux côtés, modifier un jour d'un côté, voir l'autre se mettre à jour.
4. Astuce Gmail : `prenom.nom+test1@gmail.com` arrive dans la même boîte, ce qui permet de créer
   plusieurs comptes de test.
5. Sur téléphone (même Wi-Fi que le PC) : `npm run dev -- --host`, puis ouvrir l'adresse
   « Network » affichée. Les données de test sont séparées de celles de l'app en ligne.

## Architecture

- `src/db.ts` : stockage local IndexedDB (base `sport-tracker-2`)
- `src/store.tsx` : état global + persistance
- `src/cloud.tsx` : connexion (Supabase Auth) + déclenchement de la synchro
- `src/supabase.ts` : client Supabase (URL + clé publique lues dans `VITE_SUPABASE_*`)
- `src/sync/engine.ts` : moteur de synchro (pur, testé) ; `remote.ts` : accès aux tables ;
  `state.ts` : modifications en attente, enregistrées sur l'appareil
- `src/types.ts` : modèle (séances, exercices, jours) ; `src/model.ts` : conversion des anciens
  formats ; `src/migrate.ts` : reprise de la toute première base ; `src/sessions.ts` : affichage
- `src/records.ts` : records par exercice (calculés)
- `src/onboarding.ts` + `src/components/Onboarding.tsx` : accueil de première ouverture (choix des sports)
- `src/components/*` : écrans (Aujourd'hui, Journal, Stats, Séances, Profil). Séances : réglage des séances et des
  exercices ; Profil : compte et données. Un balayage horizontal passe d'un onglet à l'autre
  (`src/App.tsx`, désactivé dans les champs, fenêtres et zones qui défilent horizontalement)
- `vite.config.ts` : configuration PWA (manifest + service worker, mise à jour auto)
- `supabase/schema.sql` : tables, sécurité par ligne, droits, fonctions
- `supabase/tests/rls.sql` : test d'isolation entre utilisateurs
- `supabase/email-templates/` : e-mails avec code (à coller dans Supabase)
- `scripts/test-*.ts` : tests (`npm test`) du moteur de synchro, des records et de la migration

## Déploiement

Chaque `git push` sur `main` déclenche `.github/workflows/deploy.yml` : lint, tests, build,
puis publication sur GitHub Pages. Si le lint ou un test échoue, rien n'est publié (l'ancienne
version reste en ligne). Seule la branche `main` peut déployer.

## Branches et retour arrière

- `main` : version en ligne.
- `feature/comptes` : branche de travail (fusionnée dans `main` au fil de l'eau).
- Tags : `v0.1-cases-simples` (ancienne version), `v0.2-types-de-seance` (version actuelle).
- Les anciennes données locales (base `sport-tracker`) ne sont jamais modifiées par les
  nouvelles versions : on peut revenir à un tag sans perdre de données.
