/**
 * Fila de fala.
 *
 * Por que fila e não falar() direto: o texto chega em streaming.
 * Se você esperar a resposta inteira pra falar, dá 4s de silêncio e
 * morre a ilusão. Aqui cada frase completa é enviada e toca
 * enquanto o resto ainda está chegando.
 *
 * Quem fala de verdade é o processo MAIN, pelo SAPI do Windows. O
 * speechSynthesis do Chromium existe dentro do Electron mas volta ZERO
 * vozes — speak() é no-op silencioso. Aqui sobra só o buffer, que é
 * lógica de UI mesmo.
 */

let ligada = true

export function alternarVoz(estado: boolean): void {
  ligada = estado
  // O main precisa saber: quem fala num aviso de gatilho é ele, muitas vezes
  // com esta janela escondida. O `ligada` daqui não alcançaria essa fala.
  window.api.mudo(!estado)
  if (!estado) parar()
}

export function falar(texto: string): void {
  if (!ligada || !texto.trim()) return
  window.api.falar(texto)
}

export function parar(): void {
  window.api.pararFala()
}

/** Volume (RMS) acima do qual conta como fala. Microfone baixo: diminua; ruidoso: aumente. */
const LIMIAR_VOZ = 0.02

/**
 * Comando de voz: grava até ~1,4 s de silêncio depois da fala (ou até `sinal`
 * abortar, que é o clique de "terminei"), e devolve mono 16 kHz — o formato do
 * Whisper. Vazio se ninguém falou.
 */
export async function gravar(sinal: AbortSignal): Promise<Float32Array> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true }
  })
  const gravador = new MediaRecorder(stream)
  const pedacos: Blob[] = []
  gravador.ondataavailable = (e) => pedacos.push(e.data)
  const parou = new Promise<void>((r) => (gravador.onstop = () => r()))
  const ctx = new AudioContext()
  const analisador = ctx.createAnalyser()
  ctx.createMediaStreamSource(stream).connect(analisador)
  const amostra = new Float32Array(analisador.fftSize)
  gravador.start()

  const inicio = performance.now()
  let ultimaVoz = inicio
  let falou = false
  await new Promise<void>((pronto) => {
    const tique = setInterval(() => {
      analisador.getFloatTimeDomainData(amostra)
      const rms = Math.sqrt(amostra.reduce((s, v) => s + v * v, 0) / amostra.length)
      const agora = performance.now()
      if (rms > LIMIAR_VOZ) {
        falou = true
        ultimaVoz = agora
      }
      const acabou =
        sinal.aborted ||
        (falou && agora - ultimaVoz > 1400) ||
        (!falou && agora - inicio > 6000) ||
        agora - inicio > 20000
      if (acabou) {
        clearInterval(tique)
        pronto()
      }
    }, 100)
  })
  gravador.stop()
  stream.getTracks().forEach((t) => t.stop())
  void ctx.close()
  await parou
  if (!falou) return new Float32Array()

  const decodificador = new AudioContext({ sampleRate: 16000 })
  try {
    const audio = await decodificador.decodeAudioData(await new Blob(pedacos).arrayBuffer())
    return audio.getChannelData(0)
  } finally {
    void decodificador.close()
  }
}

/**
 * ESCUTA CONTÍNUA (opt-in em Configurações → Voz): microfone aberto o tempo
 * todo, entregando cada trecho falado (0,4 a 8 s, mono 16 kHz) para quem chamou
 * decidir se começa com "Íris". Guarda ~250 ms antes da fala começar para não
 * cortar a primeira sílaba. `pausado()` (Íris falando ou pensando) descarta o
 * áudio: ela não pode ouvir a própria voz. Devolve a função que desliga.
 */
export async function escutar(
  aoTrecho: (audio: Float32Array) => Promise<void>,
  pausado: () => boolean
): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true }
  })
  const ctx = new AudioContext()
  const fonte = ctx.createMediaStreamSource(stream)
  // ponytail: ScriptProcessor é antigo mas basta para 1 canal; AudioWorklet se um dia sumir.
  const proc = ctx.createScriptProcessor(4096, 1, 1)
  fonte.connect(proc)
  proc.connect(ctx.destination) // a saída fica em silêncio: o nó só roda ligado ao destino
  let antes: Float32Array[] = []
  let blocos: Float32Array[] = []
  let falando = false
  let inicio = 0
  let ultimaVoz = 0
  let ocupado = false
  const fila: Float32Array[] = []
  const juntar = (partes: Float32Array[]): Float32Array => {
    const tudo = new Float32Array(partes.reduce((n, p) => n + p.length, 0))
    let i = 0
    for (const p of partes) {
      tudo.set(p, i)
      i += p.length
    }
    return tudo
  }
  async function processar(): Promise<void> {
    if (ocupado) return
    ocupado = true
    try {
      while (fila.length) {
        const bruto = fila.shift()!
        const segundos = bruto.length / ctx.sampleRate
        if (segundos < 0.4) continue
        // Reamostra para 16 kHz, o formato do Whisper.
        const off = new OfflineAudioContext(1, Math.ceil(segundos * 16000), 16000)
        const buf = off.createBuffer(1, bruto.length, ctx.sampleRate)
        buf.copyToChannel(new Float32Array(bruto), 0)
        const src = off.createBufferSource()
        src.buffer = buf
        src.connect(off.destination)
        src.start()
        await aoTrecho((await off.startRendering()).getChannelData(0))
      }
    } finally {
      ocupado = false
    }
  }
  proc.onaudioprocess = (e) => {
    if (pausado()) {
      antes = []
      blocos = []
      falando = false
      return
    }
    const x = new Float32Array(e.inputBuffer.getChannelData(0))
    const rms = Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length)
    const agora = performance.now()
    if (!falando) {
      antes.push(x)
      if (antes.length > 3) antes.shift()
      if (rms > LIMIAR_VOZ) {
        falando = true
        blocos = antes
        antes = []
        inicio = ultimaVoz = agora
      }
      return
    }
    blocos.push(x)
    if (rms > LIMIAR_VOZ) ultimaVoz = agora
    if (agora - ultimaVoz > 900 || agora - inicio > 8000) {
      falando = false
      // Um trecho por vez: com a transcrição ainda rodando, o novo fica na fila (no máx. 2).
      if (fila.length < 2) fila.push(juntar(blocos))
      blocos = []
      void processar()
    }
  }
  return () => {
    proc.disconnect()
    fonte.disconnect()
    stream.getTracks().forEach((t) => t.stop())
    void ctx.close()
  }
}

/**
 * Se o texto começa chamando a Íris ("Íris, …", "Ei Íris …"), devolve o
 * pedido que vem depois (pode ser vazio); senão, null. "Eles" fica de fora:
 * é como o Whisper às vezes ouve "Íris", mas também começa frase comum.
 */
export function pedidoParaIris(texto: string): string | null {
  // No texto original (com acentos), para o pedido chegar como foi falado.
  const m =
    /^\s*(?:(?:ei|oi|ok|hey)[\s,]+)?(?:[ií]r[ií]s|[ií]riz|ires|eris|irys)(?=[\s,.:!?-]|$)[\s,.:!?-]*([\s\S]*)$/i.exec(
      texto
    )
  return m ? m[1].trim() : null
}

/**
 * Acumula os pedaços do stream e libera só frases completas.
 * Sem isso você ouviria "o que", "está ocu", "pando" — o TTS não
 * entoa direito em fragmento.
 */

export function criarLeitor(): { alimentar: (p: string) => void; finalizar: () => void } {
  let buffer = ''

  return {
    alimentar(pedaco: string) {
      buffer += pedaco

      // Corta em . ! ? : ; SEGUIDOS DE ESPAÇO, ou quebra de linha. Sem o espaço,
      // "5.40", "10:30" e "site.com" viravam duas falas picotadas. O ponto no fim
      // do buffer espera o próximo pedaço (ou o finalizar) para saber se acabou.
      let corte: number
      while ((corte = buffer.search(/[.!?;:](?=\s)|\n/)) > -1) {
        const frase = buffer.slice(0, corte + 1).trim()
        buffer = buffer.slice(corte + 1)
        // Frase de 1-2 caracteres costuma ser resto de pontuação
        if (frase.length > 2) falar(frase)
      }

      // Escape pra frase longa sem pontuação: "Agora são quatro da manhã e
      // o seu desktop está vazio" não tem um único ponto até o fim, e a voz
      // ficaria muda a resposta inteira. Acima de 90 caracteres corta no
      // último espaço — perde um pouco de entonação, ganha a fala saindo junto.
      if (buffer.length > 90) {
        const espaco = buffer.lastIndexOf(' ')
        if (espaco > 40) {
          falar(buffer.slice(0, espaco))
          buffer = buffer.slice(espaco + 1)
        }
      }
    },

    // O que sobrou sem pontuação no fim
    finalizar() {
      if (buffer.trim().length > 2) falar(buffer.trim())
      buffer = ''
    }
  }
}
