# Mise en place de Supabase (comptes + base + API)

Tout est gratuit. Compte à prévoir : ~20 minutes.

> ⚠️ Règle d'or : ne partage **jamais** (chat, GitHub, capture d'écran) le **mot de
> passe de la base** ni la clé **`service_role`**. Seules l'**URL du projet** et la
> clé **`anon` / `publishable`** peuvent être communiquées : elles sont publiques par
> conception, la sécurité repose sur les règles « par ligne » (RLS).

## 1. Créer le projet

1. Va sur https://supabase.com → **Sign in with GitHub**.
2. **New project** :
   - Name : `sport-tracker`
   - Database password : génère-en un long et **range-le dans ton gestionnaire de
     mots de passe** (tu n'en auras presque jamais besoin, mais il est irrécupérable).
   - Region : **Europe** (Frankfurt ou Paris).
   - Plan : **Free**.
3. Attends 1 à 2 minutes que le projet démarre.

## 2. Créer les tables et la sécurité

1. Menu **SQL Editor** → **New query**.
2. Colle le contenu de `supabase/schema.sql` → **Run**. Message attendu : *Success*.
3. Menu **Table Editor** : tu dois voir `entries` et `session_types`, chacune avec la
   mention **RLS enabled**.
4. **Test de sécurité** : nouvelle requête avec le contenu de `supabase/tests/rls.sql`
   → **Run**. Attendu : le message `OK : isolation vérifiée`.
   S'il affiche `FAIL`, ne va pas plus loin et préviens-moi.
5. **Mise à jour** : `schema.sql` évolue (ex. colonne `edited_at` pour la règle « la
   modification la plus récente gagne »). Après chaque `git pull` qui le modifie, relance
   `schema.sql` puis `rls.sql` : c'est sans danger et sans perte de données.

## 3. Connexion par e-mail

**Authentication → Sign In / Providers → Email** :
- Email : activé.
- **Confirm email** : activé (pour les vrais utilisateurs).
- Longueur minimale du mot de passe : 8 ou plus.

**Authentication → URL Configuration** :
- Site URL : `https://eloisebonnin25.github.io/sport-tracker/`
- Redirect URLs : la même adresse. Pour tester en local, ajoute aussi
  `http://localhost:5173` (sans risque : ce lien ne fonctionne que sur ton PC).

### Envoi des e-mails (confirmation d'inscription, mot de passe oublié)

L'envoi intégré à Supabase est très limité en offre gratuite. Il faut brancher un
service d'envoi gratuit (SMTP). Exemple : **Brevo** (offre gratuite, ~300 e-mails/jour) :

1. Crée un compte sur https://www.brevo.com et valide une **adresse expéditeur**.
2. Dans Brevo : **SMTP & API → SMTP** → crée une clé SMTP.
3. Dans Supabase : **Authentication → Notifications → Emails → SMTP Settings** → active
   *Custom SMTP* et renseigne l'hôte, le port, l'identifiant et la clé fournis par
   Brevo, plus l'adresse expéditeur validée.

*(Les limites et réglages exacts changent : suis les indications affichées sur les
deux sites.)*

### Modèles d'e-mail : un code, pas de lien

Brevo réécrit les liens des e-mails pour compter les clics (adresses `…sendibt2.com`),
et Safari sur iPhone ne les suit pas. L'app utilise donc des **codes** à taper dans
l'onglet Profil. Dans **Authentication → Emails** (section *Notifications*) :

| Modèle | Objet | Contenu à coller |
|---|---|---|
| **Confirm signup** | `Ton code de confirmation – Suivi Sport` | `supabase/email-templates/confirm-signup.html` |
| **Reset password** | `Ton code pour changer de mot de passe – Suivi Sport` | `supabase/email-templates/reset-password.html` |

Le code doit apparaître grâce à `{{ .Token }}` (ne pas utiliser `{{ .ConfirmationURL }}`).

> Pour tester seule au début, tu peux désactiver temporairement **Confirm email**.
> **Réactive-le avant d'inviter qui que ce soit**, sinon n'importe qui pourrait créer
> un compte avec l'adresse e-mail d'une autre personne.

## 4. Récupérer les deux valeurs publiques

**Project Settings → API** (ou *API Keys*) :
- **Project URL** : `https://xxxxxxxx.supabase.co`
- Clé **`anon`** (parfois appelée *publishable*) : longue chaîne.

➡️ Envoie-moi **ces deux valeurs uniquement**.

## 5. Garder le projet éveillé (GitHub)

Sur GitHub : dépôt `sport-tracker` → **Settings → Secrets and variables → Actions →
New repository secret**, deux secrets :

| Nom | Valeur |
|---|---|
| `SUPABASE_URL` | l'URL du projet |
| `SUPABASE_ANON_KEY` | la clé `anon` |

La tâche `.github/workflows/keepalive.yml` contacte alors la base tous les 3 jours pour
éviter la mise en pause du projet gratuit (7 jours sans activité).

## Où voir et gérer ta base

- **Table Editor** : lire, modifier, supprimer des lignes à la main.
- **SQL Editor** : requêtes libres.
- **Authentication → Users** : liste des comptes (suppression, réinitialisation).
- **API Docs** : documentation générée automatiquement de l'API REST.

## À savoir

- Pas de sauvegarde automatique en offre gratuite. N'automatise pas de sauvegarde
  dans ce dépôt public : les fichiers produits par GitHub Actions sont téléchargeables
  par tout le monde. En attendant, utilise le bouton **Exporter** de l'app.
- Les données de poids sont des données personnelles : serveur en Europe, suppression
  de compte possible (`delete_my_account`), et prévenir les utilisateurs de l'usage.
