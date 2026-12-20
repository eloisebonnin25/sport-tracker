import { useRef, useState } from 'react'
import { useStore } from '../store'
import type { BackupFile, Category } from '../types'

export function SettingsView() {
  const { categories, setCategories, exportBackup, importBackup, entries } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')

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
    setMessage('Sauvegarde téléchargée.')
  }

  const doImport = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as BackupFile
      if (data.app !== 'sport-tracker' || !Array.isArray(data.entries))
        throw new Error('format')
      if (!confirm(`Remplacer les données actuelles par ${data.entries.length} jour(s) ?`))
        return
      await importBackup(data)
      setMessage('Import terminé.')
    } catch {
      setMessage('Fichier invalide.')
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
      {message && <p className="hint">{message}</p>}
    </section>
  )
}
