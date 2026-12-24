# Plan : séances, exercices et journal continu

À exécuter étape par étape (une étape = un chat, une mise en ligne). Chaque étape laisse
l'app utilisable. Commencer un chat par : « lis `docs/plan-exercices.md` et fais l'étape N ».

## Le modèle visé

- **Séances** (existant, `SessionType`) : ce qu'on coche dans la journée (Salle, Running,
  Yoga…). Garde son modèle actuel : simple, distance & durée, détaillée (sous-cases).
- **Exercices** (nouveau) : une bibliothèque, réglable dans Profil.
  `{ id, name, measure, typeIds[], groups[] }`
  - `measure` (ce qu'on note) :
    - `load` : séries × reps × kg (squat, curl…) → record = charge max, puis reps ;
    - `reps` : séries × reps, poids du corps (tractions, pompes) → record = reps max ;
    - `time` : durée (gainage) → record = durée max ;
    - `distance` : distance + durée (sprint, endurance) → records = plus long, meilleure allure.
  - `typeIds` : séances où l'exercice est proposé (Salle, Dos…).
  - `groups` : sous-cases liées (Dos, Bras…) : si « Dos » est coché, ses exercices passent en tête.
- **Perf notée** (remplace `ExerciseLog`) :
  `{ exerciseId, sets: [{ count?, reps?, kg?, min?, km? }] }`
  - une ligne suffit dans le cas simple (3 × 8 × 40 kg) ;
  - « + série différente » ajoute une ligne : 1 × 10, puis 2 × 8 (cas des séries inégales).
- Pré-réglages : l'accueil (`src/onboarding.ts`) crée aussi une bibliothèque de départ
  (exercices de `MUSCLE_TYPES`, plus Sprint et Endurance pour la course).

## Saisie (écran du jour et fenêtre d'édition)

Séance cochée → ses exercices apparaissent en petites cases à cocher (comme les sous-cases),
plus une case « + Créer » (nom + mesure, ajouté à la bibliothèque sans passer par Profil).
Exercice coché → ses champs s'ouvrent dessous, selon sa mesure, avec le record à battre.
Rien à remplir obligatoirement : cocher l'exercice suffit.

## Étapes

1. **Journal continu** (interface seule, sans changer les données). _Fait._
   - Jours (ex-« Liste ») : défilement infini vers le passé et le futur ; le titre et le
     récap du bas suivent le mois affiché (mois majoritaire à l'écran).
   - Mois : glisser vers le haut / le bas (ou molette sur PC) = mois suivant / précédent.
   - Flèches ‹ › retirées ; le titre devient un sélecteur de mois (appui → liste des mois) ;
     la bascule Jours / Mois prend leur place en haut à droite.
   - Nouvel appui sur l'onglet Journal : retour à aujourd'hui (jour au milieu, ou mois en cours).
2. **Bibliothèque d'exercices + synchro**.
   - Type `Exercise`, stockage IndexedDB (clé `exercises` du magasin `meta`, schéma inchangé).
   - Table Supabase `exercises` (comme `session_types` : RLS, `edited_at`, pierres tombales),
     à ajouter dans `supabase/schema.sql` et `supabase/tests/rls.sql`.
   - Moteur de synchro : généraliser l'envoi / réception des types aux exercices + tests.
   - Migration : chaque nom déjà saisi dans une perf devient un exercice `load` ;
     les perfs passent de `name` à `exerciseId` (les anciennes données restent lisibles).
   - Profil → « Exercices » : liste, ajout, renommage, mesure, séances associées.
3. **Nouvelle saisie** (voir « Saisie » ci-dessus), séries inégales comprises.
4. **Records par mesure + progression** : section « Meilleures perfs » de Stats groupée par
   séance ; appui sur un exercice → courbe de progression et historique.
5. **Accueil** : bibliothèque de départ selon les sports choisis.

## Points à trancher avant l'étape 2

- Garder les 3 modèles de séance, ou simplifier (une séance = case + sous-cases + exercices,
  la distance & durée devenant un exercice `distance`) ? Recommandé : garder pour l'instant.
- Records d'endurance au niveau séance (distance & durée) en plus des exercices `distance` ?
