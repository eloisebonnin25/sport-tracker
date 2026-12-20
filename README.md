# Suivi Sport

PWA (web app installable) pour suivre ses séances de sport : cases à cocher par
catégorie, poids, notes, journal mensuel, stats. Fonctionne hors ligne.

## Développement

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # build de production (dist/)
```

## Architecture

- `src/db.ts` : stockage local IndexedDB (point d'entrée futur d'une synchro cloud)
- `src/store.tsx` : état global + persistance
- `src/components/*` : écrans (Aujourd'hui, Journal, Stats, Réglages)
- `vite.config.ts` : configuration PWA (manifest + service worker, mise à jour auto)

## Déploiement

Chaque `git push` sur `main` déclenche `.github/workflows/deploy.yml`
et publie l'app sur GitHub Pages.
