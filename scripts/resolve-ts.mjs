// Permet à Node de lancer les tests directement sur src/ : les imports y sont écrits
// sans extension (« ./sessions »), comme le veut Vite ; on retente avec « .ts ».
// Utilisé par : node --import ./scripts/resolve-ts.mjs scripts/test-xxx.ts
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (err) {
      if (!specifier.startsWith('.') || /\.[cm]?[jt]sx?$/.test(specifier)) throw err
      return nextResolve(`${specifier}.ts`, context)
    }
  },
})
