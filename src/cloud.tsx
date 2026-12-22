import type { Session } from '@supabase/supabase-js'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useStore } from './store'
import { cloudConfigured, openedFromRecoveryLink, supabase } from './supabase'
import { applyLink, pendingCount, prepareLink, syncOnce } from './sync/engine'
import { createRemote } from './sync/remote'
import { subscribeLocalChange, subscribeState, syncStatePort } from './sync/state'
import type { LinkPlan, SyncContext } from './sync/types'

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error'

interface Cloud {
  /** Faux si l'app a été construite sans les clés Supabase (mode local seul). */
  configured: boolean
  authReady: boolean
  user: { id: string; email: string } | null
  /** Arrivé par le lien « mot de passe oublié » : demander un nouveau mot de passe. */
  recovery: boolean
  status: SyncStatus
  error?: string
  lastSyncAt?: number
  /** Nombre de modifications pas encore envoyées. */
  pending: number
  /** Données des deux côtés : attend la confirmation de l'utilisateur. */
  linkPlan: LinkPlan | null
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (email: string, password: string) => Promise<string | null>
  resetPassword: (email: string) => Promise<string | null>
  /** Code à 6 chiffres reçu par e-mail après l'inscription. */
  confirmSignupCode: (email: string, code: string) => Promise<string | null>
  resendSignupCode: (email: string) => Promise<string | null>
  /** Code reçu après « mot de passe oublié » : ouvre le choix d'un nouveau mot de passe. */
  confirmRecoveryCode: (email: string, code: string) => Promise<string | null>
  setNewPassword: (password: string) => Promise<string | null>
  signOut: (wipeDevice: boolean) => Promise<void>
  deleteAccount: () => Promise<string | null>
  syncNow: () => Promise<void>
  confirmLink: () => Promise<void>
  cancelLink: () => Promise<void>
}

const Ctx = createContext<Cloud | null>(null)

const POLL_MS = 120_000
const SEND_DELAY_MS = 1500

/** Erreur due à l'absence de réseau (pas un vrai problème). */
function isNetworkError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e)
  return (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(msg)
  )
}

export const NOT_CONFIRMED = 'Adresse e-mail pas encore confirmée : entre le code reçu par e-mail.'

/** Messages d'erreur de Supabase, en français. */
function frError(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e)
  const m = message.toLowerCase()
  if (isNetworkError(e)) return 'Pas de connexion internet.'
  if (m.includes('invalid login credentials')) return 'E-mail ou mot de passe incorrect.'
  if (m.includes('email not confirmed')) return NOT_CONFIRMED
  if (m.includes('token has expired') || m.includes('otp') || m.includes('invalid token'))
    return 'Code incorrect ou expiré.'
  if (m.includes('already registered')) return 'Un compte existe déjà avec cette adresse.'
  if (m.includes('should be at least') || m.includes('weak'))
    return 'Mot de passe trop court ou trop faible (8 caractères minimum).'
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes'))
    return 'Trop de tentatives ou d’e-mails envoyés : réessaie dans quelques minutes.'
  if (m.includes('different from the old'))
    return 'Le nouveau mot de passe doit être différent de l’ancien.'
  if (m.includes('invalid email') || m.includes('unable to validate email'))
    return 'Adresse e-mail invalide.'
  return message
}

export function CloudProvider({ children }: { children: ReactNode }) {
  const { ready, readLocal, applyRemote, resetLocal } = useStore()

  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(!cloudConfigured)
  const [recovery, setRecovery] = useState(openedFromRecoveryLink)
  const [status, setStatus] = useState<SyncStatus>('idle')
  const [error, setError] = useState<string>()
  const [lastSyncAt, setLastSyncAt] = useState<number>()
  const [pending, setPending] = useState(() => pendingCount(syncStatePort.get()))
  const [linkPlan, setLinkPlan] = useState<LinkPlan | null>(null)

  const userId = session?.user.id
  const email = session?.user.email ?? ''

  /* ---- Connexion ---- */
  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      if (event === 'SIGNED_OUT') setRecovery(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => subscribeState(() => setPending(pendingCount(syncStatePort.get()))), [])

  /* ---- Synchronisation ---- */
  const syncCtx = useMemo<SyncContext | null>(
    () =>
      supabase && userId
        ? {
            remote: createRemote(supabase, userId),
            local: { read: readLocal, apply: applyRemote },
            state: syncStatePort,
            now: () => Date.now(),
          }
        : null,
    [userId, readLocal, applyRemote],
  )

  const running = useRef(false)
  const again = useRef(false)

  const fail = useCallback((e: unknown) => {
    if (isNetworkError(e)) {
      setStatus('offline')
      setError(undefined)
    } else {
      setStatus('error')
      setError(frError(e))
    }
  }, [])

  const runSync = useCallback(async () => {
    if (!syncCtx || !userId || !ready) return
    if (syncStatePort.get().userId !== userId) return // appareil pas (encore) associé
    if (running.current) {
      again.current = true
      return
    }
    running.current = true
    setStatus('syncing')
    try {
      do {
        again.current = false
        await syncOnce(syncCtx)
      } while (again.current)
      setStatus('idle')
      setError(undefined)
      setLastSyncAt(Date.now())
    } catch (e) {
      fail(e)
    } finally {
      running.current = false
    }
  }, [syncCtx, userId, ready, fail])

  // Association de l'appareil au compte, à la première connexion.
  useEffect(() => {
    if (!syncCtx || !userId || !ready || recovery) return
    let cancelled = false
    void (async () => {
      if (syncStatePort.get().userId === userId) {
        await runSync()
        return
      }
      setStatus('syncing')
      try {
        const plan = await prepareLink(syncCtx)
        if (cancelled) return
        // Données restées là par un AUTRE compte : toujours demander avant de les rattacher.
        const previous = syncStatePort.get().userId
        const fromOtherAccount = previous !== undefined && previous !== userId
        if (plan.needsConfirm || (fromOtherAccount && plan.localCount > 0)) {
          setLinkPlan({ ...plan, needsConfirm: true, fromOtherAccount })
          setStatus('idle')
          return
        }
        await applyLink(syncCtx, plan, userId)
        await runSync()
      } catch (e) {
        if (!cancelled) fail(e)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [syncCtx, userId, ready, recovery, runSync, fail])

  // Déclencheurs : modification locale, retour dans l'app, retour du réseau, minuteur.
  useEffect(() => {
    let timer: number | undefined
    const trigger = () => void runSync()
    const onVisible = () => document.visibilityState === 'visible' && trigger()
    const unsubscribe = subscribeLocalChange(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(trigger, SEND_DELAY_MS)
    })
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') trigger()
    }, POLL_MS)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', trigger)
    return () => {
      unsubscribe()
      window.clearTimeout(timer)
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', trigger)
    }
  }, [runSync])

  /* ---- Actions ---- */
  const signIn = useCallback<Cloud['signIn']>(async (mail, password) => {
    if (!supabase) return 'Comptes indisponibles dans cette version.'
    const { error: err } = await supabase.auth.signInWithPassword({
      email: mail.trim(),
      password,
    })
    return err ? frError(err) : null
  }, [])

  const signUp = useCallback<Cloud['signUp']>(async (mail, password) => {
    if (!supabase) return 'Comptes indisponibles dans cette version.'
    const { error: err } = await supabase.auth.signUp({ email: mail.trim(), password })
    // Succès (ou adresse déjà connue : Supabase répond pareil, volontairement).
    return err ? frError(err) : null
  }, [])

  const resetPassword = useCallback<Cloud['resetPassword']>(async (mail) => {
    if (!supabase) return 'Comptes indisponibles dans cette version.'
    const { error: err } = await supabase.auth.resetPasswordForEmail(mail.trim(), {
      redirectTo: location.origin + location.pathname,
    })
    return err ? frError(err) : null
  }, [])

  const confirmSignupCode = useCallback<Cloud['confirmSignupCode']>(async (mail, code) => {
    if (!supabase) return 'Comptes indisponibles dans cette version.'
    const email = mail.trim()
    const token = code.replace(/\s/g, '')
    let { error: err } = await supabase.auth.verifyOtp({ email, token, type: 'signup' })
    // Selon la version du serveur, le code d'inscription est aussi accepté en type « email ».
    if (err) ({ error: err } = await supabase.auth.verifyOtp({ email, token, type: 'email' }))
    return err ? frError(err) : null
  }, [])

  const resendSignupCode = useCallback<Cloud['resendSignupCode']>(async (mail) => {
    if (!supabase) return 'Comptes indisponibles dans cette version.'
    const { error: err } = await supabase.auth.resend({ type: 'signup', email: mail.trim() })
    return err ? frError(err) : null
  }, [])

  const confirmRecoveryCode = useCallback<Cloud['confirmRecoveryCode']>(async (mail, code) => {
    if (!supabase) return 'Comptes indisponibles dans cette version.'
    const { error: err } = await supabase.auth.verifyOtp({
      email: mail.trim(),
      token: code.replace(/\s/g, ''),
      type: 'recovery',
    })
    if (err) return frError(err)
    setRecovery(true)
    return null
  }, [])

  const setNewPassword = useCallback<Cloud['setNewPassword']>(async (password) => {
    if (!supabase) return 'Comptes indisponibles dans cette version.'
    const { error: err } = await supabase.auth.updateUser({ password })
    if (err) return frError(err)
    setRecovery(false)
    return null
  }, [])

  const signOut = useCallback<Cloud['signOut']>(
    async (wipeDevice) => {
      if (!supabase) return
      if (wipeDevice) {
        await runSync() // dernière tentative d'envoi
        const left = pendingCount(syncStatePort.get())
        if (
          left > 0 &&
          !confirm(
            `${left} modification(s) n'ont pas pu être envoyées au compte et seront perdues. Continuer ?`,
          )
        )
          return
      }
      // « local » : déconnecte seulement cet appareil, pas les autres.
      await supabase.auth.signOut({ scope: 'local' })
      if (wipeDevice) await resetLocal()
      setLinkPlan(null)
      setStatus('idle')
      setError(undefined)
      setLastSyncAt(undefined)
    },
    [runSync, resetLocal],
  )

  const deleteAccount = useCallback<Cloud['deleteAccount']>(async () => {
    if (!supabase) return 'Comptes indisponibles dans cette version.'
    const { error: err } = await supabase.rpc('delete_my_account')
    if (err) return frError(err)
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
    // Les données de cet appareil sont conservées, mais ne sont plus liées à un compte.
    syncStatePort.update((s) => {
      s.userId = undefined
      s.entriesCursor = undefined
      s.pending = {}
      s.typeIds = undefined
      delete s.typesPendingAt
    })
    setLinkPlan(null)
    setStatus('idle')
    setLastSyncAt(undefined)
    return null
  }, [])

  const confirmLink = useCallback(async () => {
    if (!syncCtx || !userId || !linkPlan) return
    setStatus('syncing')
    try {
      await applyLink(syncCtx, linkPlan, userId)
      setLinkPlan(null)
      await runSync()
    } catch (e) {
      fail(e)
    }
  }, [syncCtx, userId, linkPlan, runSync, fail])

  const cancelLink = useCallback(async () => {
    setLinkPlan(null)
    await signOut(false) // les données de l'appareil ne sont pas touchées
  }, [signOut])

  const value = useMemo<Cloud>(
    () => ({
      configured: cloudConfigured,
      authReady,
      user: userId ? { id: userId, email } : null,
      recovery,
      status,
      error,
      lastSyncAt,
      pending,
      linkPlan,
      signIn,
      signUp,
      resetPassword,
      confirmSignupCode,
      resendSignupCode,
      confirmRecoveryCode,
      setNewPassword,
      signOut,
      deleteAccount,
      syncNow: runSync,
      confirmLink,
      cancelLink,
    }),
    [
      authReady,
      userId,
      email,
      recovery,
      status,
      error,
      lastSyncAt,
      pending,
      linkPlan,
      signIn,
      signUp,
      resetPassword,
      confirmSignupCode,
      resendSignupCode,
      confirmRecoveryCode,
      setNewPassword,
      signOut,
      deleteAccount,
      runSync,
      confirmLink,
      cancelLink,
    ],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCloud(): Cloud {
  const c = useContext(Ctx)
  if (!c) throw new Error('useCloud doit être utilisé dans <CloudProvider>')
  return c
}
