import { useRef, useState } from 'react'
import { useStore } from '../store'
import type { BackupFile, Category } from '../types'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const EXAMPLE = `{
  "app": "sport-tracker",
  "version": 1,
  "exportedAt": "2027-01-15T18:30:00.000Z",
  "categories": [
    { "id": "dos", "label": "Dos", "color": "#3b82f6" },
    { "id": "yoga", "label": "Yoga", "color": "#84cc16" }
  ],
  "entries": [
    {
      "date": "2027-01-14",
      "done": ["dos", "yoga"],
      "weight": 58.4,
      "note": "1ère traction !"
    }
  ]
}`

/** Vérifie le fichier et renvoie un message d'erreur précis si quelque chose cloche. */
function parseBackup(text: string): BackupFile {
  let data: Partial<BackupFile>
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("Ce fichier n'est pas un JSON valide.")
  }
  if (data?.app !== 'sport-tracker')
    throw new Error(
      'Ce fichier ne vient pas de cette appli (il doit contenir "app": "sport-tracker"). Utilise un fichier créé avec « Exporter ».',
    )
  if (
    !Array.isArray(data.categories) ||
    !data.categories.every(
      (c) =>
        typeof c?.id === 'string' &&
        typeof c?.label === 'string' &&
        typeof c?.color === 'string',
    )
  )
    throw new Error('Liste "categories" invalide (id, label et color attendus).')
  if (!Array.isArray(data.entries)) throw new Error('Liste "entries" manquante.')
  for (const e of data.entries) {
    if (typeof e?.date !== 'string' || !DATE_RE.test(e.date))
      throw new Error(`Date invalide : « ${String(e?.date)} » (format AAAA-MM-JJ).`)
    if (!Array.isArray(e.done) || !e.done.every((x) => typeof x === 'string'))
      throw new Error(`Le jour ${e.date} : "done" doit être une liste d'identifiants.`)
    if (e.weight !== undefined && typeof e.weight !== 'number')
      throw new Error(`Le jour ${e.date} : "weight" doit être un nombre.`)
    if (e.note !== undefined && typeof e.note !== 'string')
      throw new Error(`Le jour ${e.date} : "note" doit être du texte.`)
  }
  return data as BackupFile
}

export function SettingsView() {
  const { categories, setCategories, exportBackup, importBackup, entries } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const notify = (text: string, error = false) => {
    setMessage(text)
    setIsError(error)
  }

  const update = (id: string, patch: Partial<Category>) =>
    setCategories(categories.map((c) => (c.id === id ? { ...c, ...patch } : c)))

  const move = (index: number, delta: number) => {
    const next = [...categories]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    setCategories(next)
  }

  const remove = (c: Category) => {
    const used = Object.values(entries).filter((e) => e.done.includes(c.id)).length
    const warn = used
      ? `« ${c.label} » est utilisée sur ${used} jour(s). Elle disparaîtra de l'affichage. Supprimer ?`
      : `Supprimer « ${c.label} » ?`
    if (confirm(warn)) setCategories(categories.filter((x) => x.id !== c.id))
  }

  const add = () => {
    const id = `cat-${Date.now().toString(36)}`
    setCategories([...categories, { id, label: 'Nouveau', color: '#64748b' }])
  }

  const doExport = () => {
    const blob = new Blob([JSON.stringify(exportBackup(), null, 2)], {
      type: 'application/json',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `suivi-sport-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(a.href)
    notify('Sauvegarde téléchargée.')
  }

  const doImport = async (file: File) => {
    try {
      const data = parseBackup(await file.text())
      if (
        !confirm(
          `Remplacer TOUTES les données actuelles par ce fichier (${data.entries.length} jour(s), ${data.categories.length} catégorie(s)) ?`,
        )
      )
        return
      await importBackup(data)
      notify(`Import terminé : ${data.entries.length} jour(s).`)
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Fichier invalide.', true)
    }
  }

  return (
    <section className="view">
      <header className="view-header">
        <h1>Réglages</h1>
      </header>

      <h2 className="section-title">Catégories</h2>
      <ul className="cat-edit">
        {categories.map((c, i) => (
          <li key={c.id}>
            <input
              type="color"
              value={c.color}
              onChange={(e) => update(c.id, { color: e.target.value })}
              aria-label={`Couleur de ${c.label}`}
            />
            <input
              type="text"
              value={c.label}
              onChange={(e) => update(c.id, { label: e.target.value })}
            />
            <button type="button" onClick={() => move(i, -1)} aria-label="Monter">
              ↑
            </button>
            <button type="button" onClick={() => move(i, 1)} aria-label="Descendre">
              ↓
            </button>
            <button
              type="button"
              className="danger"
              onClick={() => remove(c)}
              aria-label="Supprimer"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="secondary" onClick={add}>
        + Ajouter une catégorie
      </button>

      <h2 className="section-title">Données</h2>
      <p className="hint">
        Tes données sont stockées sur cet appareil et fonctionnent hors ligne. Fais une
        sauvegarde de temps en temps (la synchronisation entre appareils arrivera
        ensuite).
      </p>
      <div className="format-box">
        <strong>Format des fichiers</strong>
        <ul>
          <li>
            <b>Exporter</b> : télécharge un fichier <code>.json</code> nommé{' '}
            <code>suivi-sport-AAAA-MM-JJ.json</code> avec tes catégories et tous tes
            jours.
          </li>
          <li>
            <b>Importer</b> : choisis un fichier <code>.json</code> créé par « Exporter »
            (sur cet appareil ou un autre).
          </li>
          <li>
            <b>Attention</b> : l'import <b>remplace</b> toutes les données actuelles.
            Exporte d'abord si tu veux garder une copie.
          </li>
        </ul>
        <details>
          <summary>Voir la structure du fichier</summary>
          <pre>{EXAMPLE}</pre>
          <ul>
            <li>
              <code>date</code> : AAAA-MM-JJ. <code>done</code> : identifiants des
              catégories cochées (<code>id</code>).
            </li>
            <li>
              <code>weight</code> (nombre, en kg) et <code>note</code> (texte) sont
              facultatifs.
            </li>
          </ul>
        </details>
      </div>
      <div className="row-buttons">
        <button type="button" className="secondary" onClick={doExport}>
          Exporter (.json)
        </button>
        <button type="button" className="secondary" onClick={() => fileRef.current?.click()}>
          Importer
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void doImport(f)
            e.target.value = ''
          }}
        />
      </div>
      {message && <p className={isError ? 'msg-error' : 'hint'}>{message}</p>}
    </section>
  )
}
