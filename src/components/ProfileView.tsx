import { useState, type FormEvent } from 'react'
import { NOT_CONFIRMED, useCloud, type SyncStatus } from '../cloud'
import { PageHeader } from './PageHeader'
import { SettingsSections } from './SettingsSections'
import { Sheet } from './Sheet'

const SOON = [
  { icon: '🏃', title: 'Records d’endurance', text: 'Plus longue sortie, meilleure allure' },
  { icon: '🎯', title: 'Objectifs', text: 'Séances par semaine, poids cible' },
  { icon: '📋', title: 'Séances types', text: 'Programmes pré-enregistrés' },
  { icon: '👥', title: 'Amis', text: 'Comparer et s’encourager' },
]

const MIN_PASSWORD = 8

function ago(ms: number) {
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 45) return 'à l’instant'
  const m = Math.round(s / 60)
  if (m < 60) return `il y a ${m} min`
  const h = Math.round(m / 60)
  return h < 24 ? `il y a ${h} h` : `il y a ${Math.round(h / 24)} j`
}

function statusLabel(status: SyncStatus, pending: number, lastSyncAt?: number) {
  if (status === 'syncing') return 'Synchronisation…'
  if (status === 'offline')
    return pending
      ? `Hors connexion · ${pending} modification(s) en attente`
      : 'Hors connexion · tout est enregistré sur cet appareil'
  if (status === 'error') return 'Synchronisation impossible'
  if (pending) return `${pending} modification(s) en attente d’envoi`
  return lastSyncAt ? `Synchronisé ${ago(lastSyncAt)}` : 'Connecté'
}

/**
 * signin / signup : formulaire e-mail + mot de passe.
 * confirm : code reçu après l'inscription. reset → resetCode : mot de passe oublié.
 * (Codes plutôt que liens : les liens des e-mails passent par le suivi de clics de
 * Brevo, que Safari sur iPhone ne suit pas, et s'ouvriraient hors de l'app installée.)
 */
type Mode = 'signin' | 'signup' | 'confirm' | 'reset' | 'resetCode'

const MIN_CODE = 6

const SUBMIT_LABEL: Record<Mode, string> = {
  signin: 'Se connecter',
  signup: 'Créer mon compte',
  confirm: 'Valider le code',
  reset: 'Recevoir un code',
  resetCode: 'Valider le code',
}

/** Connexion, création de compte (avec code de confirmation), mot de passe oublié. */
function AuthForm() {
  const { signIn, signUp, resetPassword, confirmSignupCode, resendSignupCode, confirmRecoveryCode } =
    useCloud()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  const switchMode = (next: Mode, message = '') => {
    setMode(next)
    setError('')
    setInfo(message)
    setCode('')
  }

  const needsPassword = mode === 'signin' || mode === 'signup'
  const needsCode = mode === 'confirm' || mode === 'resetCode'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (needsPassword && password.length < MIN_PASSWORD) {
      setError(`Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères.`)
      return
    }
    if (needsCode && code.replace(/\s/g, '').length < MIN_CODE) {
      setError('Entre le code reçu par e-mail.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'signin') {
        const err = await signIn(email, password)
        if (err === NOT_CONFIRMED)
          switchMode('confirm', 'Ton adresse n’est pas encore confirmée : entre le code reçu par e-mail, ou demande-en un nouveau.')
        else if (err) setError(err)
      } else if (mode === 'signup') {
        const err = await signUp(email, password)
        if (err) setError(err)
        else
          switchMode(
            'confirm',
            `Un code vient d’être envoyé à ${email.trim()} (pense aux courriers indésirables). Si cette adresse a déjà un compte, connecte-toi plutôt.`,
          )
      } else if (mode === 'confirm') {
        const err = await confirmSignupCode(email, code)
        // En cas de succès, le code connecte directement (le formulaire disparaît).
        if (err) setError(err)
        else switchMode('signin', 'Adresse confirmée ✓ Tu peux te connecter.')
      } else if (mode === 'reset') {
        const err = await resetPassword(email)
        if (err) setError(err)
        else
          switchMode(
            'resetCode',
            `Si un compte existe pour ${email.trim()}, un code vient d’être envoyé (pense aux courriers indésirables).`,
          )
      } else {
        const err = await confirmRecoveryCode(email, code)
        if (err) setError(err)
      }
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    setError('')
    setBusy(true)
    const err = mode === 'confirm' ? await resendSignupCode(email) : await resetPassword(email)
    setBusy(false)
    if (err) setError(err)
    else setInfo('Nouveau code envoyé.')
  }

  return (
    <form className="auth-form" onSubmit={(e) => void submit(e)}>
      {mode === 'confirm' ? (
        <strong>Confirme ton adresse</strong>
      ) : mode === 'reset' || mode === 'resetCode' ? (
        <strong>Mot de passe oublié</strong>
      ) : (
        <div className="seg" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={mode === 'signin' ? 'on' : ''}
            onClick={() => switchMode('signin')}
          >
            Connexion
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={mode === 'signup' ? 'on' : ''}
            onClick={() => switchMode('signup')}
          >
            Créer un compte
          </button>
        </div>
      )}

      {info && <p className="msg-info">{info}</p>}

      <label className="field">
        <span>Adresse e-mail</span>
        <input
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          required
          readOnly={needsCode}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      {needsCode && (
        <label className="field">
          <span>Code reçu par e-mail</span>
          <input
            className="code-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={12}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      )}
      {needsPassword && (
        <label className="field">
          <span>Mot de passe ({MIN_PASSWORD} caractères minimum)</span>
          <input
            type="password"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      )}

      {error && <p className="msg-error">{error}</p>}

      <button type="submit" className="primary wide" disabled={busy}>
        {busy ? '…' : SUBMIT_LABEL[mode]}
      </button>

      {mode === 'signin' && (
        <button type="button" className="link" onClick={() => switchMode('reset')}>
          Mot de passe oublié ?
        </button>
      )}
      {needsCode && (
        <button type="button" className="link" disabled={busy} onClick={() => void resend()}>
          Renvoyer un code
        </button>
      )}
      {!needsPassword && (
        <button type="button" className="link" onClick={() => switchMode('signin')}>
          ← Retour à la connexion
        </button>
      )}
    </form>
  )
}

/** Après le code (ou le lien) « mot de passe oublié ». */
function RecoveryForm() {
  const { setNewPassword } = useCloud()
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) {
      setError(`Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères.`)
      return
    }
    setBusy(true)
    const err = await setNewPassword(password)
    setBusy(false)
    if (err) setError(err)
  }

  return (
    <form className="auth-form" onSubmit={(e) => void submit(e)}>
      <strong>Choisis un nouveau mot de passe</strong>
      <label className="field">
        <span>Nouveau mot de passe ({MIN_PASSWORD} caractères minimum)</span>
        <input
          type="password"
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {error && <p className="msg-error">{error}</p>}
      <button type="submit" className="primary wide" disabled={busy}>
        {busy ? '…' : 'Enregistrer'}
      </button>
    </form>
  )
}

function SignOutSheet({ onClose }: { onClose: () => void }) {
  const { signOut, pending } = useCloud()
  const [busy, setBusy] = useState(false)

  const go = async (wipe: boolean) => {
    setBusy(true)
    await signOut(wipe)
    setBusy(false)
    onClose()
  }

  return (
    <Sheet title="Se déconnecter" onClose={onClose} closeLabel="Annuler">
      <p className="hint sheet-intro">
        Tes données restent dans ton compte : tu les retrouveras en te reconnectant.
        {pending > 0 &&
          ` Attention : ${pending} modification(s) ne sont pas encore envoyées.`}
      </p>
      <div className="sheet-actions">
        <button type="button" className="primary wide" disabled={busy} onClick={() => void go(false)}>
          Me déconnecter
        </button>
        <p className="hint">Les données restent visibles sur cet appareil.</p>
        <button type="button" className="secondary danger wide" disabled={busy} onClick={() => void go(true)}>
          Me déconnecter et effacer cet appareil
        </button>
        <p className="hint">Utile sur un appareil partagé. Rien n’est supprimé du compte.</p>
      </div>
    </Sheet>
  )
}

/** Page « Profil » : compte, synchronisation, types de séance, données, idées à venir. */
export function ProfileView() {
  const cloud = useCloud()
  const [signingOut, setSigningOut] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  const deleteAccount = async () => {
    if (
      !confirm(
        'Supprimer définitivement ton compte et toutes tes données en ligne ? Les données de cet appareil sont conservées.',
      )
    )
      return
    if (!confirm('Dernière confirmation : cette action est irréversible.')) return
    const err = await cloud.deleteAccount()
    setDeleteError(err ?? '')
  }

  let body
  if (!cloud.configured) {
    body = (
      <div className="profile-card">
        <div className="avatar" aria-hidden="true">
          👤
        </div>
        <div>
          <strong>Mode local</strong>
          <span>Les comptes ne sont pas disponibles dans cette version : les données restent sur cet appareil.</span>
        </div>
      </div>
    )
  } else if (!cloud.authReady) {
    body = <p className="hint">Chargement…</p>
  } else if (cloud.recovery) {
    body = <RecoveryForm />
  } else if (cloud.user) {
    const initial = cloud.user.email.charAt(0).toUpperCase() || '👤'
    body = (
      <>
        <div className="profile-card">
          <div className="avatar" aria-hidden="true">
            {initial}
          </div>
          <div>
            <strong>{cloud.user.email}</strong>
            <span className={`sync-status ${cloud.status}`}>
              {statusLabel(cloud.status, cloud.pending, cloud.lastSyncAt)}
            </span>
          </div>
        </div>
        {cloud.status === 'error' && cloud.error && <p className="msg-error">{cloud.error}</p>}
        <p className="hint">
          Tes données sont aussi enregistrées sur cet appareil : l’app marche hors connexion et
          se synchronise dès que possible.
        </p>
        <div className="row-buttons">
          <button
            type="button"
            className="secondary"
            disabled={cloud.status === 'syncing'}
            onClick={() => void cloud.syncNow()}
          >
            Synchroniser maintenant
          </button>
          <button type="button" className="secondary" onClick={() => setSigningOut(true)}>
            Se déconnecter
          </button>
        </div>
      </>
    )
  } else {
    body = (
      <>
        <div className="profile-card">
          <div className="avatar" aria-hidden="true">
            👤
          </div>
          <div>
            <strong>Sans compte</strong>
            <span>
              Tes données sont uniquement sur cet appareil. Connecte-toi pour les retrouver sur
              tous tes appareils.
            </span>
          </div>
        </div>
        <AuthForm />
      </>
    )
  }

  return (
    <section className="view">
      <PageHeader eyebrow="Profil" title="Compte et réglages" />
      {body}
      {signingOut && <SignOutSheet onClose={() => setSigningOut(false)} />}

      <SettingsSections />

      {cloud.user && !cloud.recovery && (
        <>
          <h2 className="section-title">Zone sensible</h2>
          <p className="hint">
            Supprime ton compte et tout ce qui est enregistré en ligne. Les données de cet
            appareil sont conservées.
          </p>
          <button type="button" className="secondary danger" onClick={() => void deleteAccount()}>
            Supprimer mon compte
          </button>
          {deleteError && <p className="msg-error">{deleteError}</p>}
        </>
      )}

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
