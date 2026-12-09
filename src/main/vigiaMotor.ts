import { randomUUID } from 'crypto'
import {
  NOME_CATEGORIA,
  pontoNaZona,
  type AjustesVigilancia,
  type Categoria,
  type Deteccao,
  type EventoVigilancia,
  type SaudeCamera
} from '../shared/vigilancia'

/**
 * Movimentação para revisar (só pessoas). Heurística, não conclusão sobre intenção:
 * - PARADO: a mesma visita segue na área por 1 min;
 * - RETORNOS: 3 visitas separadas na mesma área em 10 min ("rondando").
 * Uma visita termina depois de SAIDA sem ser vista; isso absorve o quadro em que
 * o detector pisca, que de outro modo viraria uma "volta" falsa.
 * ponytail: limiares fixos; viram ajuste na tela se o uso real pedir.
 */
const PARADO = 60_000
const RETORNOS = 3
const JANELA_RETORNOS = 600_000
const SAIDA = 5_000
const TEXTO: Record<Categoria, string> = {
  pessoa: 'Pessoa detectada',
  animal: 'Animal detectado',
  veiculo: 'Veículo detectado'
}
import type { CameraSalva, QuadroCamera } from '../shared/cameras'

type Dependencias = {
  listar: () => CameraSalva[]
  quadro: (id: string) => QuadroCamera | null
  analisar: (jpeg: string, confianca: number) => Promise<Deteccao[]>
  evento: (e: EventoVigilancia, jpeg?: string) => void
  agora?: () => number
}
export class VigiaMotor {
  private geracao = 0
  private ativo = false
  private inicio = 0
  private ocupado = false
  private indice = 0
  private ajustes: AjustesVigilancia | null = null
  private saude = new Map<string, SaudeCamera>()
  private visitas = new Map<
    string,
    { desde: number; ultima: number; leituras: number; contada: boolean; parado: boolean; avisada: boolean }
  >()
  /** Início das visitas confirmadas de pessoa por área, para contar idas e vindas. */
  private retornos = new Map<string, number[]>()
  private avisados = new Map<string, number>()
  private offline = new Set<string>()
  constructor(private dep: Dependencias) {}
  private agora(): number {
    return this.dep.agora?.() ?? Date.now()
  }
  armar(ajustes: AjustesVigilancia): void {
    this.parar()
    this.ativo = true
    this.inicio = this.agora()
    this.ajustes = structuredClone(ajustes)
    for (const c of ajustes.cameras)
      this.saude.set(c.cameraId, {
        id: c.cameraId,
        ultimoQuadro: null,
        ultimaAnalise: null,
        pessoas: 0,
        erro: ''
      })
  }
  parar(): void {
    this.geracao++
    this.ativo = false
    this.saude.clear()
    this.visitas.clear()
    this.retornos.clear()
    this.avisados.clear()
    this.offline.clear()
  }
  estado(): SaudeCamera[] {
    return [...this.saude.values()].map((s) => ({ ...s }))
  }
  private emitir(id: string, tipo: EventoVigilancia['tipo'], texto: string, jpeg?: string): void {
    const c = this.dep.listar().find((c) => c.id === id)
    this.dep.evento(
      {
        id: randomUUID(),
        momento: this.agora(),
        cameraId: id,
        camera: c?.nome ?? 'Sistema',
        tipo,
        texto,
        entrega: 'pendente'
      },
      jpeg
    )
  }
  /** Respeita o intervalo entre avisos da mesma chave e já marca o aviso. */
  private podeAvisar(chave: string, ajustes: AjustesVigilancia): boolean {
    if (this.agora() - (this.avisados.get(chave) ?? -Infinity) < ajustes.intervalo * 1000)
      return false
    this.avisados.set(chave, this.agora())
    return true
  }
  async tique(): Promise<void> {
    if (!this.ativo || !this.ajustes) return
    const agora = this.agora(),
      ciclo = this.geracao,
      ajustes = this.ajustes
    for (const c of ajustes.cameras) {
      const s = this.saude.get(c.cameraId)!,
        q = this.dep.quadro(c.cameraId)
      s.ultimoQuadro = q && !q.foto ? q.momento : null
      if (!q || q.foto || agora - q.momento > 15000) {
        s.erro = q?.foto
          ? 'Foto estática não serve para vigilância contínua.'
          : 'Sem vídeo recente.'
        if (agora - this.inicio >= 15000 && !this.offline.has(c.cameraId)) {
          this.offline.add(c.cameraId)
          this.emitir(c.cameraId, 'offline', s.erro)
        }
        for (const chave of [...this.visitas.keys()])
          if (chave.startsWith(c.cameraId + ':')) this.visitas.delete(chave)
      } else if (this.offline.delete(c.cameraId)) {
        s.erro = ''
        this.emitir(c.cameraId, 'recuperada', 'A câmera voltou a transmitir.')
      }
      if (
        q &&
        !q.foto &&
        agora - q.momento <= 15000 &&
        agora - (s.ultimaAnalise ?? this.inicio) > 15000
      ) {
        s.erro =
          'Vídeo disponível, mas sem análise recente. Reduza as câmeras protegidas ou verifique o detector.'
      }
    }
    if (this.ocupado || !ajustes.cameras.length) return
    const c = ajustes.cameras[this.indice++ % ajustes.cameras.length],
      s = this.saude.get(c.cameraId)!
    const q = this.dep.quadro(c.cameraId)
    if (
      !q ||
      q.foto ||
      agora - q.momento > 6000 ||
      (s.ultimaAnalise !== null && q.momento <= s.ultimaAnalise)
    )
      return
    this.ocupado = true
    try {
      const deteccoes = await this.dep.analisar(q.jpeg, ajustes.confianca)
      if (ciclo !== this.geracao || !this.ativo) return
      if (this.agora() - q.momento > 15000) {
        s.erro = 'Análise atrasada; resultado descartado.'
        return
      }
      s.ultimaAnalise = q.momento
      s.pessoas = deteccoes.filter((d) => d.categoria === 'pessoa').length
      s.erro = ''
      for (const z of c.zonas)
        for (const categoria of ajustes.alvos) {
          const chave = `${c.cameraId}:${z.id}:${categoria}`
          // O ponto que conta é o pé (base da caixa): a cabeça pode cruzar a área sem entrar nela.
          const dentro = deteccoes.some(
            (d) =>
              d.categoria === categoria &&
              d.score >= ajustes.confianca &&
              pontoNaZona({ x: (d.box.xmin + d.box.xmax) / 2, y: d.box.ymax }, z.pontos)
          )
          let v = this.visitas.get(chave)
          if (!dentro) {
            if (v && q.momento - v.ultima > SAIDA) this.visitas.delete(chave)
            continue
          }
          if (!v || q.momento - v.ultima > SAIDA) {
            v = { desde: q.momento, ultima: q.momento, leituras: 0, contada: false, parado: false, avisada: false }
            this.visitas.set(chave, v)
          }
          v.ultima = q.momento
          v.leituras++
          if (v.leituras < 2 || q.momento - v.desde < ajustes.permanencia * 1000) continue
          // Um aviso por visita: carro estacionado na área avisava a cada intervalo a noite toda.
          if (!v.avisada && this.podeAvisar(chave, ajustes)) {
            v.avisada = true
            this.emitir(
              c.cameraId,
              categoria,
              `${TEXTO[categoria]} na área ${z.nome}. Verifique a imagem.`,
              q.jpeg
            )
          }
          if (categoria !== 'pessoa') continue
          if (!v.contada) {
            v.contada = true
            const lista = (this.retornos.get(chave) ?? []).filter(
              (t) => q.momento - t <= JANELA_RETORNOS
            )
            lista.push(v.desde)
            this.retornos.set(chave, lista)
            if (lista.length >= RETORNOS && this.podeAvisar('retorno:' + chave, ajustes))
              this.emitir(
                c.cameraId,
                'suspeito',
                `${NOME_CATEGORIA.pessoa} voltou ${lista.length} vezes à área ${z.nome} em 10 min. Movimentação para revisar.`,
                q.jpeg
              )
          }
          if (!v.parado && q.momento - v.desde >= PARADO) {
            v.parado = true
            this.emitir(
              c.cameraId,
              'suspeito',
              `${NOME_CATEGORIA.pessoa} permanece há ${Math.round((q.momento - v.desde) / 1000)} s na área ${z.nome}. Movimentação para revisar.`,
              q.jpeg
            )
          }
        }
    } catch {
      if (ciclo !== this.geracao) return
      s.erro = 'Análise indisponível. Tentando novamente.'
      if (this.agora() - (this.avisados.get('erro:' + c.cameraId) ?? -Infinity) > 300_000) {
        this.avisados.set('erro:' + c.cameraId, this.agora())
        this.emitir(c.cameraId, 'sistema', s.erro)
      }
    } finally {
      this.ocupado = false
    }
  }
}
