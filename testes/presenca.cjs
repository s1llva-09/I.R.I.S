// Regressões do ciclo do sensor, sem webcam, GPU ou Electron reais.
// Executar: node --test testes/presenca.cjs
/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type, @typescript-eslint/no-empty-function -- Harness CommonJS executável pelo Node, com stubs de APIs do navegador. */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const codigo = ts.transpileModule(
  fs.readFileSync(path.join(__dirname, '../src/renderer/src/presenca.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText
const flush = () => new Promise((resolve) => setImmediate(resolve))
const pendente = () => {
  let resolve
  let reject
  const promise = new Promise((sim, nao) => {
    resolve = sim
    reject = nao
  })
  return { promise, resolve, reject }
}
const face = {
  descriptor: new Float32Array(128),
  detection: { box: { x: 10, y: 15, width: 30, height: 40 } }
}
const foto = (name = 'pessoa.jpg', type = 'image/jpeg', size = 1024) => ({ name, type, size })

function ambiente({ detectar = async () => [face], obterCamera, carregar = async () => {} } = {}) {
  let agora = 10_000
  let proximoTimer = 0
  let chamadasCamera = 0
  const timers = new Map()
  const atrasos = new Map()
  const revogadas = []
  let proximoBlob = 0
  const imagens = []
  const videos = []

  class Imagem {
    naturalWidth = 0
    naturalHeight = 0
    constructor() {
      imagens.push(this)
    }
    carregar() {
      this.naturalWidth = 640
      this.naturalHeight = 480
      this.onload?.()
    }
  }
  class Video {
    readyState = 2
    videoWidth = 640
    videoHeight = 480
    constructor() {
      videos.push(this)
    }
    addEventListener() {}
    requestVideoFrameCallback(cb) {
      this.proximoQuadro = cb
      return 1
    }
    async play() {
      this.proximoQuadro?.()
    }
    pause() {}
  }
  const criarStream = () => {
    const eventos = new Map()
    const track = {
      readyState: 'live',
      muted: false,
      paradas: 0,
      stop() {
        this.readyState = 'ended'
        this.paradas++
      },
      addEventListener(evento, cb) {
        eventos.set(evento, cb)
      },
      emitir(evento) {
        eventos.get(evento)?.()
      }
    }
    return { track, getTracks: () => [track], getVideoTracks: () => [track] }
  }
  const padrao = criarStream()
  const faceapi = {
    tf: { setBackend: async () => true, ready: async () => {} },
    nets: {
      tinyFaceDetector: { loadFromUri: carregar },
      faceLandmark68Net: { loadFromUri: async () => {} },
      faceRecognitionNet: { loadFromUri: async () => {} }
    },
    TinyFaceDetectorOptions: class {},
    LabeledFaceDescriptors: class {
      constructor(label) {
        this.label = label
      }
    },
    FaceMatcher: class {
      findBestMatch() {
        return { label: 'Autorizado' }
      }
    },
    detectAllFaces: () => ({ withFaceLandmarks: () => ({ withFaceDescriptors: detectar }) })
  }
  const modulo = { exports: {} }
  vm.runInNewContext(codigo, {
    module: modulo,
    exports: modulo.exports,
    require: (nome) => (nome === '@vladmandic/face-api' ? faceapi : {}),
    Image: Imagem,
    HTMLVideoElement: Video,
    Float32Array,
    Date: class extends Date {
      static now() {
        return agora
      }
    },
    performance: { now: () => agora },
    console: { warn() {} },
    URL: {
      createObjectURL: () => `blob:teste:${++proximoBlob}`,
      revokeObjectURL: (url) => revogadas.push(url)
    },
    document: { createElement: () => new Video() },
    navigator: {
      mediaDevices: {
        getUserMedia: () => {
          chamadasCamera++
          return obterCamera ? obterCamera() : Promise.resolve(padrao)
        }
      }
    },
    clearInterval: (id) => timers.delete(id),
    window: {
      setTimeout: (cb, ms) => {
        const id = ++proximoTimer
        atrasos.set(id, { cb, em: agora + ms })
        return id
      },
      clearTimeout: (id) => atrasos.delete(id),
      setInterval: (cb) => {
        const id = ++proximoTimer
        timers.set(id, cb)
        return id
      }
    }
  })
  return {
    api: modulo.exports,
    imagens,
    videos,
    revogadas,
    atrasos,
    criarStream,
    padrao,
    cameraChamadas: () => chamadasCamera,
    avancar: (ms) => {
      agora += ms
      for (const [id, atraso] of [...atrasos]) {
        if (atraso.em <= agora) {
          atrasos.delete(id)
          atraso.cb()
        }
      }
    },
    tique: async () => {
      for (const cb of [...timers.values()]) cb()
      await flush()
    },
    quadro: () => {
      modulo.exports.receberQuadro('jpeg-de-teste')
      const img = imagens.at(-1)
      img.carregar()
      return img
    }
  }
}

test('quadros de rede vencidos removem imagem, caixas e leitura, e novos quadros recuperam', async () => {
  const a = ambiente()
  const leituras = []
  a.api.prepararFonteRede()
  a.quadro()
  const parar = await a.api.iniciarPresenca((l) => leituras.push(l))
  await flush()
  assert.equal(a.api.estadoSensor().fonte, 'rede')
  assert.equal(a.api.estadoSensor().sinal, true)
  assert.equal(a.cameraChamadas(), 0)
  assert.equal(leituras.at(-1).rostos, 1)
  assert.equal(a.api.ultimasCaixas().length, 1)
  assert.equal(a.api.temFonteTeste(), false)
  a.avancar(6001)
  assert.equal(a.api.fonteAtual(), null)
  assert.equal(a.api.ultimasCaixas().length, 0)
  assert.equal(a.api.estadoSensor().sinal, false)
  await a.tique()
  assert.equal(leituras.at(-1).rostos, -1)
  a.quadro()
  await a.tique()
  assert.equal(leituras.at(-1).rostos, 1)
  assert.equal(a.api.estadoSensor().erro, null)
  parar()
})

test('decodificação atrasada não substitui quadro novo nem restaura fonte desconectada', async () => {
  const a = ambiente()
  a.api.prepararFonteRede()
  const parar = await a.api.iniciarPresenca(() => {})
  a.api.receberQuadro('antigo')
  const antigo = a.imagens.at(-1)
  a.api.receberQuadro('novo')
  const novo = a.imagens.at(-1)
  novo.carregar()
  antigo.carregar()
  assert.equal(a.api.fonteAtual(), novo)
  a.api.receberQuadro('pendente')
  const pend = a.imagens.at(-1)
  a.api.pararQuadros()
  pend.carregar()
  assert.equal(a.api.fonteAtual(), null)
  assert.equal(a.api.estadoSensor().fonte, 'nenhuma')
  parar()
})

test('resultado de inferência anterior não republica rosto depois de reiniciar', async () => {
  const primeira = pendente()
  let execucoes = 0
  const a = ambiente({
    detectar: () => (++execucoes === 1 ? primeira.promise : Promise.resolve([]))
  })
  const antigas = []
  const novas = []
  a.api.prepararFonteRede()
  a.quadro()
  const pararAntigo = await a.api.iniciarPresenca((l) => antigas.push(l))
  await flush()
  const pararNovo = await a.api.iniciarPresenca((l) => novas.push(l))
  pararAntigo()
  primeira.resolve([face])
  await flush()
  assert.equal(a.api.estadoSensor().ativo, true)
  assert.equal(
    antigas.some((l) => l.rostos > 0),
    false
  )
  assert.equal(novas.at(-1).rostos, 0)
  assert.equal(a.api.ultimasCaixas().length, 0)
  pararNovo()
})

test('getUserMedia atrasado para a stream antiga sem desligar a nova; mute limpa leitura', async () => {
  const antigo = pendente()
  let tentativas = 0
  let nova
  const a = ambiente({
    obterCamera: () => (++tentativas === 1 ? antigo.promise : Promise.resolve(nova))
  })
  const antiga = a.criarStream()
  nova = a.criarStream()
  const inicioAntigo = a.api.iniciarPresenca(() => {})
  await flush()
  const leituras = []
  const pararNovo = await a.api.iniciarPresenca((l) => leituras.push(l))
  antigo.resolve(antiga)
  const pararAntigo = await inicioAntigo
  await flush()
  pararAntigo()
  assert.equal(antiga.track.paradas, 1)
  assert.equal(nova.track.paradas, 0)
  assert.equal(leituras.at(-1).rostos, 1)
  nova.track.muted = true
  nova.track.emitir('mute')
  assert.equal(leituras.at(-1).rostos, -1)
  assert.equal(a.api.estadoSensor().sinal, false)
  assert.equal(a.api.ultimasCaixas().length, 0)
  pararNovo()
  assert.equal(nova.track.paradas, 1)
})

test('parada síncrona cancela início pendente e erro de modelos não analisa foto/rede', async () => {
  const modelo = pendente()
  const a = ambiente({ carregar: () => modelo.promise })
  const inicio = a.api.iniciarPresenca(() => {})
  a.api.pararPresenca()
  modelo.resolve()
  await inicio
  assert.equal(a.cameraChamadas(), 0)
  assert.equal(a.api.estadoSensor().ativo, false)
  let analises = 0
  const b = ambiente({
    carregar: async () => {
      throw new Error('modelos ausentes')
    },
    detectar: async () => {
      analises++
      return []
    }
  })
  b.api.prepararFonteRede()
  b.quadro()
  await b.api.iniciarPresenca(() => {})
  assert.equal(b.api.estadoSensor().modelos, 'erro')
  assert.equal(b.api.estadoSensor().ativo, true)
  assert.equal(b.api.estadoSensor().sinal, true)
  assert.equal(analises, 0)
})

test('aguardar primeiro frame é sinal indisponível; foto não é vídeo ao vivo', async () => {
  const a = ambiente()
  const leituras = []
  a.api.prepararFonteRede()
  const parar = await a.api.iniciarPresenca((l) => leituras.push(l))
  assert.equal(leituras.at(-1).rostos, -1)
  assert.equal(a.api.estadoSensor().sinal, false)
  const carregamento = a.api.definirFonteTeste(foto())
  a.imagens.at(-1).carregar()
  await carregamento
  await a.tique()
  assert.equal(a.api.estadoSensor().fonte, 'teste')
  assert.equal(a.api.estadoSensor().ultimoQuadroEm, null)
  assert.equal(a.api.temFonteTeste(), true)
  a.avancar(10_000)
  assert.equal(a.api.estadoSensor().sinal, true)
  parar()
  assert.equal(a.api.fonteAtual(), null)
})

test('desligar e religar durante carga compartilhada de modelos só inicia a câmera atual', async () => {
  const modelo = pendente()
  let cargas = 0
  const a = ambiente({
    carregar: () => {
      cargas++
      return modelo.promise
    }
  })
  const antigas = []
  const novas = []
  const inicioAntigo = a.api.iniciarPresenca((l) => antigas.push(l))
  a.api.pararPresenca()
  const inicioNovo = a.api.iniciarPresenca((l) => novas.push(l))
  modelo.resolve()
  const [pararAntigo, pararNovo] = await Promise.all([inicioAntigo, inicioNovo])
  await flush()
  pararAntigo()
  assert.equal(cargas, 1)
  assert.equal(a.cameraChamadas(), 1)
  assert.equal(a.api.estadoSensor().ativo, true)
  assert.equal(a.api.estadoSensor().sinal, true)
  assert.equal(
    antigas.some((l) => l.rostos >= 0),
    false
  )
  assert.equal(novas.at(-1).rostos, 1)
  pararNovo()
})

test('webcam congelada é reconectada automaticamente e pausa impede novas tentativas', async () => {
  const a = ambiente({ obterCamera: () => Promise.resolve(a.criarStream()) })
  const leituras = []
  const parar = await a.api.iniciarPresenca((l) => leituras.push(l))
  await flush()
  assert.equal(a.api.estadoSensor().sinal, true)
  a.avancar(6001)
  assert.equal(a.api.fonteAtual(), null)
  assert.equal(a.api.ultimasCaixas().length, 0)
  await a.tique()
  assert.equal(leituras.at(-1).rostos, -1)
  assert.equal(a.cameraChamadas(), 2)
  a.videos.at(-1).proximoQuadro()
  await a.tique()
  assert.equal(a.api.estadoSensor().sinal, true)
  assert.equal(a.api.estadoSensor().erro, null)
  assert.equal(leituras.at(-1).rostos, 1)
  parar()
  a.avancar(20_000)
  await a.tique()
  assert.equal(a.cameraChamadas(), 2)
})

test('validação orienta sobre formatos, arquivo vazio e limite antes de decodificar', async () => {
  const a = ambiente()
  for (const [nome, tipo] of [
    ['pessoa.HEIC', 'image/heic'],
    ['pessoa.heif', ''],
    ['pessoa.jpg', 'image/heif']
  ])
    assert.match(a.api.validarFoto(foto(nome, tipo)), /HEIC\/HEIF.*JPG ou PNG/)
  assert.match(a.api.validarFoto(foto('texto.pdf', 'application/pdf')), /Formato não aceito/)
  assert.match(a.api.validarFoto(foto('vazia.jpg', 'image/jpeg', 0)), /vazio/)
  assert.match(a.api.validarFoto(foto('grande.jpg', 'image/jpeg', 25 * 1024 * 1024 + 1)), /25 MB/)
  for (const ext of ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'avif'])
    assert.equal(a.api.validarFoto(foto(`foto.${ext}`, '')), '')
  const erro = await a.api.definirFonteTeste(foto('foto.heic', 'image/heic'))
  assert.match(erro, /HEIC/)
  assert.equal(a.imagens.length, 0)
})

test('uma foto inválida ou corrompida preserva foto, nome e análise anteriores', async () => {
  const a = ambiente()
  const primeira = a.api.definirFonteTeste(foto('primeira.png', 'image/png'))
  const imagem = a.imagens.at(-1)
  imagem.carregar()
  assert.equal(await primeira, '')
  const parar = await a.api.iniciarPresenca(() => {})
  await flush()
  assert.equal(a.api.ultimasCaixas().length, 1)
  assert.match(await a.api.definirFonteTeste(foto('errada.heic', 'image/heic')), /HEIC/)
  const corrompida = a.api.definirFonteTeste(foto('corrompida.jpg'))
  assert.equal(a.api.fonteAtual(), imagem, 'a foto anterior permanece durante a carga')
  a.imagens.at(-1).onerror()
  assert.match(await corrompida, /danificado/)
  assert.equal(a.api.fonteAtual(), imagem)
  assert.equal(a.api.estadoSensor().fotoNome, 'primeira.png')
  assert.equal(a.api.ultimasCaixas().length, 1)
  assert.equal(a.atrasos.size, 0)
  assert.deepEqual(a.revogadas, ['blob:teste:1', 'blob:teste:2'])
  parar()
})

test('timeout de imagem libera recursos, mantém webcam e ignora conclusão atrasada', async () => {
  const a = ambiente()
  const parar = await a.api.iniciarPresenca(() => {})
  const camera = a.api.fonteAtual()
  const carregamento = a.api.definirFonteTeste(foto())
  const imagem = a.imagens.at(-1)
  const aoCarregar = imagem.onload
  a.avancar(15_001)
  assert.match(await carregamento, /demorou demais/)
  imagem.naturalWidth = 640
  imagem.naturalHeight = 480
  aoCarregar()
  a.videos[0].proximoQuadro()
  assert.equal(a.api.fonteAtual(), camera)
  assert.equal(a.api.temFonteTeste(), false)
  assert.equal(a.atrasos.size, 0)
  assert.equal(a.revogadas.length, 1)
  parar()
})

test('trocar fonte ou parar cancela foto pendente, sem restaurar uma seleção antiga', async () => {
  const a = ambiente()
  const antiga = a.api.definirFonteTeste(foto('antiga.jpg'))
  const imagemAntiga = a.imagens.at(-1)
  const nova = a.api.definirFonteTeste(foto('nova.jpg'))
  assert.match(await antiga, /cancelado/)
  imagemAntiga.carregar()
  a.imagens.at(-1).carregar()
  assert.equal(await nova, '')
  assert.equal(a.api.estadoSensor().fotoNome, 'nova.jpg')
  const outra = a.api.definirFonteTeste(foto('outra.jpg'))
  const imagemOutra = a.imagens.at(-1)
  a.api.prepararFonteRede()
  imagemOutra.carregar()
  assert.match(await outra, /cancelado/)
  assert.equal(a.api.estadoSensor().fotoNome, null)
  const parada = a.api.definirFonteTeste(foto('parada.jpg'))
  const imagemParada = a.imagens.at(-1)
  a.api.pararPresenca()
  imagemParada.carregar()
  assert.match(await parada, /cancelado/)
  assert.equal(a.api.temFonteTeste(), false)
  assert.equal(a.atrasos.size, 0)
  assert.equal(a.revogadas.length, 4)
})

test('falha dos modelos mantém foto visível sem inferências nem rostos inventados', async () => {
  let analises = 0
  const a = ambiente({
    carregar: async () => {
      throw new Error('modelos indisponíveis')
    },
    detectar: async () => {
      analises++
      return [face]
    }
  })
  const carregamento = a.api.definirFonteTeste(foto())
  const imagem = a.imagens.at(-1)
  imagem.carregar()
  await carregamento
  const leituras = []
  const parar = await a.api.iniciarPresenca((l) => leituras.push(l))
  await a.tique()
  assert.equal(a.api.estadoSensor().modelos, 'erro')
  assert.equal(a.api.estadoSensor().sinal, true)
  assert.equal(a.api.fonteAtual(), imagem)
  assert.equal(a.api.estadoSensor().fotoNome, 'pessoa.jpg')
  assert.equal(a.api.estadoSensor().ultimaAnaliseEm, null)
  assert.equal(a.api.ultimasCaixas().length, 0)
  assert.equal(leituras.at(-1).rostos, -1)
  assert.equal(analises, 0)
  parar()
  assert.equal(a.api.fonteAtual(), null)
})

test('foto do celular persiste para cadastro e só substitui outra foto após decodificar', async () => {
  const a = ambiente()
  a.api.prepararFonteRede()
  const parar = await a.api.iniciarPresenca(() => {})
  const primeira = a.api.receberFoto('/9j/AAAA')
  const imagem = a.imagens.at(-1)
  imagem.carregar()
  assert.equal(await primeira, '')
  a.avancar(60_000)
  await a.tique()
  assert.equal(a.api.estadoSensor().sinal, true)
  assert.equal(a.api.estadoSensor().fonte, 'teste')
  assert.equal(a.api.estadoSensor().fotoNome, 'Foto do celular.jpg')
  assert.equal(a.api.estadoSensor().ultimoQuadroEm, null)
  const segunda = a.api.receberFoto('/9j/BBBB')
  a.imagens.at(-1).onerror()
  assert.match(await segunda, /danificado/)
  assert.equal(a.api.fonteAtual(), imagem)
  const substituida = a.api.receberFoto('/9j/CCCC')
  a.imagens.at(-1).carregar()
  assert.equal(await substituida, '')
  assert.notEqual(a.api.fonteAtual(), imagem)
  parar()
})

test('vídeo pode substituir foto do celular, mas preserva foto escolhida no computador', async () => {
  const a = ambiente()
  a.api.prepararFonteRede()
  const parar = await a.api.iniciarPresenca(() => {})
  const celular = a.api.receberFoto('/9j/AAAA')
  a.imagens.at(-1).carregar()
  await celular
  a.quadro()
  assert.equal(a.api.estadoSensor().fonte, 'rede')
  assert.equal(a.api.estadoSensor().sinal, true)
  assert.equal(a.api.estadoSensor().fotoNome, null)
  a.avancar(6_001)
  assert.equal(a.api.estadoSensor().sinal, false)
  const local = a.api.definirFonteTeste(foto('local.jpg'))
  a.imagens.at(-1).carregar()
  await local
  const imagem = a.api.fonteAtual()
  a.api.receberQuadro('quadro-em-transito')
  assert.equal(a.api.fonteAtual(), imagem)
  assert.equal(a.api.estadoSensor().fotoNome, 'local.jpg')
  parar()
})

test('foto do celular rejeita payload excessivo e não reaparece após pausa', async () => {
  const a = ambiente()
  a.api.prepararFonteRede()
  const parar = await a.api.iniciarPresenca(() => {})
  for (const payload of ['nao-e-base64', 'AAAA', '/9j/' + 'A'.repeat(4 * 1024 * 1024)])
    assert.match(await a.api.receberFoto(payload), /JPEG válido de até 3 MB/)
  assert.equal(a.imagens.length, 0)
  const pendente = a.api.receberFoto('/9j/AAAA')
  const imagem = a.imagens.at(-1)
  parar()
  a.api.pararQuadros()
  imagem.carregar()
  assert.match(await pendente, /cancelado/)
  assert.equal(a.api.temFonteTeste(), false)
  await a.api.receberFoto('/9j/AAAA')
  assert.equal(a.imagens.length, 1)
  assert.equal(a.api.estadoSensor().sinal, false)
})

test('quadros em trânsito após desligar não reativam nem reselecionam rede', async () => {
  const a = ambiente()
  a.api.prepararFonteRede()
  a.quadro()
  await a.api.iniciarPresenca(() => {})
  a.api.pararPresenca()
  a.api.pararQuadros()
  const imagensAntes = a.imagens.length
  a.api.receberQuadro('quadro-atrasado')
  assert.equal(a.imagens.length, imagensAntes)
  assert.equal(a.api.estadoSensor().fonte, 'nenhuma')
  assert.equal(a.api.estadoSensor().sinal, false)
  const parar = await a.api.iniciarPresenca(() => {})
  assert.equal(a.cameraChamadas(), 1)
  assert.equal(a.api.estadoSensor().fonte, 'camera')
  parar()
})

test('morador num ângulo ruim não vira pessoa não cadastrada', () => {
  const m = { exports: {} }
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/shared/vigilancia.ts'), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText,
    { module: m, exports: m.exports }
  )
  const { desconhecidosReais: r } = m.exports
  assert.equal(r({ rostos: 1, desconhecidos: 1, conhecidos: [] }, 1), 0, 'era o Pablo de lado')
  assert.equal(r({ rostos: 1, desconhecidos: 1, conhecidos: [] }, 0), 1, 'ninguém conhecido por perto')
  assert.equal(r({ rostos: 2, desconhecidos: 1, conhecidos: ['Pablo'] }, 1), 1, 'morador + estranho')
  assert.equal(r({ rostos: 2, desconhecidos: 2, conhecidos: [] }, 1), 1, 'morador de lado + estranho')
  assert.equal(r({ rostos: 1, desconhecidos: 0, conhecidos: ['Pablo'] }, 1), 0)
})
