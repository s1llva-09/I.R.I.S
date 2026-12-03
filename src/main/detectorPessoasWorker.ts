import { parentPort, workerData } from 'worker_threads'
import type { ObjectDetectionPipeline } from '@huggingface/transformers'
import { CATEGORIA_DO_ROTULO } from '../shared/vigilancia'

// D-FINE small (Apache-2.0) no lugar do YOLOS tiny: mesmos 9/9 acertos, ~10x mais rápido.
// fp32 de propósito: em q8 os scores achatam em ~0,53 (testes/comparar-detectores.cjs).
const MODELO_DETECTOR = 'onnx-community/dfine_s_coco-ONNX'

let detector: ObjectDetectionPipeline
async function iniciar(): Promise<void> {
  const { pipeline, env, RawImage } = await import('@huggingface/transformers')
  env.cacheDir = workerData.cache
  detector = await pipeline('object-detection', MODELO_DETECTOR, { dtype: 'fp32', device: 'cpu' })
  parentPort!.on('message', async ({ id, jpeg, confianca }) => {
    try {
      const imagem = await RawImage.fromBlob(
        new Blob([Buffer.from(jpeg, 'base64')], { type: 'image/jpeg' })
      )
      const saida = await detector(imagem, { threshold: confianca, percentage: true })
      const limitar = (n: number): number => Math.max(0, Math.min(1, n))
      const pessoas = saida
        .filter((p) => p.label in CATEGORIA_DO_ROTULO)
        .map((p) => ({
          ...p,
          categoria: CATEGORIA_DO_ROTULO[p.label],
          box: {
            xmin: limitar(p.box.xmin),
            ymin: limitar(p.box.ymin),
            xmax: limitar(p.box.xmax),
            ymax: limitar(p.box.ymax)
          }
        }))
        .filter((p) => p.box.xmax > p.box.xmin && p.box.ymax > p.box.ymin)
      parentPort!.postMessage({ id, pessoas })
    } catch {
      parentPort!.postMessage({ id, erro: 'Não foi possível analisar esta imagem.' })
    }
  })
  parentPort!.postMessage({ pronto: true })
}
void iniciar().catch(() =>
  parentPort!.postMessage({
    erro: 'Falha ao carregar o detector. Confira a internet no primeiro download e tente novamente.'
  })
)
