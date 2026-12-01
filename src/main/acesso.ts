import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'crypto'
import {
  atualizarCredencial,
  inserirSessaoCelular,
  inserirUsuario,
  lerConfig,
  gravarConfig,
  removerUsuarioBanco,
  revogarSessoesCelular,
  sessaoCelularPorHash,
  sessoesCelularAtivas,
  usuarioPorId,
  usuarioPorLogin,
  usuariosBanco,
  type UsuarioBanco
} from './banco'

/**
 * ACESSO À CENTRAL (MELHORIAS, etapas 1 e 2).
 *
 * O painel fica exposto — na parede, numa mesa, no celular. Sem isto, quem
 * chega na tela desarma a proteção, liga a privacidade ou aprova um comando
 * do assistente. Um sistema de segurança precisa proteger a própria central.
 *
 * A checagem mora AQUI, no main, e cada canal sensível passa por `exigir`.
 * Esconder botão na interface é conveniência; a regra é esta tabela.
 */

export type Papel = 'admin' | 'morador' | 'convidado'
export type Usuario = { id: string; nome: string; login: string; papel: Papel }

/** Quem pode o quê. A tabela de MELHORIAS.md, seção 2, virada código. */
export const PERMISSOES = {
  'cameras.ver': ['admin', 'morador', 'convidado'],
  /** Ligar, pausar e trocar a fonte das câmeras já cadastradas. */
  'cameras.operar': ['admin', 'morador'],
  'cameras.gerenciar': ['admin'],
  'protecao.armar': ['admin', 'morador'],
  /** Desenhar áreas, horários e demais ajustes do Fora de casa. */
  'protecao.areas': ['admin'],
  privacidade: ['admin', 'morador'],
  'eventos.ver': ['admin', 'morador'],
  'eventos.apagar': ['admin'],
  'rostos.cadastrar': ['admin'],
  'usuarios.gerenciar': ['admin'],
  ajustes: ['admin'],
  'assistente.usar': ['admin', 'morador'],
  'aprovar.nivel3': ['admin'],
  'celular.parear': ['admin', 'morador']
} as const satisfies Record<string, readonly Papel[]>
export type Acao = keyof typeof PERMISSOES

export const NOME_DO_PAPEL: Record<Papel, string> = {
  admin: 'Administrador',
  morador: 'Morador',
  convidado: 'Convidado'
}

export class SemPermissao extends Error {}

export function pode(papel: Papel, acao: Acao): boolean {
  return (PERMISSOES[acao] as readonly Papel[]).includes(papel)
}

// ---------------------------------------------------------------- hash
/**
 * scrypt, que vem no próprio Node: é uma função de derivação feita para ser
 * cara de calcular (memória + CPU), o mesmo papel do bcrypt/argon2 pedido no
 * documento, sem dependência nativa nova para compilar no Electron.
 */
export function gerarHash(segredo: string): string {
  const sal = randomBytes(16)
  return `scrypt$${sal.toString('base64')}$${scryptSync(segredo, sal, 32).toString('base64')}`
}

export function confere(segredo: string, guardado: string): boolean {
  const [alg, sal, hash] = guardado.split('$')
  if (alg !== 'scrypt' || !sal || !hash) return false
  const esperado = Buffer.from(hash, 'base64')
  const calculado = scryptSync(segredo ?? '', Buffer.from(sal, 'base64'), esperado.length)
  return calculado.length === esperado.length && timingSafeEqual(calculado, esperado)
}

// ---------------------------------------------------------------- validação
function validarNome(nome: string): string {
  const limpo = String(nome ?? '').trim()
  if (limpo.length < 2 || limpo.length > 60)
    throw new Error('Informe um nome de 2 a 60 caracteres.')
  return limpo
}
function validarLogin(login: string): string {
  const limpo = String(login ?? '')
    .trim()
    .toLowerCase()
  if (!/^[a-z0-9._-]{3,20}$/.test(limpo))
    throw new Error('O usuário deve ter de 3 a 20 letras, números, ponto, hífen ou _.')
  return limpo
}
export function validarSenha(senha: string): string {
  const s = String(senha ?? '')
  if (s.length < 8 || !/[a-zA-Z]/.test(s) || !/\d/.test(s))
    throw new Error('A senha precisa de pelo menos 8 caracteres, com letras e números.')
  return s
}
export function validarPin(pin: string): string {
  const p = String(pin ?? '')
  if (!/^\d{4,6}$/.test(p)) throw new Error('O PIN deve ter de 4 a 6 dígitos.')
  return p
}

function publico(u: UsuarioBanco): Usuario {
  return { id: u.id, nome: u.nome, login: u.login, papel: u.papel }
}

// ---------------------------------------------------------------- sessão do painel
/** Começa bloqueado: abrir o app não é estar autorizado. */
let atual: Usuario | null = null
let bloqueado = true
let ultimoUso = 0

/** 5 erros (PIN ou senha) bloqueiam novas tentativas por um tempo e avisam o Admin. */
export const LIMITE_TENTATIVAS = 5
export const ESPERA_APOS_LIMITE = 5 * 60_000
let falhas = 0
let esperaAte = 0

type Ouvintes = { aoMudar: () => void; aoAlertar: (texto: string) => void }
let ouvintes: Ouvintes = { aoMudar: () => {}, aoAlertar: () => {} }
export function ouvirAcesso(o: Partial<Ouvintes>): void {
  ouvintes = { ...ouvintes, ...o }
}

export function minutosParaBloquear(): number {
  const v = Number(lerConfig('bloqueioMinutos'))
  return Number.isFinite(v) && v >= 1 && v <= 120 ? v : 2
}
export function ajustarBloqueio(minutos: number): void {
  exigir('ajustes')
  const v = Math.round(Number(minutos))
  if (!Number.isFinite(v) || v < 1 || v > 120) throw new Error('Use de 1 a 120 minutos.')
  gravarConfig('bloqueioMinutos', v)
}

export function estadoAcesso(agora = Date.now()): {
  configurado: boolean
  usuario: Usuario | null
  bloqueado: boolean
  esperaSegundos: number
  bloqueioMinutos: number
  /** Para escolher quem desbloqueia. Só nome e papel, nada de credencial. */
  usuarios: { id: string; nome: string; papel: Papel }[]
} {
  const lista = usuariosBanco().filter((u) => u.ativo)
  return {
    configurado: lista.length > 0,
    usuario: atual,
    bloqueado,
    esperaSegundos: Math.max(0, Math.ceil((esperaAte - agora) / 1000)),
    bloqueioMinutos: minutosParaBloquear(),
    usuarios: lista.map((u) => ({ id: u.id, nome: u.nome, papel: u.papel }))
  }
}

function abrirSessao(u: UsuarioBanco, agora: number): Usuario {
  falhas = 0
  atual = publico(u)
  bloqueado = false
  ultimoUso = agora
  ouvintes.aoMudar()
  return atual
}

/** Conta um erro de credencial. Na quinta, segura as tentativas e avisa o Admin. */
function falhou(agora: number, onde: string): never {
  falhas++
  if (falhas >= LIMITE_TENTATIVAS) {
    falhas = 0
    esperaAte = agora + ESPERA_APOS_LIMITE
    ouvintes.aoAlertar(
      `${LIMITE_TENTATIVAS} tentativas erradas de ${onde} no painel. Novas tentativas bloqueadas por ${ESPERA_APOS_LIMITE / 60_000} minutos.`
    )
    ouvintes.aoMudar()
    throw new Error(`Muitas tentativas erradas. Aguarde ${ESPERA_APOS_LIMITE / 60_000} minutos.`)
  }
  throw new Error(onde === 'PIN' ? 'PIN incorreto.' : 'Usuário ou senha incorretos.')
}

function emEspera(agora: number): void {
  if (agora < esperaAte)
    throw new Error(
      `Muitas tentativas erradas. Aguarde ${Math.ceil((esperaAte - agora) / 1000)} s.`
    )
}

/** Primeiro uso: cria o Admin e já entra. Só funciona com o banco sem usuários. */
export function criarAdminInicial(
  dados: { nome: string; login: string; senha: string; pin: string },
  agora = Date.now()
): Usuario {
  if (usuariosBanco().length) throw new Error('O sistema já tem um administrador.')
  const u = novoUsuario({ ...dados, papel: 'admin' }, agora)
  return abrirSessao(u, agora)
}

export function entrarComSenha(login: string, senha: string, agora = Date.now()): Usuario {
  emEspera(agora)
  const u = usuarioPorLogin(
    String(login ?? '')
      .trim()
      .toLowerCase()
  )
  // Mesma mensagem para usuário inexistente e senha errada: não revela quem existe.
  if (!u || !u.ativo || !confere(String(senha ?? ''), u.senha_hash)) falhou(agora, 'senha')
  return abrirSessao(u, agora)
}

export function desbloquearComPin(usuarioId: string, pin: string, agora = Date.now()): Usuario {
  emEspera(agora)
  const u = usuarioPorId(String(usuarioId ?? ''))
  if (!u || !u.ativo || !confere(String(pin ?? ''), u.pin_hash)) falhou(agora, 'PIN')
  return abrirSessao(u, agora)
}

/** Bloqueia sem esquecer quem estava: o próximo PIN pode ser de outra pessoa. */
export function bloquear(): void {
  if (bloqueado) return
  bloqueado = true
  ouvintes.aoMudar()
}

export function registrarAtividade(agora = Date.now()): void {
  if (!bloqueado) ultimoUso = agora
}

/** Chamado de tempos em tempos pelo main. */
export function verificarOcioso(agora = Date.now()): void {
  if (!bloqueado && agora - ultimoUso > minutosParaBloquear() * 60_000) bloquear()
}

/**
 * A porta de cada ação sensível. Lança se o painel está bloqueado, se
 * ninguém entrou ou se o papel não permite — e quem chama não executa nada.
 */
export function exigir(acao: Acao, agora = Date.now()): Usuario {
  if (!atual || bloqueado) throw new SemPermissao('Painel bloqueado. Desbloqueie com o seu PIN.')
  if (!usuarioPorId(atual.id)?.ativo) {
    atual = null
    bloqueado = true
    ouvintes.aoMudar()
    throw new SemPermissao('Este usuário foi removido. Entre com outra conta.')
  }
  if (!pode(atual.papel, acao))
    throw new SemPermissao(`Sem permissão: ${NOME_DO_PAPEL[atual.papel]} não pode fazer isso.`)
  ultimoUso = agora
  return atual
}

/**
 * A mesma regra do exigir, para quem NÃO está no painel: o dono da sessão do
 * celular. O painel pode estar bloqueado ou com outra pessoa; vale a conta do
 * aparelho.
 */
export function exigirDe(usuario: Usuario, acao: Acao): Usuario {
  const u = usuarioPorId(usuario.id)
  if (!u?.ativo) throw new SemPermissao('Este usuário foi removido.')
  if (!pode(u.papel as Papel, acao))
    throw new SemPermissao(`Sem permissão: ${NOME_DO_PAPEL[u.papel as Papel]} não pode fazer isso.`)
  return publico(u)
}

/**
 * Confirma o PIN da própria conta (aprovação pelo celular). Sem o atalho do
 * confirmarAdmin: um celular pareado não basta, quem aprova digita o PIN. Erros
 * contam no mesmo limite de tentativas do painel.
 */
export function confirmarPinDe(usuario: Usuario, pin: string, agora = Date.now()): Usuario {
  emEspera(agora)
  const u = usuarioPorId(usuario.id)
  if (!u || !u.ativo || !confere(String(pin ?? ''), u.pin_hash)) falhou(agora, 'PIN')
  falhas = 0
  return publico(u)
}

/** Envolve um handler: a permissão é checada ANTES, e o handler nem roda sem ela. */
export function protegido<A extends unknown[], R>(
  acao: Acao,
  fn: (...args: A) => R
): (...args: A) => R {
  return (...args: A) => {
    exigir(acao)
    return fn(...args)
  }
}

export function usuarioAtual(): Usuario | null {
  return bloqueado ? null : atual
}

/**
 * Quem está diante da tela, mesmo bloqueada: decide o que ela MOSTRA (um
 * convidado que bloqueou continua vendo só os grupos dele). Para AGIR, vale
 * `exigir`, que recusa com o painel bloqueado.
 */
export function quemEstaNoPainel(): Usuario | null {
  return atual
}

// ---------------------------------------------------------------- aprovação de nível 3
/**
 * Ações de nível 3 só com um Admin. Se quem está no painel é Admin, a própria
 * sessão basta; senão, um Admin confirma ali mesmo com usuário e PIN. Erros
 * contam nas mesmas 5 tentativas do desbloqueio.
 */
export function confirmarAdmin(
  credencial: { login: string; pin: string } | undefined,
  agora = Date.now()
): Usuario {
  if (atual && !bloqueado && atual.papel === 'admin') return atual
  if (!credencial) throw new SemPermissao('Esta ação precisa da aprovação de um administrador.')
  emEspera(agora)
  const u = usuarioPorLogin(
    String(credencial.login ?? '')
      .trim()
      .toLowerCase()
  )
  if (!u || !u.ativo || u.papel !== 'admin' || !confere(String(credencial.pin ?? ''), u.pin_hash))
    falhou(agora, 'PIN')
  falhas = 0
  return publico(u)
}

// ---------------------------------------------------------------- usuários
function novoUsuario(
  d: { nome: string; login: string; senha: string; pin: string; papel: Papel },
  agora: number
): UsuarioBanco {
  if (!['admin', 'morador', 'convidado'].includes(d.papel)) throw new Error('Papel inválido.')
  const u: UsuarioBanco = {
    id: randomUUID(),
    nome: validarNome(d.nome),
    login: validarLogin(d.login),
    senha_hash: gerarHash(validarSenha(d.senha)),
    pin_hash: gerarHash(validarPin(d.pin)),
    papel: d.papel,
    ativo: 1,
    criado_em: agora
  }
  if (usuarioPorLogin(u.login)) throw new Error('Já existe alguém com esse usuário.')
  inserirUsuario(u)
  return u
}

export function listarUsuarios(): (Usuario & { criadoEm: number })[] {
  exigir('usuarios.gerenciar')
  return usuariosBanco().map((u) => ({ ...publico(u), criadoEm: u.criado_em }))
}

export function criarUsuario(d: {
  nome: string
  login: string
  senha: string
  pin: string
  papel: Papel
}): Usuario {
  exigir('usuarios.gerenciar')
  return publico(novoUsuario(d, Date.now()))
}

export function removerUsuario(id: string): void {
  const quem = exigir('usuarios.gerenciar')
  const alvo = usuarioPorId(id)
  if (!alvo) throw new Error('Usuário não encontrado.')
  if (alvo.id === quem.id) throw new Error('Você não pode remover a própria conta.')
  if (alvo.papel === 'admin' && usuariosBanco().filter((u) => u.papel === 'admin').length <= 1)
    throw new Error('Não é possível remover o último administrador.')
  removerUsuarioBanco(id)
}

/** Cada um troca a própria senha ou PIN, confirmando a senha atual. */
export function trocarCredencial(tipo: 'senha' | 'pin', senhaAtual: string, nova: string): void {
  const quem = exigir('cameras.ver')
  const u = usuarioPorId(quem.id)!
  if (!confere(String(senhaAtual ?? ''), u.senha_hash)) throw new Error('Senha atual incorreta.')
  const valor = tipo === 'senha' ? validarSenha(nova) : validarPin(nova)
  atualizarCredencial(u.id, tipo === 'senha' ? 'senha_hash' : 'pin_hash', gerarHash(valor))
}

// ---------------------------------------------------------------- sessões do celular
/** Sete dias, como pede o documento; depois o celular pareia de novo. */
export const VALIDADE_CELULAR = 7 * 86_400_000

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

/** Troca o link de pareamento por um token só deste aparelho, ligado a quem gerou o QR. */
export function criarSessaoCelular(
  usuarioId: string,
  dispositivo: string,
  agora = Date.now()
): string {
  const token = randomBytes(32).toString('hex')
  inserirSessaoCelular({
    hash: hashToken(token),
    usuario_id: usuarioId,
    dispositivo: String(dispositivo ?? 'Celular').slice(0, 120),
    criada_em: agora,
    expira_em: agora + VALIDADE_CELULAR,
    revogada: 0
  })
  return token
}

export function sessaoCelular(token: string, agora = Date.now()): Usuario | null {
  if (!/^[a-f0-9]{64}$/.test(String(token ?? ''))) return null
  const s = sessaoCelularPorHash(hashToken(token))
  if (!s || s.revogada || s.expira_em <= agora) return null
  const u = usuarioPorId(s.usuario_id)
  return u && u.ativo ? publico(u) : null
}

export function encerrarSessaoCelular(token: string): void {
  if (/^[a-f0-9]{64}$/.test(String(token ?? ''))) revogarSessoesCelular(hashToken(token))
}

export function listarSessoesCelular(agora = Date.now()): {
  id: string
  usuario: string
  dispositivo: string
  criadaEm: number
  expiraEm: number
}[] {
  exigir('usuarios.gerenciar')
  return sessoesCelularAtivas(agora).map((s) => ({
    // Só o começo do hash: identifica a sessão sem permitir reconstruir o token.
    id: s.hash.slice(0, 16),
    usuario: usuarioPorId(s.usuario_id)?.nome ?? 'Removido',
    dispositivo: s.dispositivo,
    criadaEm: s.criada_em,
    expiraEm: s.expira_em
  }))
}

export function revogarSessaoCelular(id: string): void {
  exigir('usuarios.gerenciar')
  if (!/^[a-f0-9]{16}$/.test(String(id ?? ''))) throw new Error('Sessão inválida.')
  revogarSessoesCelular(id)
}

/** Só para os testes: volta o estado em memória ao de um app recém-aberto. */
export function _reiniciarParaTeste(): void {
  atual = null
  bloqueado = true
  ultimoUso = 0
  falhas = 0
  esperaAte = 0
}
