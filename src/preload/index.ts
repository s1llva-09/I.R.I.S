import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'

/**
 * Ponte entre o renderer (browser, inseguro) e o main (Node inteiro).
 * Exponha funções específicas, nunca o ipcRenderer cru.
 */

// Helper: registra um listener e devolve a função que o cancela.
// Sem o cancelamento, o useEffect do React acumula listeners a cada
// render e você vê tudo duplicado — é o bug mais comum aqui.
function ouvir<T extends unknown[]>(canal: string, callback: (...args: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, ...args: unknown[]): void =>
    callback(...(args as T))
  ipcRenderer.on(canal, listener)
  return () => ipcRenderer.removeListener(canal, listener)
}

const api = {
  /** Manda a conversa e espera a resposta final. Os pedaços chegam antes. */
  enviar: (historico: unknown[]): Promise<{ ok: boolean; texto?: string; erro?: string }> =>
    ipcRenderer.invoke('chat:enviar', historico),

  /**
   * O que a Íris sabe agora: janela em foco e cota do dia.
   *
   * invoke e não evento: o renderer pergunta quando quer desenhar. Empurrar
   * do main significaria mandar 2 mensagens por segundo pra uma janela que
   * na maior parte do tempo está escondida na bandeja.
   */
  estado: (): Promise<{
    foco: { programa: string; titulo: string } | null
    uso: { usadas: number; teto: number; restantes: number }
    ferramentas: { nome: string; aprova: Aprova }[]
  }> => ipcRenderer.invoke('estado:ler'),

  /** Pedaços de texto do stream. */
  aoReceberTexto: (cb: (texto: string) => void): (() => void) => ouvir('chat:delta', cb),

  /** Disparado toda vez que o modelo decide executar uma ferramenta. */
  aoUsarFerramenta: (cb: (nome: string, argumentos: string) => void): (() => void) =>
    ouvir('chat:ferramenta', cb),

  /** Dados estruturados que uma ferramenta devolveu pra desenhar na tela. */
  aoGerarVisual: (cb: (visual: Visual) => void): (() => void) => ouvir('chat:visual', cb),

  // send e não invoke: falar é disparar e esquecer, ninguém espera resposta.
  /** Fala uma frase pelo SAPI do Windows (roda no main). */
  falar: (texto: string): void => ipcRenderer.send('voz:falar', texto),

  /** Corta a fala em andamento e o que estiver na fila. */
  pararFala: (): void => ipcRenderer.send('voz:parar'),

  /**
   * Espelha o botão de mudo no main. Os gatilhos falam de lá, muitas vezes
   * com a janela escondida — sem isto, o mudo não os alcançaria.
   */
  mudo: (mudo: boolean): void => ipcRenderer.send('voz:mudo', mudo),

  /** Comando de voz: áudio mono 16 kHz vira texto pelo Whisper local, no main. */
  ouvir: (audio: Float32Array): Promise<string> => ipcRenderer.invoke('voz:ouvir', audio),

  /** true se o modelo de voz ainda vai carregar (o 1º uso baixa ~250 MB). */
  ouvidoFrio: (): Promise<boolean> => ipcRenderer.invoke('voz:ouvidoFrio'),

  /** Quando a voz começa/termina cada frase: o orbe pulsa e a frase vira legenda. */
  aoMudarFala: (cb: (e: { falando: boolean; frase: string }) => void): (() => void) =>
    ouvir('voz:estado', cb),

  /** "Seu dia": uso do PC e tarefas na fila, para a janela de abertura. */
  /** Manchetes recentes (Tavily). Sem chave, `configurado` vem false. */
  noticias: (
    tema?: string
  ): Promise<{
    configurado: boolean
    itens: { titulo: string; url: string; fonte: string; quando: string | null; resumo: string; imagem: string | null }[]
    erro?: string
  }> => ipcRenderer.invoke('noticias:ler', tema),

  dia: (): Promise<{
    cpu: number
    memoria: number
    disco: number
    clima: { cidade: string; temperatura: number; descricao: string; minima: number; maxima: number; chuva: number } | null
    climaErro: string
    tarefas: { descricao: string; status: string }[]
  }> => ipcRenderer.invoke('dia:ler'),

  /**
   * Quantos rostos a câmera vê agora (2.6). -1 = sem câmera.
   *
   * Vai só o NÚMERO. O frame não atravessa a ponte, e não atravessa porque
   * não existe caminho: o preload não expõe nada que aceite imagem.
   */
  presenca: (
    leitura: { rostos: number; desconhecidos: number; conhecidos: string[] },
    miniatura?: string,
    /** De onde veio: 'rede' (porta, celular) não entra na camada de risco. */
    fonte?: string
  ): void => ipcRenderer.send('presenca:leitura', leitura, miniatura, fonte),

  /**
   * Cadastro de rosto autorizado (2.6).
   *
   * Sobe o VETOR, nunca a imagem — e não sobe por escolha de quem chama:
   * não existe canal aqui que aceite um frame. O caminho pra vazar uma foto
   * teria que ser aberto de propósito.
   */
  seguranca: {
    visuais: () => ipcRenderer.invoke('seguranca:visuais'),
    limpar: (tipo: 'imagens' | 'historico') => ipcRenderer.invoke('seguranca:limpar', tipo),
    privacidade: () => ipcRenderer.invoke('seguranca:privacidade'),
    /** Tudo que o painel desenha, numa chamada só. */
    painel: (): Promise<unknown> => ipcRenderer.invoke('seguranca:painel'),
    /** Guarda a medição de reconhecimento junto dos outros números do TCC. */
    salvarMedicao: (dados: unknown): Promise<string> =>
      ipcRenderer.invoke('seguranca:salvarMedicao', dados),

    /** O cadastro de rostos mudou por fala — recarregue a galeria. */
    aoMudarGaleria: (cb: () => void): (() => void) => ouvir('galeria:mudou', cb),

    /** A câmera foi ligada ou desligada por fala. */
    aoMudarCamera: (cb: (ligada: boolean) => void): (() => void) => ouvir('camera:mudou', cb),

    /** A Íris pediu o modo porta (rosto em tela cheia). */
    aoAbrirPorta: (cb: () => void): (() => void) => ouvir('abrir:porta', cb),

    /** A Íris pediu pra abrir o painel (ferramenta `seguranca`). */
    aoAbrir: (cb: () => void): (() => void) => ouvir('abrir:seguranca', cb),
    /**
     * O main quer um descritor da câmera. A resposta volta pelo mesmo id.
     *
     * O callback devolve NÚMEROS ou um motivo em texto — nunca uma imagem, e
     * não por convenção: não há canal aqui que aceite uma.
     */
    aoPedirRosto: (cb: (id: string) => Promise<number[] | string>): (() => void) =>
      ouvir('rosto:capturar', (id: string) => {
        cb(id).then((v) => ipcRenderer.send('rosto:capturado', id, v))
      })
  },

  vigilancia: {
    estado: () => ipcRenderer.invoke('vigilancia:estado'),
    salvar: (valor: import('../shared/vigilancia').AjustesVigilancia) =>
      ipcRenderer.invoke('vigilancia:salvar', valor),
    /** Sem grupos = a casa toda; com grupos = só as câmeras deles. */
    armar: (grupos?: string[]) => ipcRenderer.invoke('vigilancia:armar', grupos),
    desarmar: () => ipcRenderer.invoke('vigilancia:desarmar'),
    limpar: () => ipcRenderer.invoke('vigilancia:limpar'),
    exportar: (): Promise<{ cancelado: true } | { caminho: string; linhas: number }> =>
      ipcRenderer.invoke('vigilancia:exportar'),
    repetir: (id: string) => ipcRenderer.invoke('vigilancia:repetir', id),
    testar: () => ipcRenderer.invoke('vigilancia:testar'),
    removerCelular: (id: string) => ipcRenderer.invoke('vigilancia:removerCelular', id),
    enderecos: () => ipcRenderer.invoke('vigilancia:enderecos'),
    abrirCelular: (ip: string) => ipcRenderer.invoke('vigilancia:abrirCelular', ip),
    revogarCelular: () => ipcRenderer.invoke('vigilancia:revogarCelular')
  },
  central: {
    falhaWebcam: (id: string, sessao: string, permissao: boolean) =>
      ipcRenderer.send('central:falhaWebcam', id, sessao, permissao),
    sair: () => ipcRenderer.invoke('central:sair'),
    quadro: (id: string) => ipcRenderer.invoke('central:quadro', id),
    webcam: (id: string, sessao: string, jpeg: string) =>
      ipcRenderer.send('central:webcam', id, sessao, jpeg),
    listar: () => ipcRenderer.invoke('central:listar'),
    salvar: (camera: import('../shared/cameras').CameraSalva) =>
      ipcRenderer.invoke('central:salvar', camera),
    remover: (id: string) => ipcRenderer.invoke('central:remover', id),
    conectar: (id: string) => ipcRenderer.invoke('central:conectar', id),
    parar: (id: string) => ipcRenderer.invoke('central:parar', id),
    pararTudo: () => ipcRenderer.invoke('central:pararTudo'),
    aoFrame: (cb: (quadro: import('../shared/cameras').QuadroCamera) => void) =>
      ouvir('central:frame', cb),
    aoPausar: (cb: () => void) => ouvir('central:pausar', cb)
  },

  /**
   * A câmera de rede. O main é quem fala com ela; aqui só chegam quadros
   * JPEG já em base64, que o renderer vira `data:` URL.
   */
  camera: {
    conectar: (url: string): Promise<boolean> => ipcRenderer.invoke('camera:conectar', url),
    desconectar: (): Promise<void> => ipcRenderer.invoke('camera:desconectar'),
    erro: (): Promise<string> => ipcRenderer.invoke('camera:erro'),
    procurar: (): Promise<{ url: string; tipo: string; servidor: string }[]> =>
      ipcRenderer.invoke('camera:procurar'),

    /** Diagnostica UM endereço: de quem é a culpa? */
    testar: (alvo: string): Promise<string> => ipcRenderer.invoke('camera:testar', alvo),

    /** Sobe o servidor local e devolve o QR pro celular ler. */
    qr: (
      seguro = false
    ): Promise<
      { url: string; qr: string; certificadoQr?: string; impressao?: string } | { erro: string }
    > => ipcRenderer.invoke('camera:qr', seguro),
    aoFrame: (cb: (jpegBase64: string, foto?: boolean) => void): (() => void) =>
      ouvir('camera:frame', cb)
  },

  rostos: {
    lista: (): Promise<{ nome: string; criado_em: string }[]> => ipcRenderer.invoke('rostos:lista'),
    cadastrar: (nome: string, descritor: number[]): Promise<void> =>
      ipcRenderer.invoke('rostos:cadastrar', nome, descritor),
    esquecer: (nome: string): Promise<boolean> => ipcRenderer.invoke('rostos:esquecer', nome),
    /** Os descritores, pra montar o comparador no renderer. */
    galeria: (): Promise<{ nome: string; descritor: number[] }[]> =>
      ipcRenderer.invoke('rostos:galeria')
  },

  /** Um gatilho disparou agora, com a janela aberta. */
  aoAvisar: (cb: (aviso: Aviso) => void): (() => void) => ouvir('gatilho:aviso', cb),

  /** O que disparou enquanto a janela estava na bandeja. Esvazia ao ler. */
  avisosPendentes: (): Promise<Aviso[]> => ipcRenderer.invoke('gatilhos:drenar'),

  /** O aviso valeu a interrupção? É o rótulo que a precisão do gatilho usa. */
  rotular: (id: number, util: boolean): void => {
    ipcRenderer.send('gatilhos:rotular', id, util)
  },

  /** Conteúdo lido de fora continha o que parece ser instrução. */
  aoDetectarInjecao: (cb: (ferramenta: string, achados: string[]) => void): (() => void) =>
    ouvir('chat:injecao', cb),

  /** O main travou esperando: a estimativa de risco passou do limiar. */
  aoPedirAprovacao: (
    cb: (id: string, nome: string, args: string, risco: Avaliacao) => void
  ): (() => void) => ouvir('aprovacao:pedido', cb),
  /** O pedido fechou em outro lugar (celular do Admin ou tempo esgotado). */
  aoEncerrarAprovacao: (cb: (id: string) => void): (() => void) => ouvir('aprovacao:encerrada', cb),

  /** Destrava o main. O id amarra a resposta ao pedido que a originou. */
  responderAprovacao: (
    id: string,
    ok: boolean,
    /** Nível 3 pedido por quem não é Admin: um Admin confirma com usuário e PIN. */
    credencial?: { login: string; pin: string }
  ): Promise<{ ok: boolean; erro?: string }> =>
    ipcRenderer.invoke('aprovacao:responder', id, ok, credencial),

  /** Supabase: banco principal na nuvem. O PC guarda uma cópia e manda a fila. */
  nuvem: {
    estado: () => ipcRenderer.invoke('nuvem:estado'),
    sincronizar: () => ipcRenderer.invoke('nuvem:sincronizar')
  },

  /** Grupos de câmeras: filtro, convidado, Fora de casa e privacidade por grupo. */
  grupos: {
    listar: () => ipcRenderer.invoke('grupos:listar'),
    salvar: (grupo: { id?: string; nome: string; cor: string; cameras: string[] }) =>
      ipcRenderer.invoke('grupos:salvar', grupo),
    remover: (id: string) => ipcRenderer.invoke('grupos:remover', id),
    privacidade: (id: string, ligar: boolean) =>
      ipcRenderer.invoke('grupos:privacidade', id, ligar),
    convidado: (usuarioId: string) => ipcRenderer.invoke('grupos:convidado', usuarioId),
    definirConvidado: (usuarioId: string, grupos: string[]) =>
      ipcRenderer.invoke('grupos:definirConvidado', usuarioId, grupos)
  },

  /** Login, PIN, usuários e aparelhos. A regra mora no main (acesso.ts). */
  acesso: {
    estado: () => ipcRenderer.invoke('acesso:estado'),
    configurar: (dados: { nome: string; login: string; senha: string; pin: string }) =>
      ipcRenderer.invoke('acesso:configurar', dados),
    entrar: (login: string, senha: string) => ipcRenderer.invoke('acesso:entrar', login, senha),
    desbloquear: (id: string, pin: string) => ipcRenderer.invoke('acesso:desbloquear', id, pin),
    bloquear: () => ipcRenderer.invoke('acesso:bloquear'),
    atividade: (): void => ipcRenderer.send('acesso:atividade'),
    usuarios: () => ipcRenderer.invoke('acesso:usuarios'),
    criarUsuario: (dados: {
      nome: string
      login: string
      senha: string
      pin: string
      papel: 'admin' | 'morador' | 'convidado'
    }) => ipcRenderer.invoke('acesso:criarUsuario', dados),
    removerUsuario: (id: string) => ipcRenderer.invoke('acesso:removerUsuario', id),
    trocar: (tipo: 'senha' | 'pin', atual: string, nova: string) =>
      ipcRenderer.invoke('acesso:trocar', tipo, atual, nova),
    sessoes: () => ipcRenderer.invoke('acesso:sessoes'),
    revogarSessao: (id: string) => ipcRenderer.invoke('acesso:revogarSessao', id),
    bloqueioMinutos: (minutos: number) => ipcRenderer.invoke('acesso:bloqueioMinutos', minutos),
    aprovacoes: () => ipcRenderer.invoke('acesso:aprovacoes'),
    aoMudar: (cb: () => void): (() => void) => ouvir('acesso:mudou', cb)
  },

  /**
   * Configuração (I.1). As chaves de API voltam MASCARADAS do main — o
   * renderer nunca recebe a chave em claro, nem pra desenhar o campo.
   */
  config: {
    ler: (): Promise<Record<string, unknown>> => ipcRenderer.invoke('config:ler'),
    gravar: (chave: string, valor: unknown): Promise<boolean> =>
      ipcRenderer.invoke('config:gravar', chave, valor),
    /** Não há chave configurada: a tela de ajustes abre sozinha. */
    primeira: (): Promise<boolean> => ipcRenderer.invoke('config:primeira'),
    /** Os gatilhos que EXISTEM, pra tela desenhar um interruptor por nome. */
    gatilhos: (): Promise<string[]> => ipcRenderer.invoke('gatilhos:lista')
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (erro) {
    console.error(erro)
  }
} else {
  // Sem contextIsolation não existe ponte: escreve direto no window.
  // Os dois @ts-ignore são porque o tipo do Window declara essas props como
  // somente-leitura — atribuir aqui é justamente o fallback.
  // @ts-ignore fallback sem contextIsolation
  window.electron = electronAPI
  // @ts-ignore fallback sem contextIsolation
  window.api = api
}
