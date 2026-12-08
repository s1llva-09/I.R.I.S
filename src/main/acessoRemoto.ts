import { createServer as httpsServer } from 'https'
import { createServer as httpServer } from 'http'
import { networkInterfaces } from 'os'
import { randomBytes, timingSafeEqual, X509Certificate } from 'crypto'
import QRCode from 'qrcode'
import { certificadoLocal } from './tlsLocal'
import { safeStorage, nativeImage } from 'electron'
import icon from '../../resources/icon.png?asset'
import { lerConfig, gravarConfig } from './banco'
import { chavePublicaPush, cadastrarPush, revogarPush } from './notificacoesCelular'
import { paginaCelular, workerCelular } from './paginaCelular'
import type { EstadoVigilancia } from '../shared/vigilancia'
import type { criarCentralCameras } from './centralCameras'
import {
  criarSessaoCelular,
  encerrarSessaoCelular,
  pode,
  sessaoCelular,
  VALIDADE_CELULAR,
  type Usuario
} from './acesso'
import { camerasVisiveis, listarGrupos } from './grupos'
import { revogarSessoesCelular } from './banco'
import { procurarCameras } from './camera'

export function enderecosPrivados(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address)
    .filter((ip) =>
      /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(
        ip
      )
    )
}
/**
 * O que o celular pode mandar fazer. Quem implementa é o index.ts (o mesmo
 * caminho dos botões do painel); a permissão é checada aqui, pela conta da
 * sessão do aparelho, e de novo lá dentro.
 */
/** O painel de reconhecimento do PC, resumido para o celular (sem descritor, sem foto guardada). */
export type ResumoReconhecimento = {
  /** Há leitura recente do sensor (câmera ligada e analisando). */
  sensor: boolean
  rostos: number
  desconhecidos: number
  conhecidos: string[]
  autorizados: string[]
  alarmes: { momento: string; texto: string }[]
  momento: number
  /** Só com "Guardar miniaturas" ligado no PC: a imagem do visor vai para o celular. */
  temImagem: boolean
}

export type ComandosCelular = {
  reconhecimento: () => ResumoReconhecimento
  imagemVisao: () => Buffer | null
  armar: (grupos: string[]) => Promise<void>
  desarmar: () => void
  privacidade: (id: string, ligar: boolean, quem: Usuario) => void
  /** Pedidos de aprovação esperando resposta (o celular só lista para Admin). */
  aprovacoes: () => { id: string; acao: string; nivel: number; solicitante: string }[]
  responder: (id: string, ok: boolean, quem: Usuario, pin: string) => { ok: boolean; erro?: string }
  /** A Íris no celular: só consulta (ferramentas de leitura), nunca age. */
  conversar: (
    historico: { role: 'user' | 'assistant'; content: string }[],
    quem: Usuario
  ) => Promise<string>
  /** Card "Hoje": clima e manchetes (texto de terceiros, mostrado como texto puro). */
  dia: () => Promise<{
    clima: {
      cidade: string
      temperatura: number
      descricao: string
      minima: number
      maxima: number
      chuva: number
    } | null
    noticias: {
      titulo: string
      url: string
      fonte: string
      quando: string | null
      resumo: string
    }[]
  }>
}

export class AcessoRemoto {
  private servidor: ReturnType<typeof httpsServer> | null = null
  private certificado: ReturnType<typeof httpServer> | null = null
  private segredo = ''
  private ciclo = 0
  parar(): void {
    this.ciclo++
    this.segredo = ''
    this.servidor?.closeAllConnections()
    this.servidor?.close()
    this.certificado?.closeAllConnections()
    this.certificado?.close()
    this.servidor = null
    this.certificado = null
  }
  constructor(
    private central: ReturnType<typeof criarCentralCameras>,
    private vigia: () => EstadoVigilancia,
    private comandos: ComandosCelular | null = null
  ) {}
  /** Uma pergunta por vez: cada uma gasta cota de IA e segura o modelo. */
  private conversando = false
  revogar(): void {
    this.parar()
    gravarConfig('acessoCelular', null)
    revogarSessoesCelular()
    revogarPush()
  }
  async restaurar(): Promise<void> {
    const salvo = lerConfig('acessoCelular') as { ip: string; usuarioId?: string } | null
    // Pareamento de antes das contas (sem dono): não volta sozinho, pede um QR novo.
    if (salvo?.usuarioId && enderecosPrivados().includes(salvo.ip))
      await this.abrir(salvo.ip, salvo.usuarioId)
  }
  /**
   * `usuarioId`: quem gerou o QR. Cada celular que abrir o link ganha uma
   * sessão própria, ligada a essa conta, com validade de 7 dias e revogação
   * individual pelo Admin.
   */
  async abrir(
    ip: string,
    usuarioId: string
  ): Promise<{ url: string; qr: string; certificadoQr: string; impressao: string }> {
    if (!enderecosPrivados().includes(ip))
      throw new Error('Escolha um endereço privado deste computador (LAN ou VPN).')
    this.parar()
    const ciclo = this.ciclo
    const tls = await certificadoLocal(ip)
    if (ciclo !== this.ciclo) throw new Error('Acesso cancelado.')
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Armazenamento seguro indisponível.')
    const salvo = lerConfig('acessoCelular') as { ip: string; segredo: string } | null
    this.segredo = salvo
      ? safeStorage.decryptString(Buffer.from(salvo.segredo, 'base64'))
      : randomBytes(32).toString('hex')
    const origem = `https://${ip}:8798`
    /** O link de pareamento (só serve para abrir sessão). */
    const autenticar = (valor: string): boolean =>
      !!this.segredo &&
      /^[a-f0-9]{64}$/.test(valor) &&
      timingSafeEqual(Buffer.from(valor), Buffer.from(this.segredo))
    const server = httpsServer(
      { key: tls.key, cert: tls.cert, minVersion: 'TLSv1.2' },
      (req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self'; img-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; worker-src 'self'; frame-ancestors 'none'"
        )
        let url: URL
        try {
          url = new URL(req.url ?? '/', origem)
        } catch {
          res.writeHead(400).end()
          return
        }
        if (req.method === 'POST' && req.headers.origin !== origem) {
          res.writeHead(403).end()
          return
        }
        if (url.pathname === '/sessao' && req.method === 'POST') {
          let corpo = ''
          req.on('data', (d) => {
            corpo += d
            if (corpo.length > 128) req.destroy()
          })
          req.on('end', () => {
            if (!autenticar(corpo)) {
              res.writeHead(403).end()
              return
            }
            const token = criarSessaoCelular(
              usuarioId,
              String(req.headers['user-agent'] ?? 'Celular')
            )
            res.setHeader(
              'Set-Cookie',
              `iris=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${VALIDADE_CELULAR / 1000}`
            )
            res.writeHead(204).end()
          })
          return
        }
        if (url.pathname === '/' && req.method === 'GET') {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(paginaCelular)
          return
        }
        if (url.pathname === '/sw.js' && req.method === 'GET') {
          res
            .writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' })
            .end(workerCelular)
          return
        }
        if (url.pathname === '/manifest.webmanifest' && req.method === 'GET') {
          res.writeHead(200, { 'content-type': 'application/manifest+json' }).end(
            JSON.stringify({
              id: '/',
              name: 'I.R.I.S Segurança',
              short_name: 'I.R.I.S',
              start_url: '/',
              scope: '/',
              display: 'standalone',
              background_color: '#061019',
              theme_color: '#061019',
              icons: [{ src: '/icone.png', sizes: '512x512', type: 'image/png' }]
            })
          )
          return
        }
        if (url.pathname === '/icone.png' && req.method === 'GET') {
          res
            .writeHead(200, { 'content-type': 'image/png' })
            .end(nativeImage.createFromPath(icon).resize({ width: 512, height: 512 }).toPNG())
          return
        }
        const cookie =
          (req.headers.cookie ?? '')
            .split(';')
            .map((x) => x.trim())
            .find((x) => x.startsWith('iris='))
            ?.slice(5) ?? ''
        if (url.pathname === '/sair' && req.method === 'POST') {
          encerrarSessaoCelular(cookie)
          res.setHeader('Set-Cookie', 'iris=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0')
          res.writeHead(204).end()
          return
        }
        const usuario = sessaoCelular(cookie)
        if (!usuario) {
          res.writeHead(403).end()
          return
        }
        // O celular vê o mesmo que a conta veria na central: convidado, só os
        // grupos liberados e nenhum histórico.
        const visiveis = camerasVisiveis(usuario)
        const ve = (id: string): boolean => !visiveis || visiveis.has(id)
        const veEventos = pode(usuario.papel, 'eventos.ver')
        if (url.pathname === '/seguranca' && req.method === 'GET') {
          const v = this.vigia()
          res.writeHead(200, { 'content-type': 'application/json' }).end(
            JSON.stringify({
              modo: v.modo,
              erro: v.erro,
              cameras: v.cameras
                .filter((c) => ve(c.id))
                .map((c) => ({
                  ...c,
                  nome: this.central.listar().find((x) => x.id === c.id)?.nome ?? 'Câmera'
                })),
              grupoArmado: v.grupos ?? [],
              // Convidado não vê quem está cadastrado nem o histórico.
              reconhecimento: veEventos && this.comandos ? this.comandos.reconhecimento() : null,
              grupos: listarGrupos()
                .filter((g) => g.cameras.some(ve))
                .map(({ id, nome, cor, privacidade }) => ({ id, nome, cor, privacidade })),
              pode: {
                armar: pode(usuario.papel, 'protecao.armar'),
                privacidade: pode(usuario.papel, 'privacidade'),
                aprovar: pode(usuario.papel, 'aprovar.nivel3'),
                cameras: pode(usuario.papel, 'cameras.gerenciar')
              },
              aprovacoes:
                this.comandos && pode(usuario.papel, 'aprovar.nivel3')
                  ? this.comandos.aprovacoes()
                  : [],
              eventos: (veEventos ? v.eventos.slice(0, 50) : []).map((e) => ({
                id: e.id,
                momento: e.momento,
                camera: e.camera,
                texto: e.texto,
                temImagem: !!e.imagem
              }))
            })
          )
          return
        }
        if (url.pathname === '/dia' && req.method === 'GET') {
          const vazio = { clima: null, noticias: [] }
          void (this.comandos?.dia() ?? Promise.resolve(vazio))
            .catch(() => vazio)
            .then((d) =>
              res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(d))
            )
          return
        }
        if (url.pathname.startsWith('/evento/') && req.method === 'GET') {
          const evento = this.vigia().eventos.find((e) => e.id === url.pathname.slice(8))
          if (!veEventos || !evento?.imagem) {
            res.writeHead(404).end()
            return
          }
          res
            .writeHead(200, { 'content-type': 'image/jpeg' })
            .end(Buffer.from(evento.imagem.replace(/^data:image\/jpeg;base64,/, ''), 'base64'))
          return
        }
        if (url.pathname === '/push/chave' && req.method === 'GET') {
          try {
            const key = chavePublicaPush()
            res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ key }))
          } catch {
            res.writeHead(503).end()
          }
          return
        }
        if (url.pathname === '/push/inscrever' && req.method === 'POST') {
          let corpo = ''
          req.on('data', (d) => {
            corpo += d
            if (corpo.length > 5000) req.destroy()
          })
          req.on('end', () => {
            try {
              if (!sessaoCelular(cookie)) throw new Error('Acesso revogado.')
              const d = JSON.parse(corpo)
              cadastrarPush(d.subscription, d.nome, usuario.id)
              res.writeHead(200, { 'content-type': 'application/json' }).end('{}')
            } catch (e) {
              res
                .writeHead(400, { 'content-type': 'application/json' })
                .end(JSON.stringify({ erro: (e as Error).message }))
            }
          })
          return
        }
        if (url.pathname === '/conversa' && req.method === 'POST') {
          let corpo = ''
          req.on('data', (d) => {
            corpo += d
            if (corpo.length > 24_000) req.destroy()
          })
          req.on('end', async () => {
            const responder = (status: number, dados: object): void =>
              void res
                .writeHead(status, { 'content-type': 'application/json' })
                .end(JSON.stringify(dados))
            try {
              const quem = sessaoCelular(cookie)
              if (!quem || !this.comandos) return responder(403, { erro: 'Acesso revogado.' })
              if (!pode(quem.papel, 'assistente.usar'))
                throw new Error('Sua conta não usa o assistente.')
              // Só user/assistant, curtas e as 10 últimas: nada de "system" vindo do celular.
              const bruto = JSON.parse(corpo) as unknown
              const historico = (Array.isArray(bruto) ? bruto : [])
                .filter(
                  (m): m is { role: 'user' | 'assistant'; content: string } =>
                    !!m &&
                    (m.role === 'user' || m.role === 'assistant') &&
                    typeof m.content === 'string' &&
                    !!m.content.trim()
                )
                .slice(-10)
                .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }))
              if (historico.at(-1)?.role !== 'user') throw new Error('Escreva uma pergunta.')
              if (this.conversando) throw new Error('Ainda respondendo a pergunta anterior.')
              this.conversando = true
              try {
                responder(200, { texto: await this.comandos.conversar(historico, quem) })
              } finally {
                this.conversando = false
              }
            } catch (e) {
              responder(400, { erro: (e as Error).message })
            }
          })
          return
        }
        // Cadastrar câmera pelo celular (só quem gerencia câmeras, como no PC).
        // A busca roda no PC, que é quem está na rede de casa e tem socket cru.
        if (url.pathname === '/cameras/procurar' && req.method === 'GET') {
          if (!pode(usuario.papel, 'cameras.gerenciar')) {
            res.writeHead(403).end()
            return
          }
          const ja = new Set(this.central.listar().map((c) => c.endereco))
          void procurarCameras()
            .then((achados) =>
              achados.filter((a) => a.tipo !== 'desconhecido' && !ja.has(a.url)).slice(0, 12)
            )
            .catch(() => [])
            .then((achados) =>
              res
                .writeHead(200, { 'content-type': 'application/json' })
                .end(JSON.stringify(achados.map(({ url: u, tipo }) => ({ url: u, tipo }))))
            )
          return
        }
        if (url.pathname === '/cameras' && req.method === 'POST') {
          let corpo = ''
          req.on('data', (d) => {
            corpo += d
            if (corpo.length > 4000) req.destroy()
          })
          req.on('end', async () => {
            const responder = (status: number, dados: object): void =>
              void res
                .writeHead(status, { 'content-type': 'application/json' })
                .end(JSON.stringify(dados))
            try {
              const quem = sessaoCelular(cookie)
              if (!quem) return responder(403, { erro: 'Acesso revogado.' })
              if (!pode(quem.papel, 'cameras.gerenciar'))
                throw new Error('Sua conta não cadastra câmeras.')
              const d = JSON.parse(corpo) as Record<string, unknown>
              // Sempre câmera nova de REDE: editar e remover continuam no PC.
              const nova = this.central.salvar({
                id: '',
                tipo: 'rede',
                nome: String(d.nome ?? ''),
                ambiente: String(d.ambiente ?? ''),
                endereco: String(d.endereco ?? '')
              })
              await this.central.conectar(nova.id).catch(() => {})
              responder(200, { ok: true, nome: nova.nome })
            } catch (e) {
              responder(400, { erro: (e as Error).message })
            }
          })
          return
        }
        if (url.pathname === '/acao' && req.method === 'POST') {
          let corpo = ''
          req.on('data', (d) => {
            corpo += d
            if (corpo.length > 2000) req.destroy()
          })
          req.on('end', async () => {
            const responder = (status: number, dados: object): void =>
              void res
                .writeHead(status, { 'content-type': 'application/json' })
                .end(JSON.stringify(dados))
            try {
              // A sessão pode ter sido revogada enquanto o corpo chegava.
              const quem = sessaoCelular(cookie)
              if (!quem || !this.comandos) return responder(403, { erro: 'Acesso revogado.' })
              const d = JSON.parse(corpo) as Record<string, unknown>
              const exigirDoCelular = (acao: Parameters<typeof pode>[1]): void => {
                if (!pode(quem.papel, acao)) throw new Error('Sua conta não pode fazer isso.')
              }
              if (d.tipo === 'armar') {
                exigirDoCelular('protecao.armar')
                const grupos = Array.isArray(d.grupos) ? d.grupos.map(String).slice(0, 50) : []
                await this.comandos.armar(grupos)
              } else if (d.tipo === 'desarmar') {
                exigirDoCelular('protecao.armar')
                this.comandos.desarmar()
              } else if (d.tipo === 'privacidade') {
                exigirDoCelular('privacidade')
                this.comandos.privacidade(String(d.id), d.ligar === true, quem)
              } else if (d.tipo === 'aprovar') {
                exigirDoCelular('aprovar.nivel3')
                const r = this.comandos.responder(
                  String(d.id),
                  d.ok === true,
                  quem,
                  String(d.pin ?? '')
                )
                if (!r.ok) throw new Error(r.erro)
              } else throw new Error('Comando desconhecido.')
              responder(200, {})
            } catch (e) {
              responder(400, { erro: (e as Error).message })
            }
          })
          return
        }
        if (url.pathname === '/visao' && req.method === 'GET') {
          const jpeg = veEventos ? this.comandos?.imagemVisao() : null
          if (!jpeg) {
            res.writeHead(404).end()
            return
          }
          res.writeHead(200, { 'content-type': 'image/jpeg' }).end(jpeg)
          return
        }
        if (url.pathname === '/estado' && req.method === 'GET') {
          res.writeHead(200, { 'content-type': 'application/json' }).end(
            JSON.stringify(
              this.central
                .listar()
                .filter((c) => ve(c.id))
                .map((c) => {
                  const q = this.central.quadro(c.id)
                  return {
                    id: c.id,
                    nome: c.nome,
                    ambiente: c.ambiente,
                    sinal: !!q && !q.foto && Date.now() - q.momento < 6000
                  }
                })
            )
          )
          return
        }
        if (url.pathname.startsWith('/frame/') && req.method === 'GET') {
          const idQuadro = url.pathname.slice(7)
          const q = ve(idQuadro) ? this.central.quadro(idQuadro) : null
          if (!q || q.foto || Date.now() - q.momento > 6000) {
            res.writeHead(410).end()
            return
          }
          res.writeHead(200, { 'content-type': 'image/jpeg' }).end(Buffer.from(q.jpeg, 'base64'))
          return
        }
        res.writeHead(404).end()
      }
    )
    const cert = httpServer((_req, res) => {
      res
        .writeHead(200, {
          'content-type': 'application/x-x509-ca-cert',
          'content-disposition': 'attachment; filename="Iris-Camera-Local.cer"'
        })
        .end(new X509Certificate(tls.raiz).raw)
    })
    this.servidor = server
    this.certificado = cert
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(8798, ip, resolve)
      })
      await new Promise<void>((resolve, reject) => {
        cert.once('error', reject)
        cert.listen(8799, ip, resolve)
      })
      if (ciclo !== this.ciclo) throw new Error('Acesso cancelado.')
      gravarConfig('acessoCelular', {
        ip,
        usuarioId,
        segredo: safeStorage.encryptString(this.segredo).toString('base64')
      })
      const url = `${origem}/#${this.segredo}`
      return {
        url,
        qr: await QRCode.toString(url, { type: 'svg' }),
        certificadoQr: await QRCode.toString(`http://${ip}:8799/`, { type: 'svg' }),
        impressao: tls.impressao
      }
    } catch (e) {
      if (ciclo === this.ciclo) this.parar()
      throw e
    }
  }
}
