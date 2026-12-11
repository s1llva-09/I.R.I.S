import { app } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'

/**
 * Onde o transformers.js procura (e baixa) os modelos de voz e de pessoas.
 * O instalador leva uma cópia em resources/modelos (electron-builder.yml), então
 * num PC limpo e sem internet a voz funciona de primeira; fora do instalador
 * (dev) ou sem a cópia, cai na pasta do usuário e baixa no primeiro uso.
 */
export function cacheDeModelos(nome: 'modelos-voz' | 'modelos-pessoas' | 'modelos-memoria'): string {
  const embarcado = join(process.resourcesPath, 'modelos', nome)
  return app.isPackaged && existsSync(embarcado) ? embarcado : join(app.getPath('userData'), nome)
}
