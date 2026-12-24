# Plan : séances, exercices et journal continu

À exécuter étape par étape (une étape = un chat, une mise en ligne). Chaque étape laisse
l'app utilisable. Commencer un chat par : « lis `docs/plan-exercices.md` et fais l'étape N ».

## Le modèle (en place depuis l'étape 2)

Deux niveaux seulement : **Séance > Exercices** (détail dans le README, « Modèle de données »).

- **Séance** (`SessionType`) : ce qu'on coche dans la journée (Dos, Running, Yoga…).
  `{ id, label, color, kind: 'simple' | 'exercises', exerciseIds? }`. Plus de séance « Salle
  de sport » avec sous-cases : on coche « Dos », « Bras »… qui contiennent leurs exercices.
- **Exercice** (`Exercise`) : bibliothèque réglable dans Profil, un exercice peut servir dans
  plusieurs séances. `{ id, name, kind: 'strength' | 'endurance' }`.
  - `strength` (musculation) : séries × reps × charge ;
  - `endurance` : distance et durée.
- **Perf notée** (dans le jour) : `sessions[typeId].exercises[exerciseId]` =
  `{ sets?: [{ count?, reps?, kg? }], distanceKm?, durationMin? }`.
  Une ligne suffit dans le cas simple (3 × 8 × 40 kg) ; « + Série différente » en ajoute une.
- **Records** calculés (jamais stockés) : charge max (puis reps : tractions), reps max,
  distance, durée, vitesse.

## Étapes

1. **Journal continu** (interface seule, sans changer les données). _Fait._
   - Jours (ex-« Liste ») : défilement infini vers le passé et le futur ; le titre et le
     récap du bas suivent le mois affiché (mois majoritaire à l'écran).
   - Mois : glisser vers le haut / le bas (ou molette sur PC) = mois suivant / précédent.
   - Flèches ‹ › retirées ; le titre devient un sélecteur de mois (appui → liste des mois) ;
     la bascule Jours / Mois prend leur place en haut à droite.
   - Nouvel appui sur l'onglet Journal : retour à aujourd'hui (jour au milieu, ou mois en cours).
2. **Modèle Séance > Exercices + synchro**. _Fait._
   - Bibliothèque d'exercices (IndexedDB : clé `exercises` du magasin `meta`), table
     Supabase `exercises` (RLS, `edited_at`, pierres tombales), colonne
     `session_types.exercise_ids`.
   - Moteur de synchro généralisé aux exercices, tests (`scripts/test-*.ts`).
   - Migration à la lecture (`src/model.ts`) : séance « distance & durée » → séance avec un
     exercice d'endurance du même nom ; sous-cases et perfs notées → exercices de musculation.
   - Profil → « Séances » (type, exercices proposés et leur ordre) et « Exercices ».
3. **Nouvelle saisie**, séries inégales comprises. _Fait (avec l'étape 2)._
   Séance cochée → ses exercices en petites cases, plus « + Exercice » (nom existant ou
   nouveau, ajouté à la bibliothèque et à la séance). Exercice coché → ses champs, avec le
   record à battre.
4. **Records + progression**. _En partie._
   - Fait : Stats → « Performances », par exercice (musculation, endurance).
   - Reste : appui sur un exercice → courbe de progression et historique de ses perfs.
5. **Accueil** : séances et exercices de départ selon les sports choisis. _Fait._

## Pistes pour la suite

- Mesure « durée seule » (gainage) : aujourd'hui, un exercice d'endurance sans distance.
- Détail série par série (chaque série avec ses reps et sa charge) : déjà possible avec
  « + Série différente » (une ligne = 1 série).
