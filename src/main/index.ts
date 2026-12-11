import {
  app,
  shell,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  nativeImage,
  ipcMain,
  Notification,
  dialog
} from 'electron'
import { join } from 'path'
import { randomUUID } from 'crypto'
import { mkdir, writeFile } from 'fs/promises'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions'
import icon from '../../resources/icon.png?asset'
import { conversar } from './llm'
import {
  vigiarFoco,
  pararVigiaFoco,
  janelaEmFoco,
  primeiraLeitura,
  catalogo,
  ligarForaDeCasa
} from './ferramentas'
import { rotular, usoHoje, lerConfig, gravarConfig, listarTarefas } from './banco'
import si from 'systeminformation'
import { noticias } from './web'
import { Vigilancia } from './vigilancia'
import { AcessoRemoto, enderecosPrivados } from './acessoRemoto'
import { avisarContas, removerPush } from './notificacoesCelular'
import { criarCentralCameras } from './centralCameras'
import type { CameraSalva } from '../shared/cameras'
import { ajustarRitmo, aoMudarFala, aquecerVoz, falar, pararFala } from './voz'
import { clima } from './clima'
import { ouvidoFrio, transcrever } from './ouvido'
import { GATILHOS, iniciarGatilhos, pararGatilhos } from './gatilhos'
import {
  cadastrarRosto,
  registrarEventoVisual,
  eventosVisuais,
  limparSeguranca,
  decisoes,
  esquecerRosto,
  eventosVigilancia,
  registrar,
  rostosCadastrados,
  listarEventosPerimetro,
  salvarEventoPerimetro,
  registrarAprovacao,
  aprovacoesRecentes,
  removerCameraDosGrupos,
  usuariosBanco
} from './banco'
import { relatorioCsv } from './relatorio'
import { estadoNuvem, iniciarNuvem, restaurarDaNuvem, sincronizarAgora } from './nuvem'
import {
  ajustarBloqueio,
  bloquear,
  confirmarAdmin,
  confirmarPinDe,
  exigirDe,
  criarAdminInicial,
  criarUsuario,
  desbloquearComPin,
  entrarComSenha,
  estadoAcesso,
  exigir,
  listarSessoesCelular,
  listarUsuarios,
  ouvirAcesso,
  pode,
  protegido,
  registrarAtividade,
  removerUsuario,
  revogarSessaoCelular,
  trocarCredencial,
  usuarioAtual,
  quemEstaNoPainel,
  verificarOcioso,
  type Usuario
} from './acesso'
import {
  camerasEmPrivacidade,
  camerasVisiveis,
  definirGruposConvidado,
  definirPrivacidadeGrupo,
  gruposDoConvidado,
  listarGrupos,
  removerGrupo,
  salvarGrupo
} from './grupos'
import { iniciarFila, pararFila } from './fila'
import { conectar, desconectarCamera, erroCamera, procurarCameras, testarEndereco } from './camera'
import { abrirServidor, abrirServidorSeguro, fecharServidor } from './servidor'
import {
  abrirPainelSeguranca,
  leituraAtual,
  registrarTransporte,
  reportarPresenca,
  type Leitura
} from './presenca'
import { gravar, ler, lerTudo, primeiraExecucao } from './config'
import { desconhecidosReais } from '../shared/vigilancia'

let janela: BrowserWindow | null = null
const central = criarCentralCameras(
  () => (lerConfig('centralCameras') as CameraSalva[] | null) ?? [],
  (cameras) => gravarConfig('centralCameras', cameras),
  (quadro) => {
    // Convidado só recebe quadro das câmeras dos grupos liberados para ele.
    const visiveis = camerasVisiveis(quemEstaNoPainel())
    if (visiveis && !visiveis.has(quadro.id)) return
    if (janela && !janela.isDestroyed()) janela.webContents.send('central:frame', quadro)
  }
)
const vigilancia = new Vigilancia(central)
ligarForaDeCasa(() => {
  const e = vigilancia.estado()
  return { modo: e.modo, protegidas: e.cameras.length, erro: e.erro }
})
/**
 * A última imagem do visor, só em memória, para o celular. Existe apenas com
 * "Guardar miniaturas" ligado (o consentimento que já valia para o histórico)
 * e vence junto com a leitura: sensor parado, imagem some.
 */
let visaoCelular: { jpeg: Buffer; momento: number } | null = null
let leituraEm = 0

const remoto = new AcessoRemoto(central, () => vigilancia.estado(), {
  reconhecimento: () => {
    const l = leituraAtual()
    const sensor = l.rostos >= 0
    return {
      sensor,
      rostos: Math.max(0, l.rostos),
      desconhecidos: l.desconhecidos,
      conhecidos: l.conhecidos,
      autorizados: rostosCadastrados().map((r) => r.nome),
      alarmes: eventosVigilancia(10).map((e) => ({ momento: e.momento, texto: e.resultado })),
      momento: sensor ? leituraEm : 0,
      temImagem: sensor && !!visaoCelular && Date.now() - visaoCelular.momento < 8000
    }
  },
  imagemVisao: () =>
    visaoCelular && leituraAtual().rostos >= 0 && Date.now() - visaoCelular.momento < 8000
      ? visaoCelular.jpeg
      : null,
  armar: (grupos) => vigilancia.armar(false, grupos),
  desarmar: () => vigilancia.desarmar(),
  privacidade: (id, ligar, quem) => aplicarPrivacidade(id, ligar, quem),
  aprovacoes: () =>
    [...pendentes].map(([id, p]) => ({
      id,
      acao: p.acao,
      nivel: p.nivel,
      solicitante: p.solicitante
    })),
  // Aprovar pelo celular pede o PIN da conta, sempre. Recusar não.
  responder: (id, ok, quem, pin) => {
    if (!ok) return responderPendente(id, false, null)
    try {
      return responderPendente(id, true, exigirDe(confirmarPinDe(quem, pin), 'aprovar.nivel3'))
    } catch (e) {
      return { ok: false, erro: (e as Error).message }
    }
  },
  /**
   * Íris no celular. Lista FECHADA de ferramentas de leitura (como nos gatilhos):
   * nada de PowerShell, abrir programa, ler pastas do PC ou capturar a tela à
   * distância. Origem 'remoto' soma no risco, e o que pedir confirmação morre
   * aqui: quem age é quem está no computador.
   */
  dia: async () => ({ clima: await clima().catch(() => null) }),
  conversar: async (historico) => {
    conversando = true
    try {
      return await conversar(historico, {
        origem: 'remoto',
        ferramentas: FERRAMENTAS_CELULAR,
        aoReceberTexto: () => {},
        aoUsarFerramenta: () => {},
        aoGerarVisual: () => {},
        aoDetectarInjecao: () => {},
        aoPedirAprovacao: async () => false
      })
    } finally {
      conversando = false
    }
  }
})

const FERRAMENTAS_CELULAR = new Set([
  'hora_atual',
  'buscar_web',
  'estoque_consultar',
  'minhas_estatisticas',
  'meu_consumo',
  'lembrancas',
  'minhas_preferencias',
  'minhas_tarefas',
  'estado_do_pc',
  'processos_pesados',
  'mostrar_eventos',
  'mostrar_noticias',
  'clima',
  'resumo_do_dia'
])

/** Privacidade por grupo: do painel (quem = undefined) ou do celular (quem = dono da sessão). */
function aplicarPrivacidade(id: string, ligar: boolean, quem?: Usuario): void {
  const afetadas = definirPrivacidadeGrupo(id, ligar, quem)
  vigilancia.atualizarEscopo()
  if (ligar) for (const c of afetadas) central.parar(c)
}

/**
 * Fecha um pedido de aprovação, venha a resposta do painel, do celular ou do
 * tempo esgotado. O painel é avisado para tirar o modal da tela.
 */
function responderPendente(
  id: string,
  ok: boolean,
  aprovador: Usuario | null,
  status: 'aprovada' | 'recusada' | 'expirada' = ok ? 'aprovada' : 'recusada'
): { ok: boolean; erro?: string } {
  const p = pendentes.get(id)
  if (!p) return { ok: false, erro: 'Este pedido já foi respondido ou expirou.' }
  pendentes.delete(id)
  registrarAprovacao({
    id,
    acao: p.acao,
    nivel: p.nivel,
    solicitado_por: p.solicitante,
    aprovado_por: aprovador?.login ?? null,
    status
  })
  p.resolver(ok)
  if (janela && !janela.isDestroyed()) janela.webContents.send('aprovacao:encerrada', id)
  return { ok: true }
}
function sairDoMosaico(): void {
  for (const c of central.listar()) if (!vigilancia.protegido(c.id)) central.parar(c.id)
}
function exigirDesarmado(id: string): void {
  if (vigilancia.protegido(id)) throw new Error('Desarme a proteção antes de alterar esta câmera.')
}
let tray: Tray | null = null // module-scope de propósito: se for local, o GC come o ícone
let saindoDeVerdade = false
let falhasInterface: number[] = []

/**
 * Um turno de chat está no ar? É o que impede o gatilho de disparar uma
 * segunda chamada ao provedor por cima da sua.
 */
let conversando = false

/**
 * O botão de mudo mora no renderer, mas quem fala num gatilho é o main — e
 * com a janela escondida não existe renderer nenhum pra consultar. Sem este
 * espelho, silenciar a Íris silenciaria tudo MENOS a única fala que você não
 * pediu, que é o pior jeito possível de um mudo funcionar.
 */
let vozMuda = false

// Erro solto no processo principal vira log, não a janela "A JavaScript error
// occurred" na cara de quem está vendo a Íris (câmera que cai, janela fechando).
// ponytail: engole o erro e segue; se precisar de rastro, gravar em arquivo em vez de só console.
process.on('uncaughtException', (e) => console.error('[erro não tratado]', e))
process.on('unhandledRejection', (e) => console.error('[promessa rejeitada]', e))

// ---------- instância única ----------
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => mostrarJanela())

  // O vigia sobe AQUI, antes do whenReady, e não lá embaixo: spawn +
  // Add-Type levam quase um segundo e precisam terminar antes da janela da
  // Íris roubar o foco, senão a primeira leitura é a própria Íris e a
  // PRIMEIRA pergunta da sessão fica sem resposta. Disparando no
  // carregamento do módulo, sobra a janela inteira de boot.
  vigiarFoco()
}

// ---------- janela ----------
function criarJanela(): void {
  janela = new BrowserWindow({
    width: 1380,
    height: 900,
    minWidth: 700,
    minHeight: 560,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#101216', // evita o flash branco antes do React montar

    /**
     * A barra de título nativa do Windows é clara e não pertence ao mundo
     * fosco do app — era a única peça na tela que denunciava "isto é um
     * Electron". 'hidden' + overlay mantém os botões NATIVOS de minimizar,
     * maximizar e fechar (que é o que o usuário do Windows espera e o que
     * um titlebar desenhado na mão sempre erra), só que pintados na chapa.
     *
     * A altura casa com a barra de status do renderer, então os três botões
     * caem DENTRO dela em vez de criar uma segunda faixa. Mexer numa exige
     * mexer na outra.
     */
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#14171d', symbolColor: '#bdc2cc', height: 40 },
    // Em todo sistema: sem isto o Windows mostrava o átomo do electron.exe na barra.
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      backgroundThrottling: false
    }
  })
  const conteudo = janela.webContents
  conteudo.on('render-process-gone', (_e, detalhes) => {
    sairDoMosaico()
    if (!vigilancia.ativo() || saindoDeVerdade || detalhes.reason === 'clean-exit') return
    falhasInterface = falhasInterface.filter((t) => Date.now() - t < 60000)
    falhasInterface.push(Date.now())
    if (falhasInterface.length > 3) return
    setTimeout(() => {
      if (!saindoDeVerdade && vigilancia.ativo() && !conteudo.isDestroyed()) conteudo.reload()
    }, 2000)
  })
  janela.webContents.on('did-start-loading', () => sairDoMosaico())

  /**
   * Espera o vigia ler a janela ANTES de aparecer.
   *
   * Sem isto, a Íris aparecia, roubava o foco, e a leitura que chegava
   * logo depois era ela mesma — descartada, com razão. Resultado: a
   * PRIMEIRA pergunta da sessão respondia "não sei o que você está
   * fazendo" e só a segunda acertava.
   *
   * Custa até 2s no boot frio (o teto do primeiraLeitura), e some atrás do
   * carregamento do React, que demora mais que isso.
   */
  janela.on('ready-to-show', async () => {
    await primeiraLeitura
    janela?.show()
  })

  // o X esconde, não mata
  janela.on('close', (e) => {
    if (!saindoDeVerdade) {
      e.preventDefault()
      janela?.hide()
    }
  })

  janela.webContents.setWindowOpenHandler((details) => {
    // Só web. Link vindo de notícia ou busca é escrito por estranhos, e
    // openExternal com file:, ms-msdt: e afins executa coisas no Windows.
    try {
      if (['https:', 'http:'].includes(new URL(details.url).protocol))
        void shell.openExternal(details.url)
    } catch {
      // URL inválida: ignora
    }
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    janela.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    janela.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function mostrarJanela(): void {
  if (!janela) return criarJanela()
  janela.show()
  janela.focus()
}

function alternarJanela(): void {
  if (janela?.isVisible() && janela.isFocused()) janela.hide()
  else mostrarJanela()
}

/**
 * Registra o atalho global, devolvendo se pegou.
 *
 * O try/catch não é decoração: o acelerador vem de um campo de TEXTO na tela
 * de configurações, e o `register` do Electron LANÇA em string inválida —
 * "Ctrl Space" sem o '+', por exemplo. Sem isto, um erro de digitação numa
 * caixinha derruba o processo main inteiro e o app some da bandeja.
 *
 * Falhou? Volta pro Control+Space. Ficar sem atalho nenhum é pior que ficar
 * com o antigo: a Íris vive escondida, e o atalho é como se chega nela.
 */
function registrarAtalho(acelerador: string): boolean {
  globalShortcut.unregisterAll()
  try {
    if (globalShortcut.register(acelerador, alternarJanela)) return true
    console.warn(`${acelerador} já está em uso por outro programa`)
  } catch {
    console.warn(`${acelerador} não é um atalho válido`)
  }

  if (acelerador !== 'Control+Space') return registrarAtalho('Control+Space')
  return false
}

// ---------- bandeja ----------
function criarTray(): void {
  const img = nativeImage.createFromPath(icon).resize({ width: 16, height: 16 })
  tray = new Tray(img)
  tray.setToolTip('I.R.I.S')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Abrir  (${ler('atalho')})`, click: mostrarJanela },
      // A bandeja é o caminho de quem está com a janela fechada — e é
      // exatamente quem precisa olhar a câmera sem ter que abrir o chat.
      { label: 'Segurança', click: () => abrirPainelSeguranca() },
      { type: 'separator' },
      {
        label: 'Iniciar com o Windows',
        type: 'checkbox',
        checked: app.getLoginItemSettings().openAtLogin,
        click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked })
      },
      { type: 'separator' },
      {
        label: 'Desligar Íris',
        click: () => {
          saindoDeVerdade = true
          app.quit()
        }
      }
    ])
  )
  tray.on('click', alternarJanela)
}

// ---------- avisos dos gatilhos ----------

/**
 * Avisos que aconteceram com a janela fechada.
 *
 * A Íris vive na bandeja: a maior parte dos disparos acontece sem renderer
 * pra receber o evento. Sem esta fila o aviso existiria só como notificação
 * do Windows — some em 5 segundos e nunca entra na conversa, então abrir a
 * janela depois mostraria um histórico que mente por omissão.
 *
 * Teto de 20 porque isto é um buffer, não um segundo banco: quem quiser o
 * registro completo lê a tabela `execucoes`, onde todo disparo é gravado.
 */
const avisosPendentes: Aviso[] = []

function entregarAviso(aviso: Aviso): void {
  const visivel = janela && !janela.isDestroyed() && janela.isVisible()

  if (visivel) janela!.webContents.send('gatilho:aviso', aviso)
  else {
    avisosPendentes.push(aviso)
    if (avisosPendentes.length > 20) avisosPendentes.shift()
  }

  if (!vozMuda) falar(aviso.texto)

  /**
   * A notificação é o caminho principal, não um extra: com a janela na
   * bandeja ela é a única coisa que aparece. O clique abre a Íris, que é
   * onde o texto inteiro está — o body é cortado porque o Windows trunca
   * sem avisar de qualquer jeito.
   */
  if (Notification.isSupported()) {
    const n = new Notification({ title: 'I.R.I.S', body: aviso.texto.slice(0, 200) })
    n.on('click', mostrarJanela)
    n.show()
  }
}

// ---------- pedidos do main pra janela ----------

/**
 * Capturas de rosto em aberto: id → resolve. Mesmo desenho das aprovações —
 * a resposta chega num IPC separado, depois que o handler já retornou.
 */
const capturas = new Map<string, (v: number[] | string) => void>()

/** Sem isto uma janela fechada no meio deixa a ferramenta pendurada pra sempre. */
const TIMEOUT_CAPTURA = 8000

function ligarTransporte(): void {
  registrarTransporte({
    capturarRosto: () =>
      new Promise((resolve) => {
        const viva = janela && !janela.isDestroyed()
        if (!viva) return resolve('a janela da Íris está fechada — a câmera não está rodando')

        const id = randomUUID()
        capturas.set(id, resolve)
        janela!.webContents.send('rosto:capturar', id)

        setTimeout(() => {
          if (capturas.delete(id)) resolve('a câmera não respondeu a tempo')
        }, TIMEOUT_CAPTURA)
      }),

    cameraMudou: (ligada: boolean) => janela?.webContents.send('camera:mudou', ligada),

    galeriaMudou: () => janela?.webContents.send('galeria:mudou'),

    abrirSeguranca: () => {
      // Aparecer ANTES de mandar o evento: com a janela na bandeja o painel
      // abriria numa janela invisível, e a ferramenta responderia que abriu.
      mostrarJanela()

      const wc = janela?.webContents
      if (!wc) return

      /**
       * Se a janela ACABOU de nascer, o renderer ainda não existe e um
       * `send` agora cai no vazio — a janela abre no chat e o painel nunca
       * aparece. É o caminho da bandeja com o app fechado, que é justamente
       * o de quem quer só olhar a câmera.
       */
      if (wc.isLoading()) wc.once('did-finish-load', () => wc.send('abrir:seguranca'))
      else wc.send('abrir:seguranca')
    },

    abrirPorta: () => {
      mostrarJanela()
      const wc = janela?.webContents
      if (!wc) return
      if (wc.isLoading()) wc.once('did-finish-load', () => wc.send('abrir:porta'))
      else wc.send('abrir:porta')
    }
  })
}

// ---------- vigilância (2.6) ----------

/**
 * Avisa quando aparece alguém que não está no cadastro.
 *
 * Duas travas contra o alarme que ninguém lê:
 *
 *   - CONFIRMAÇÃO: precisa aparecer em 2 leituras seguidas (3s). Um frame
 *     borrado, alguém passando de costas ou o vizinho atravessando o
 *     enquadramento não viram evento.
 *   - SILÊNCIO: 5 min entre avisos. Sem isto, um desconhecido parado em
 *     frente à câmera gera um aviso a cada 1,5s — 200 notificações por
 *     meia hora, e a próxima de verdade chega num app que você já silenciou.
 *
 * O que vai pro log é a CONTAGEM, nunca a identidade: "1 pessoa não
 * cadastrada". O sistema não sabe quem era, e é isso que o mantém do lado
 * legal de filmar terceiro que não consentiu.
 */
const SILENCIO_VIGIA = 300_000
const CONFIRMACOES = 2

let seguidas = 0
let ultimoAlarme = 0
let conhecidosVistos = { n: 0, em: 0 }

function vigiar(l: Leitura): void {
  if (l.conhecidos.length) conhecidosVistos = { n: l.conhecidos.length, em: Date.now() }
  const recentes = Date.now() - conhecidosVistos.em < 15_000 ? conhecidosVistos.n : 0
  if (desconhecidosReais(l, recentes) <= 0) {
    seguidas = 0
    return
  }

  seguidas++
  if (seguidas < CONFIRMACOES) return
  if (Date.now() - ultimoAlarme < SILENCIO_VIGIA) return
  ultimoAlarme = Date.now()

  const quem = l.conhecidos.length ? ` (com ${l.conhecidos.join(', ')})` : ''
  const texto = `Vigilância: ${l.desconhecidos === 1 ? '1 pessoa não cadastrada' : `${l.desconhecidos} pessoas não cadastradas`} em frente à câmera${quem}.`

  const id = registrar({
    ferramenta: 'vigilancia:desconhecido',
    argumentos: `desconhecidos=${l.desconhecidos} conhecidos=${l.conhecidos.length}`,
    resultado: texto,
    erro: false,
    duracao: 0
  })

  entregarAviso({ id, texto, gatilho: 'vigilância', momento: new Date().toISOString() })
  // E no celular de quem pode ver eventos: antes este alerta ficava só no PC, e
  // fora de casa (o caso que importa) ninguém via. Contagem, nunca identidade.
  const contas = new Set(
    usuariosBanco()
      .filter((u) => u.ativo && pode(u.papel, 'eventos.ver'))
      .map((u) => u.id)
  )
  avisarContas(contas, {
    title: 'I.R.I.S · Alerta de presença',
    body: texto.replace(/^Vigilância: /, ''),
    id: `presenca-${id}`
  }).catch(() => {})
}

// ---------- ponte com o renderer ----------

// Aprovações em aberto: id → resolve da Promise. Fica no escopo do módulo
// porque a resposta chega num evento IPC separado, depois que o handler
// que criou a Promise já retornou.
// Guarda também o nível e quem pediu: nível 3 só fecha com um Admin, e toda
// resposta vira uma linha em aprovacoes_assistente (quem pediu, quem aprovou).
const pendentes = new Map<
  string,
  { resolver: (ok: boolean) => void; nivel: number; acao: string; solicitante: string }
>()

function registrarIPC(): void {
  ipcMain.handle('central:listar', () => {
    const visiveis = camerasVisiveis(quemEstaNoPainel())
    return visiveis ? central.listar().filter((c) => visiveis.has(c.id)) : central.listar()
  })
  ipcMain.handle('central:salvar', (_e, camera: CameraSalva) => {
    exigir('cameras.gerenciar')
    exigirDesarmado(camera.id)
    return central.salvar(camera)
  })
  ipcMain.handle('central:remover', (_e, id: string) => {
    exigir('cameras.gerenciar')
    exigirDesarmado(id)
    removerCameraDosGrupos(id)
    return central.remover(id)
  })
  ipcMain.handle(
    'central:conectar',
    protegido('cameras.operar', (_e, id: string) => {
      if (camerasEmPrivacidade().has(id))
        throw new Error(
          'Esta câmera está num grupo em privacidade. Desligue a privacidade do grupo para conectar.'
        )
      return central.conectar(id)
    })
  )
  ipcMain.handle('central:parar', (_e, id: string) => {
    exigir('cameras.operar')
    exigirDesarmado(id)
    return central.parar(id)
  })
  ipcMain.handle('central:pararTudo', () => {
    exigir('protecao.armar')
    vigilancia.desarmar()
    central.pararTudo()
  })
  ipcMain.handle('central:sair', sairDoMosaico)
  ipcMain.handle('central:quadro', (_e, id: string) => {
    const visiveis = camerasVisiveis(quemEstaNoPainel())
    return visiveis && !visiveis.has(id) ? null : central.quadro(id)
  })
  ipcMain.on('central:falhaWebcam', (_e, id: string, sessao: string, permissao: boolean) =>
    central.falhaWebcam(id, sessao, permissao)
  )
  ipcMain.on('central:webcam', (_e, id: string, sessao: string, jpeg: string) =>
    central.receberWebcam(id, sessao, jpeg)
  )
  ipcMain.handle('vigilancia:estado', () => {
    const e = vigilancia.estado()
    const quem = quemEstaNoPainel()
    // Convidado não vê histórico de eventos (tabela de papéis, seção 2).
    return quem && !pode(quem.papel, 'eventos.ver') ? { ...e, eventos: [] } : e
  })
  ipcMain.handle(
    'vigilancia:salvar',
    protegido('protecao.areas', (_e, valor) => vigilancia.salvar(valor))
  )
  // Sem grupos = a casa toda; com grupos = só as câmeras deles (Fora de casa por grupo).
  ipcMain.handle(
    'vigilancia:armar',
    protegido('protecao.armar', (_e, grupos?: string[]) => vigilancia.armar(false, grupos ?? []))
  )

  // ---- grupos de câmeras (MELHORIAS, etapas 3 e 4)
  ipcMain.handle('grupos:listar', () => {
    const visiveis = camerasVisiveis(quemEstaNoPainel())
    // Convidado enxerga só os grupos que contêm câmeras liberadas para ele.
    return visiveis
      ? listarGrupos().filter((g) => g.cameras.some((c) => visiveis.has(c)))
      : listarGrupos()
  })
  ipcMain.handle('grupos:salvar', (_e, grupo) =>
    salvarGrupo(grupo, (id) => central.listar().some((c) => c.id === id))
  )
  ipcMain.handle('grupos:remover', (_e, id: string) => {
    removerGrupo(id)
    vigilancia.atualizarEscopo()
  })
  /**
   * Privacidade por grupo: as câmeras do grupo param e saem da análise do Fora
   * de casa na hora; as dos outros grupos continuam vigiando.
   */
  ipcMain.handle('grupos:privacidade', (_e, id: string, ligar: boolean) => {
    aplicarPrivacidade(id, ligar)
    return true
  })
  ipcMain.handle('grupos:convidado', (_e, usuarioId: string) => gruposDoConvidado(usuarioId))
  ipcMain.handle('grupos:definirConvidado', (_e, usuarioId: string, grupos: string[]) =>
    definirGruposConvidado(usuarioId, grupos)
  )
  ipcMain.handle(
    'vigilancia:desarmar',
    protegido('protecao.armar', () => vigilancia.desarmar())
  )
  ipcMain.handle(
    'vigilancia:limpar',
    protegido('eventos.apagar', () => vigilancia.limpar())
  )
  /**
   * Relatório de eventos em CSV: os alertas do Fora de casa (dentro da
   * retenção configurada) e o histórico do reconhecimento, numa tabela só.
   * Quem escolhe onde salvar é o usuário; nada sai do PC sem ele pedir.
   */
  ipcMain.handle('vigilancia:exportar', async () => {
    exigir('eventos.ver')
    const hoje = new Date().toISOString().slice(0, 10)
    const opcoes = {
      title: 'Exportar relatório de eventos',
      defaultPath: `iris-eventos-${hoje}.csv`,
      filters: [{ name: 'Planilha CSV', extensions: ['csv'] }]
    }
    const escolha = janela
      ? await dialog.showSaveDialog(janela, opcoes)
      : await dialog.showSaveDialog(opcoes)
    if (escolha.canceled || !escolha.filePath) return { cancelado: true as const }
    const perimetro = listarEventosPerimetro(vigilancia.ajustes().retencaoDias)
    const visuais = eventosVisuais(200)
    await writeFile(escolha.filePath, relatorioCsv(perimetro, visuais), 'utf8')
    return { caminho: escolha.filePath, linhas: perimetro.length + visuais.length }
  })
  ipcMain.handle(
    'vigilancia:repetir',
    protegido('eventos.ver', (_e, id: string) => vigilancia.repetir(id))
  )
  ipcMain.handle(
    'vigilancia:testar',
    protegido('celular.parear', () => vigilancia.testar())
  )
  ipcMain.handle(
    'vigilancia:removerCelular',
    protegido('usuarios.gerenciar', (_e, id: string) => removerPush(id))
  )
  ipcMain.handle('vigilancia:enderecos', enderecosPrivados)
  // O celular pareado fica ligado a quem gerou o QR: é a conta dele que entra.
  ipcMain.handle('vigilancia:abrirCelular', (_e, ip: string) =>
    remoto.abrir(ip, exigir('celular.parear').id)
  )
  ipcMain.handle('vigilancia:revogarCelular', () => {
    exigir('usuarios.gerenciar')
    vigilancia.cancelarAlertas('Acessos ao celular revogados.')
    remoto.revogar()
  })
  /**
   * O que a barra de status desenha. Os dois já estão prontos na memória do
   * main (o vigia mantém o foco, o SQLite responde em microssegundos), então
   * não há custo em o renderer perguntar de tempos em tempos.
   *
   * O 'caminho' do foco fica de fora de propósito: a UI não desenha caminho
   * de executável, e ele é a única parte que exporia estrutura de disco.
   */
  ipcMain.handle('estado:ler', () => {
    const foco = janelaEmFoco()
    return {
      foco: foco && { programa: foco.programa, titulo: foco.titulo },
      uso: usoHoje(),
      // Sai do catálogo e não de uma lista escrita na tela: a SINOPSE do
      // estado vazio ANUNCIA o que a Íris sabe fazer, e lista digitada à
      // mão vira mentira na primeira ferramenta nova.
      ferramentas: catalogo()
    }
  })

  ipcMain.handle('config:ler', () => lerTudo())
  ipcMain.handle('config:primeira', () => primeiraExecucao())

  // A tela de ajustes desenha um interruptor por gatilho, e a lista sai daqui
  // pelo mesmo motivo do `catalogo()`: lista escrita à mão no renderer vira
  // mentira no primeiro gatilho novo.
  ipcMain.handle('gatilhos:lista', () => GATILHOS.map((g) => g.nome))

  ipcMain.handle('config:gravar', (_e, chave: string, valor: unknown) => {
    exigir('ajustes')
    // O cast é a fronteira: o renderer manda string de um <input>, e o
    // `gravar` é quem sabe o tipo de cada chave. Validar de novo aqui seria
    // duplicar o esquema do config.ts em outro arquivo.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    gravar(chave as any, valor as any)

    // Os dois que precisam VALER AGORA e não no próximo boot. O resto é lido
    // por função a cada uso, então já vale sozinho.
    if (chave === 'atalho') return registrarAtalho(String(valor))
    if (chave === 'vozAtiva') {
      vozMuda = !valor
      if (vozMuda) pararFala()
    }
    // O processo da voz já está no ar e lê comandos do stdin: dá pra mudar a
    // velocidade sem matá-lo, então o slider vale na frase seguinte.
    if (chave === 'vozRitmo') ajustarRitmo()
    // Projeto novo ou chave nova: tenta sincronizar já, sem esperar o intervalo.
    if (chave === 'nuvemUrl' || chave === 'nuvemChave') void sincronizarAgora()
    return true
  })

  /**
   * A resposta ao pedido de aprovação. Nível 3 só fecha com um Admin: a própria
   * sessão, se quem está no painel é Admin, ou um Admin que confirma ali com
   * usuário e PIN. Credencial errada devolve o erro e o pedido continua aberto.
   */
  ipcMain.handle(
    'aprovacao:responder',
    (_e, id: string, ok: boolean, credencial?: { login: string; pin: string }) => {
      const p = pendentes.get(id)
      if (!p) return { ok: false, erro: 'Este pedido já foi respondido ou expirou.' }
      let aprovador: Usuario | null = null
      if (ok) {
        try {
          aprovador = p.nivel >= 3 ? confirmarAdmin(credencial) : exigir('assistente.usar')
        } catch (e) {
          return { ok: false, erro: (e as Error).message }
        }
      }
      return responderPendente(id, ok, aprovador)
    }
  )

  // ---- acesso: login, PIN, usuários e aparelhos (MELHORIAS, etapas 1 e 2)
  ipcMain.handle('acesso:estado', () => estadoAcesso())
  ipcMain.handle('acesso:configurar', (_e, dados) => criarAdminInicial(dados))
  ipcMain.handle('acesso:entrar', (_e, login: string, senha: string) =>
    entrarComSenha(login, senha)
  )
  ipcMain.handle('acesso:desbloquear', (_e, id: string, pin: string) => desbloquearComPin(id, pin))
  ipcMain.handle('acesso:bloquear', () => bloquear())
  ipcMain.on('acesso:atividade', () => registrarAtividade())
  ipcMain.handle('acesso:usuarios', () => listarUsuarios())
  ipcMain.handle('acesso:criarUsuario', (_e, dados) => criarUsuario(dados))
  ipcMain.handle('acesso:removerUsuario', (_e, id: string) => removerUsuario(id))
  ipcMain.handle('acesso:trocar', (_e, tipo: 'senha' | 'pin', atual: string, nova: string) =>
    trocarCredencial(tipo, atual, nova)
  )
  ipcMain.handle('acesso:sessoes', () => listarSessoesCelular())
  ipcMain.handle('acesso:revogarSessao', (_e, id: string) => revogarSessaoCelular(id))
  ipcMain.handle('acesso:bloqueioMinutos', (_e, minutos: number) => ajustarBloqueio(minutos))
  ipcMain.handle(
    'acesso:aprovacoes',
    protegido('usuarios.gerenciar', () => aprovacoesRecentes())
  )

  // ---- nuvem (Supabase): estado da sincronização e "sincronizar agora"
  ipcMain.handle(
    'nuvem:estado',
    protegido('ajustes', () => estadoNuvem())
  )
  ipcMain.handle(
    'nuvem:sincronizar',
    protegido('ajustes', () => sincronizarAgora())
  )

  // splice esvazia e devolve na mesma operação: se o renderer recarregar no
  // meio (F5 em dev), o pior caso é perder um aviso da tela — ele continua
  // na tabela `execucoes`.
  ipcMain.handle('gatilhos:drenar', () => avisosPendentes.splice(0))

  // O único julgamento que a Íris não consegue fazer sozinha: se o aviso
  // valeu a interrupção.
  ipcMain.on('gatilhos:rotular', (_e, id: number, util: boolean) => {
    if (usuarioAtual() && pode(usuarioAtual()!.papel, 'assistente.usar')) rotular(id, util)
  })

  /**
   * ipcMain.handle = o renderer chama e espera uma Promise.
   * O texto e os avisos de ferramenta chegam ANTES disso, por eventos
   * separados — o handle só resolve quando o loop inteiro termina.
   *
   * conversar() recebe um OBJETO com os dois callbacks, não uma função só.
   * (Era isso que causava "eventos.aoReceberTexto is not a function".)
   */
  ipcMain.handle('chat:enviar', async (evento, historico: ChatCompletionMessageParam[]) => {
    let solicitante: Usuario
    try {
      solicitante = exigir('assistente.usar')
    } catch (erro) {
      return { ok: false, erro: (erro as Error).message }
    }
    conversando = true
    try {
      const completo = await conversar(historico, {
        // evento.sender = a janela que chamou. Usar isso em vez de
        // janela.webContents evita erro se a janela sumir no meio do stream.
        aoReceberTexto: (pedaco) => evento.sender.send('chat:delta', pedaco),
        aoUsarFerramenta: (nome, args) => evento.sender.send('chat:ferramenta', nome, args),
        aoGerarVisual: (visual) => evento.sender.send('chat:visual', visual),

        // Único ponto do projeto onde o fluxo inverte: o main pergunta ao
        // renderer e fica esperando. A Promise só resolve quando chega o
        // 'aprovacao:resposta' com o mesmo id.
        aoDetectarInjecao: (ferramenta, achados) =>
          evento.sender.send('chat:injecao', ferramenta, achados),

        aoPedirAprovacao: (nome, args, risco) =>
          new Promise<boolean>((resolve) => {
            const id = randomUUID()
            const acao = `${nome} ${args}`
            pendentes.set(id, {
              resolver: resolve,
              nivel: risco.nivel,
              acao,
              solicitante: solicitante.login
            })
            evento.sender.send('aprovacao:pedido', id, nome, args, risco)
            // Nível 3 pedido por quem não é Admin: avisa o celular dos Admins,
            // que aprovam de lá com o PIN. O aviso não leva o comando.
            if (risco.nivel >= 3 && solicitante.papel !== 'admin') {
              const admins = new Set(
                usuariosBanco()
                  .filter((u) => u.ativo && u.papel === 'admin')
                  .map((u) => u.id)
              )
              avisarContas(admins, {
                title: 'I.R.I.S · Aprovação pedida',
                body: `${solicitante.nome} pediu uma ação de nível 3. Toque para responder.`,
                id: `aprovacao-${id}`
              }).catch(() => {})
            }

            // Sem timeout, uma janela fechada no meio trava o loop pra
            // sempre. O delete devolve false só se ninguém respondeu antes.
            setTimeout(() => responderPendente(id, false, null, 'expirada'), 120000)
          })
      })
      return { ok: true, texto: completo }
    } catch (erro) {
      // Rede, chave inválida, timeout do provedor... tudo cai aqui.
      // Devolve como valor em vez de throw pro renderer exibir bonito.
      return { ok: false, erro: (erro as Error).message }
    } finally {
      // finally e não depois do return: uma exceção deixaria o flag ligado
      // pra sempre e os gatilhos nunca mais rodariam nesta sessão.
      conversando = false
    }
  })

  // .on e não .handle: o renderer dispara e segue, não espera a fala acabar.
  ipcMain.on('voz:falar', (_e, texto: string) => falar(texto))
  // O orbe pulsa enquanto ela fala, e a frase atual vira legenda.
  // No will-quit o pararFala() roda com a janela já destruída.
  aoMudarFala((e) => {
    if (janela && !janela.isDestroyed()) janela.webContents.send('voz:estado', e)
  })
  ipcMain.on('voz:parar', () => pararFala())
  ipcMain.on('voz:mudo', (_e, mudo: boolean) => (vozMuda = mudo))
  ipcMain.handle('voz:ouvir', (_e, audio: Float32Array) => transcrever(audio))
  ipcMain.handle('voz:ouvidoFrio', () => ouvidoFrio())
  // "Seu dia": o que a Íris sabe de verdade agora (PC e fila de tarefas). Nada inventado.
  // Manchetes do dia (Tavily, modo notícias). Texto de terceiros: vai para a
  // tela como texto puro, e para o modelo só pela ferramenta, que envelopa.
  ipcMain.handle('noticias:ler', async (_e, tema?: string) => {
    if (!ler('tavilyChave')) return { configurado: false, itens: [] }
    try {
      return { configurado: true, itens: await noticias(typeof tema === 'string' ? tema : '') }
    } catch (e) {
      return { configurado: true, itens: [], erro: (e as Error).message }
    }
  })
  ipcMain.handle('dia:ler', async () => {
    const [cpu, mem, discos, tempo] = await Promise.all([
      si.currentLoad(),
      si.mem(),
      si.fsSize(),
      clima().then(
        (c) => ({ dados: c, erro: '' }),
        (e: Error) => ({ dados: null, erro: e.message })
      )
    ])
    const disco = discos.find((d) => d.mount === 'C:') ?? discos[0]
    return {
      cpu: Math.round(cpu.currentLoad),
      // active e não used: no Windows o used soma o cache e pareceria tudo cheio.
      memoria: Math.round((mem.active / mem.total) * 100),
      disco: Math.round(disco?.use ?? 0),
      clima: tempo.dados,
      climaErro: tempo.erro,
      tarefas: listarTarefas()
        .filter((t) => t.status === 'pendente' || t.status === 'rodando')
        .slice(0, 5)
        .map((t) => ({ descricao: t.descricao, status: t.status }))
    }
  })
  let ultimoEstadoVisual = ''
  let ultimoEventoVisual = 0
  ipcMain.on('presenca:leitura', (_e, l: Leitura, miniatura?: string, fonte?: string) => {
    // O alarme vale pra qualquer câmera; a camada de risco, só pra que olha o PC.
    reportarPresenca(l, fonte !== 'rede')
    vigiar(l)
    leituraEm = Date.now()
    visaoCelular =
      ler('miniaturasSeguranca') &&
      l.rostos >= 0 &&
      typeof miniatura === 'string' &&
      miniatura.length < 200_000 &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(miniatura)
        ? {
            jpeg: Buffer.from(miniatura.slice('data:image/jpeg;base64,'.length), 'base64'),
            momento: leituraEm
          }
        : null
    if (!ler('cameraAtiva')) return
    const texto =
      l.rostos < 0
        ? 'Sinal indisponível'
        : l.rostos === 0
          ? 'Ambiente sem rostos detectados'
          : `${l.rostos} rosto(s), ${l.desconhecidos} sem correspondência${l.conhecidos.length ? ': ' + l.conhecidos.join(', ') : ''}`
    if (texto !== ultimoEstadoVisual && Date.now() - ultimoEventoVisual > 5000) {
      ultimoEstadoVisual = texto
      ultimoEventoVisual = Date.now()
      const imagem =
        ler('miniaturasSeguranca') &&
        l.rostos >= 0 &&
        typeof miniatura === 'string' &&
        miniatura.length < 100_000 &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(miniatura)
          ? miniatura
          : undefined
      registrarEventoVisual(texto, imagem)
    }
  })
  ipcMain.handle('seguranca:visuais', () => {
    const quem = quemEstaNoPainel()
    return quem && !pode(quem.papel, 'eventos.ver') ? [] : eventosVisuais()
  })
  ipcMain.handle('seguranca:limpar', (_e, tipo: 'imagens' | 'historico') => {
    exigir('eventos.apagar')
    limparSeguranca(tipo)
    ultimoEstadoVisual = ''
  })
  ipcMain.handle('seguranca:privacidade', () => {
    exigir('privacidade')
    vigilancia.privacidade()
    central.pararTudo()
    janela?.webContents.send('central:pausar')
    gravar('cameraAtiva', false)
    desconectarCamera()
    fecharServidor()
    reportarPresenca({ rostos: -1, desconhecidos: 0, conhecidos: [] })
    janela?.webContents.send('camera:mudou', false)
  })

  ipcMain.handle('rostos:lista', () =>
    rostosCadastrados().map((r) => ({ nome: r.nome, criado_em: r.criado_em }))
  )
  ipcMain.handle('rostos:galeria', () => rostosCadastrados())
  ipcMain.handle(
    'rostos:cadastrar',
    protegido('rostos.cadastrar', (_e, nome: string, descritor: number[]) =>
      cadastrarRosto(nome, descritor)
    )
  )
  ipcMain.handle(
    'rostos:esquecer',
    protegido('rostos.cadastrar', (_e, nome: string) => esquecerRosto(nome))
  )

  /**
   * A câmera da porta. O main lê o MJPEG e empurra cada quadro como JPEG
   * base64 — a CSP do renderer já aceita `data:`, e sendo mesma origem o
   * canvas não fica *tainted*, que é o que impedia o face-api de ler os
   * pixels quando a imagem vinha direto da rede.
   */
  ipcMain.handle('camera:conectar', (e, url: string) => {
    exigir('cameras.operar')
    conectar(url, (jpeg) => {
      if (!e.sender.isDestroyed()) e.sender.send('camera:frame', jpeg)
    })
    return true
  })

  ipcMain.handle('camera:desconectar', () => {
    desconectarCamera()
    fecharServidor()
  })
  ipcMain.handle('camera:erro', () => erroCamera())

  // A varredura demora segundos e é o main que tem socket cru: o renderer
  // só espera. Sem handler próprio, a UI teria que sondar.
  ipcMain.handle(
    'camera:procurar',
    protegido('cameras.operar', () => procurarCameras())
  )
  ipcMain.handle(
    'camera:testar',
    protegido('cameras.operar', (_e, alvo: string) => testarEndereco(alvo))
  )

  /**
   * O QR que o celular lê pra virar a câmera da porta.
   *
   * Os quadros que chegam pelo servidor entram no MESMO caminho dos do
   * MJPEG — `camera:frame`. Fotos avulsas levam uma marca para permanecer
   * no visor, sem expirar como vídeo nem serem apresentadas como ao vivo.
   */
  ipcMain.handle('camera:qr', (e, seguro = false) => {
    exigir('cameras.operar')
    return (seguro ? abrirServidorSeguro : abrirServidor)(
      (jpeg, foto) => {
        if (!e.sender.isDestroyed()) e.sender.send('camera:frame', jpeg, foto === true)
      },
      () => leituraAtual()
    )
  })

  /**
   * O resultado da bancada de reconhecimento vai pro MESMO lugar dos outros
   * números do trabalho. Um resultado que vive só na tela não vira tabela
   * de capítulo — e refazer a medição pra reler o número gasta o tempo de
   * quem está escrevendo, não o meu.
   */
  ipcMain.handle('seguranca:salvarMedicao', async (_e, dados: unknown) => {
    exigir('ajustes')
    const dir = join(app.getAppPath(), 'testes', 'resultados')
    await mkdir(dir, { recursive: true })
    const arquivo = join(dir, `facial_${Date.now()}.json`)
    await writeFile(arquivo, JSON.stringify(dados, null, 2))
    return arquivo
  })

  // A resposta da captura pedida pelo `cadastrar_rosto`.
  ipcMain.on('rosto:capturado', (_e, id: string, valor: number[] | string) => {
    const resolver = capturas.get(id)
    capturas.delete(id)
    resolver?.(valor)
  })

  /**
   * Tudo que o painel de segurança desenha, numa chamada só.
   *
   * Junto e não em três handlers porque a tela abre com os três ao mesmo
   * tempo — e três round-trips de IPC pra pintar uma tela é latência que
   * aparece justamente quando você abriu com pressa.
   */
  ipcMain.handle('seguranca:painel', () => ({
    rostos: rostosCadastrados().map((r) => ({ nome: r.nome, criado_em: r.criado_em })),
    alarmes: eventosVigilancia(10),
    decisoes: decisoes(undefined, true, 8)
  }))
}

// ---------- ciclo de vida ----------
app.whenReady().then(async () => {
  // Em desenvolvimento não existe atalho registrado, e o Windows mostra o id
  // cru no cabeçalho das notificações: o nome da marca no lugar do appId.
  // Empacotado, o atalho do instalador usa o appId e o nome vem do productName.
  electronApp.setAppUserModelId(is.dev ? 'I.R.I.S' : 'com.iris.app')
  app.on('browser-window-created', (_, w) => optimizer.watchWindowShortcuts(w))

  registrarIPC()
  vigilancia.iniciar()
  ouvirAcesso({
    aoMudar: () => janela?.webContents.send('acesso:mudou'),
    // 5 erros de PIN ou senha: vira evento de sistema, que entra no histórico,
    // no relatório e na fila de alertas dos celulares pareados.
    aoAlertar: (texto) => {
      salvarEventoPerimetro({
        id: randomUUID(),
        momento: Date.now(),
        cameraId: 'painel',
        camera: 'Painel',
        tipo: 'sistema',
        texto,
        entrega: 'pendente'
      })
      new Notification({ title: 'I.R.I.S · Painel', body: texto }).show()
    }
  })
  // O painel bloqueia sozinho depois do tempo sem uso (padrão 2 minutos).
  setInterval(() => verificarOcioso(), 10_000)
  void remoto
    .restaurar()
    .catch(() => console.warn('Reabra o acesso ao celular no painel de segurança.'))
  // PC novo ou reinstalado: traz contas e grupos do Supabase ANTES da janela,
  // senão ela abriria pedindo para criar um Admin que já existe. No máximo 6 s:
  // sem internet, abre com o que houver no PC.
  await Promise.race([
    restaurarDaNuvem().catch((e) => console.warn('Restauração da nuvem:', (e as Error).message)),
    new Promise((resolve) => setTimeout(resolve, 6000))
  ])
  iniciarNuvem()
  criarJanela()
  criarTray()
  aquecerVoz()
  iniciarGatilhos(GATILHOS, entregarAviso, () => conversando)

  // A fila usa o MESMO entregarAviso: uma tarefa que termina com a janela na
  // bandeja precisa de notificação, voz e da mensagem esperando no chat —
  // que é tudo o que o caminho do gatilho já faz.
  iniciarFila(entregarAviso)
  ligarTransporte()

  // O mudo persiste entre sessões: desligar a voz e reencontrá-la falando
  // no boot seguinte é a definição de configuração que não configura nada.
  vozMuda = !ler('vozAtiva')

  registrarAtalho(ler('atalho'))

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) criarJanela()
  })
})

// marca a saída real ANTES do close disparar
app.on('before-quit', () => {
  saindoDeVerdade = true
})

// Sem isso o app morre quando a última janela fecha. O listener VAZIO já
// basta: o Electron só faz o quit automático quando ninguém escuta este
// evento. Não existe 'e' aqui — o preventDefault antigo não tipava.
app.on('window-all-closed', () => {})

app.on('will-quit', () => {
  vigilancia.fechar()
  remoto.parar()
  central.pararTudo()
  globalShortcut.unregisterAll()
  pararGatilhos()
  pararFila()
  desconectarCamera()
  fecharServidor()
  // Sem isso os PowerShell da voz e do vigia de foco ficam de zumbi
  // depois que o app fecha.
  pararFala()
  pararVigiaFoco()
})
