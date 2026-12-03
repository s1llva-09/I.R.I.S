// node testes/comparar-detectores.cjs  →  testes/resultados/detectores_<momento>.json
// Compara detectores locais nas MESMAS imagens públicas, com gabarito contado à mão.
// Não é mAP do COCO: é a régua pequena e reproduzível do capítulo (antes × depois).
/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type */
const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')

// YOLOv10n ficou de fora: o pipeline do transformers.js 4.2 recusa ('Unsupported model type').
// D-FINE em q8 também: a quantização achata os scores em ~0,53 e ele perde 6 de 9.
const MODELOS = [
  { id: 'Xenova/yolos-tiny', nome: 'YOLOS tiny (antes)', dtypes: ['q8'] },
  { id: 'onnx-community/dfine_n_coco-ONNX', nome: 'D-FINE nano', dtypes: ['fp32'] },
  { id: 'onnx-community/dfine_s_coco-ONNX', nome: 'D-FINE small', dtypes: ['fp32'] }
]
// Classes que a Íris trata; o resto (sofá, controle...) não conta como erro.
const CATEGORIA = {
  person: 'pessoa',
  cat: 'animal',
  dog: 'animal',
  bird: 'animal',
  horse: 'animal',
  car: 'veiculo',
  motorcycle: 'veiculo',
  bus: 'veiculo',
  truck: 'veiculo',
  bicycle: 'veiculo'
}
const IMAGENS = [
  {
    arquivo: 'bus.jpg',
    url: 'https://raw.githubusercontent.com/ultralytics/ultralytics/main/ultralytics/assets/bus.jpg',
    gabarito: { person: 4, bus: 1 }
  },
  {
    arquivo: 'zidane.jpg',
    url: 'https://raw.githubusercontent.com/ultralytics/ultralytics/main/ultralytics/assets/zidane.jpg',
    gabarito: { person: 2 }
  },
  {
    arquivo: 'gatos.jpg',
    url: 'http://images.cocodataset.org/val2017/000000039769.jpg',
    gabarito: { cat: 2 }
  },
  { arquivo: 'vazio.jpg', gabarito: {} }
]
const LIMIAR = 0.5
const RODADAS = 5
const dir = path.resolve('out/testes/detector')

;(async () => {
  fs.mkdirSync(dir, { recursive: true })
  for (const img of IMAGENS) {
    const destino = path.join(dir, img.arquivo)
    if (fs.existsSync(destino)) continue
    if (img.url) {
      const r = await fetch(img.url)
      if (!r.ok) throw Error(`Download falhou: ${img.url}`)
      fs.writeFileSync(destino, Buffer.from(await r.arrayBuffer()))
    } else
      await sharp({ create: { width: 640, height: 480, channels: 3, background: '#101010' } })
        .jpeg()
        .toFile(destino)
  }
  const { pipeline, env, RawImage } = await import('@huggingface/transformers')
  env.cacheDir = path.join(dir, 'modelos')
  const resultado = { momento: new Date().toISOString(), limiar: LIMIAR, rodadas: RODADAS, modelos: [] }

  for (const m of MODELOS) {
    const linha = { ...m, imagens: [] }
    resultado.modelos.push(linha)
    try {
      let t = performance.now()
      let detector
      for (const dtype of m.dtypes) {
        try {
          detector = await pipeline('object-detection', m.id, { dtype, device: 'cpu' })
          linha.dtype = dtype
          break
        } catch (e) {
          linha.erroDtype = String(e.message || e)
        }
      }
      if (!detector) throw Error(linha.erroDtype)
      linha.carregarMs = Math.round(performance.now() - t)
      let acertos = 0,
        esperados = 0,
        extras = 0
      const tempos = []
      for (const img of IMAGENS) {
        const imagem = await RawImage.read(path.join(dir, img.arquivo))
        await detector(imagem, { threshold: LIMIAR }) // aquecimento
        let saida
        for (let i = 0; i < RODADAS; i++) {
          t = performance.now()
          saida = await detector(imagem, { threshold: LIMIAR })
          tempos.push(performance.now() - t)
        }
        const relevantes = saida.filter((d) => CATEGORIA[d.label])
        const contagem = {}
        for (const d of relevantes) contagem[d.label] = (contagem[d.label] || 0) + 1
        let hit = 0,
          sobra = 0
        for (const [classe, n] of Object.entries(contagem)) {
          const g = img.gabarito[classe] || 0
          hit += Math.min(n, g)
          sobra += Math.max(0, n - g)
        }
        const total = Object.values(img.gabarito).reduce((s, n) => s + n, 0)
        acertos += hit
        esperados += total
        extras += sobra
        linha.imagens.push({
          arquivo: img.arquivo,
          gabarito: img.gabarito,
          contagem,
          deteccoes: relevantes.map((d) => ({ label: d.label, score: +d.score.toFixed(3) }))
        })
      }
      tempos.sort((a, b) => a - b)
      linha.recall = +(acertos / esperados).toFixed(3)
      linha.acertos = `${acertos}/${esperados}`
      linha.falsosPositivos = extras
      // Mesma conta no limiar padrão do app (PADRAO_VIGILANCIA.confianca = 0,65).
      let a65 = 0,
        e65 = 0
      for (const im of linha.imagens) {
        const c = {}
        for (const d of im.deteccoes) if (d.score >= 0.65) c[d.label] = (c[d.label] || 0) + 1
        for (const [classe, n] of Object.entries(c)) {
          a65 += Math.min(n, im.gabarito[classe] || 0)
          e65 += Math.max(0, n - (im.gabarito[classe] || 0))
        }
      }
      linha.acertos065 = `${a65}/${esperados}`
      linha.falsosPositivos065 = e65
      linha.latenciaMedianaMs = Math.round(tempos[tempos.length >> 1])
    } catch (e) {
      linha.erro = String(e.message || e)
    }
  }

  const saidaDir = path.resolve('testes/resultados')
  fs.mkdirSync(saidaDir, { recursive: true })
  const arquivo = path.join(saidaDir, `detectores_${Date.now()}.json`)
  fs.writeFileSync(arquivo, JSON.stringify(resultado, null, 2))
  console.table(
    resultado.modelos.map((m) => ({
      modelo: m.nome,
      dtype: m.dtype,
      acertos: m.acertos,
      recall: m.recall,
      falsosPositivos: m.falsosPositivos,
      'acertos @0,65': m.acertos065,
      'falsos @0,65': m.falsosPositivos065,
      'mediana (ms)': m.latenciaMedianaMs,
      erro: m.erro
    }))
  )
  console.log('JSON:', arquivo)
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
