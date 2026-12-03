import type { Worker } from 'worker_threads'
import criarWorker from './ouvidoWorker.ts?nodeWorker'
import { join } from 'path'
import { app } from 'electron'

/**
 * Comando de voz: transforma o áudio gravado no renderer em texto.
 * O worker só nasce no primeiro uso do microfone, para não pesar na abertura.
 */
let worker: Worker | null = null
let pronto: Promise<void> | null = null

function iniciar(): Promise<void> {
  if (pronto) return pronto
  pronto = new Promise((resolve, reject) => {
    const w = criarWorker({ workerData: { cache: join(app.getPath('userData'), 'modelos-voz') } })
    worker = w
    const falhar = (motivo: string): void => {
      worker = null
      pronto = null
      void w.terminate()
      reject(new Error(motivo))
    }
    const timeout = setTimeout(() => falhar('O download do modelo de voz demorou demais.'), 600_000)
    w.once('message', (m) => {
      clearTimeout(timeout)
      if (m.pronto) resolve()
      else falhar(m.erro)
    })
    w.once('error', () => falhar('O reconhecimento de voz parou.'))
  })
  return pronto
}

/** true enquanto o modelo ainda não foi carregado (a UI avisa que vai demorar). */
export const ouvidoFrio = (): boolean => worker === null

export async function transcrever(audio: Float32Array): Promise<string> {
  await iniciar()
  const w = worker!
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('A transcrição excedeu 60 segundos.')), 60_000)
    w.once('message', (m: { texto?: string; erro?: string }) => {
      clearTimeout(timer)
      if (m.erro) reject(new Error(m.erro))
      else resolve(m.texto ?? '')
    })
    w.postMessage({ audio })
  })
}
