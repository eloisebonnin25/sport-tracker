import { createClient } from '@supabase/supabase-js'

/**
 * Client Supabase. L'URL et la clé « publishable / anon » sont publiques par
 * conception (la sécurité repose sur les règles RLS côté serveur, voir
 * supabase/schema.sql). Si elles manquent, l'app fonctionne en mode local seul.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const cloudConfigured = Boolean(url && key)

/**
 * Vrai si la page a été ouverte par un lien « mot de passe oublié ». Les e-mails
 * envoient désormais un code (supabase/email-templates/) ; ceci reste en secours
 * si un modèle d'e-mail contient encore un lien.
 * À lire AVANT la création du client, qui retire les infos de l'adresse.
 */
export const openedFromRecoveryLink =
  typeof location !== 'undefined' && /[#&]type=recovery\b/.test(location.hash)

export const supabase = cloudConfigured
  ? createClient(url as string, key as string, {
      auth: {
        // « implicit » : un éventuel lien d'e-mail fonctionne même s'il s'ouvre
        // dans un autre navigateur que l'app installée (cas fréquent sur iPhone).
        flowType: 'implicit',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null
