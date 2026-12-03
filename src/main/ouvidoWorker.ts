import { parentPort, workerData } from 'worker_threads'
import type { AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'

// Whisper local: o áudio do microfone nunca sai do PC (mesma regra dos rostos).
let ouvido: AutomaticSpeechRecognitionPipeline
async function iniciar(): Promise<void> {
  const { pipeline, env } = await import('@huggingface/transformers')
  env.cacheDir = workerData.cache
  // ponytail: whisper-small q8 (~250 MB, 1º uso baixa). Se o PT errar demais, trocar por whisper-medium.
  ouvido = await pipeline('automatic-speech-recognition', 'Xenova/whisper-small', {
    dtype: 'q8',
    device: 'cpu'
  })
  parentPort!.on('message', async ({ audio }: { audio: Float32Array }) => {
    try {
      const saida = await ouvido(audio, { language: 'portuguese', task: 'transcribe' })
      const texto = (Array.isArray(saida) ? saida[0] : saida).text.trim()
      parentPort!.postMessage({ texto })
    } catch {
      parentPort!.postMessage({ erro: 'Não consegui entender o áudio.' })
    }
  })
  parentPort!.postMessage({ pronto: true })
}
void iniciar().catch(() =>
  parentPort!.postMessage({
    erro: 'Falha ao carregar o reconhecimento de voz. O primeiro uso precisa de internet para baixar o modelo.'
  })
)
