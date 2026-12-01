import { ler } from './config'
import {
  confirmarFilaNuvem,
  enfileirarTudoParaNuvem,
  filaNuvem,
  gravarConfig,
  lerConfig,
  restaurarDaNuvemLocal,
  tamanhoFilaNuvem,
  usuariosBanco,
  type DadosNuvem
} from './banco'

/**
 * SINCRONIZAÇÃO COM O SUPABASE (banco principal na nuvem, cópia no PC).
 *
 * O PC continua sendo onde a Íris trabalha: grava local e põe a mudança na
 * fila_nuvem (banco.ts). Daqui, de tempos em tempos, a fila vai para o
 * Supabase pela API REST, com a chave secreta da central. Sem internet a fila
 * só espera — o painel desbloqueia, grava eventos e arma do mesmo jeito.
 *
 * Rosto e imagem nunca entram na fila: o reconhecimento é do painel.
 */

const ESPERA = 10_000
const INTERVALO = 15_000

let ocupado = false
let ultimaSincronizacao = 0
let ultimoErro = ''
let proximaTentativa = 0
let falhasSeguidas = 0

function credenciais(): { base: string; chave: string } | null {
  const base = ler('nuvemUrl').trim().replace(/\/+$/, '')
  const chave = ler('nuvemChave').trim()
  return base && chave ? { base, chave } : null
}

export function estadoNuvem(): {
  configurado: boolean
  pendentes: number
  ultimaSincronizacao: number
  erro: string
} {
  return {
    configurado: !!credenciais(),
    pendentes: tamanhoFilaNuvem(),
    ultimaSincronizacao,
    erro: ultimoErro
  }
}

async function chamar(
  metodo: 'GET' | 'POST' | 'DELETE',
  caminho: string,
  corpo?: string
): Promise<unknown> {
  const c = credenciais()
  if (!c) throw new Error('Nuvem não configurada.')
  let r: Response
  try {
    r = await fetch(`${c.base}/rest/v1/${caminho}`, {
      method: metodo,
      headers: {
        // Chave secreta nova (sb_secret_…): vai só no apikey, não é um JWT.
        apikey: c.chave,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      },
      body: corpo,
      signal: AbortSignal.timeout(ESPERA)
    })
  } catch {
    throw new Error('Sem conexão com o Supabase. As mudanças continuam guardadas no PC.')
  }
  if (r.status === 401 || r.status === 403)
    throw new Error('O Supabase recusou a chave. Confira a chave secreta em Configurações.')
  if (!r.ok) {
    const detalhe = (await r.json().catch(() => ({}))) as { message?: string }
    throw new Error(
      `O Supabase respondeu ${r.status}${detalhe.message ? `: ${detalhe.message}` : ''}`
    )
  }
  return metodo === 'GET' ? r.json() : null
}

/**
 * Manda a fila, na ordem em que as mudanças aconteceram. Parou num erro? O
 * item fica e os seguintes esperam: mandar fora de ordem quebraria a
 * sequência apagar-relações → gravar-relações dos grupos.
 */
export async function sincronizar(agora = Date.now()): Promise<void> {
  if (ocupado || !credenciais()) return
  ocupado = true
  try {
    primeiroEnvioSeNecessario()
    for (;;) {
      const lote = filaNuvem(50)
      if (!lote.length) break
      for (const item of lote) {
        if (item.acao === 'delete') await chamar('DELETE', `${item.tabela}?${item.filtro}`)
        else await chamar('POST', item.tabela, item.dados ?? '[]')
        confirmarFilaNuvem(item.id)
      }
    }
    ultimaSincronizacao = agora
    ultimoErro = ''
    falhasSeguidas = 0
  } catch (e) {
    ultimoErro = (e as Error).message
    falhasSeguidas++
    // Espera crescente até 5 minutos: sem internet não adianta martelar.
    proximaTentativa = agora + Math.min(300_000, INTERVALO * 2 ** falhasSeguidas)
  } finally {
    ocupado = false
  }
}

/**
 * Primeira vez com ESTE projeto (a URL muda = projeto novo): manda tudo o que
 * já existe no PC, não só o que mudar daqui para frente.
 */
function primeiroEnvioSeNecessario(): void {
  const url = credenciais()!.base
  if (lerConfig('nuvemEnviadoPara') === url) return
  enfileirarTudoParaNuvem()
  gravarConfig('nuvemEnviadoPara', url)
}

/**
 * PC novo ou reinstalado: sem nenhuma conta local, traz da nuvem. Devolve se
 * restaurou algo. Com contas locais não faz nada: o PC é quem escreve.
 */
export async function restaurarDaNuvem(): Promise<boolean> {
  if (!credenciais() || usuariosBanco().length) return false
  const ler_ = <T>(tabela: string, ordem = ''): Promise<T> =>
    chamar('GET', `${tabela}?select=*${ordem}`) as Promise<T>
  const usuarios = await ler_<DadosNuvem['usuarios']>('usuarios', '&order=criado_em')
  if (!usuarios.length) return false
  const dados: DadosNuvem = {
    usuarios,
    grupos: await ler_('grupos_camera', '&order=criado_em'),
    cameraGrupo: await ler_('camera_grupo'),
    convidados: await ler_('acesso_convidado'),
    aprovacoes: await ler_('aprovacoes_assistente', '&order=criado_em.desc&limit=1000'),
    eventos: await ler_('eventos', '&order=momento.desc&limit=500')
  }
  restaurarDaNuvemLocal(dados)
  // O que veio de lá já está lá: não reenviar tudo na primeira sincronização.
  gravarConfig('nuvemEnviadoPara', credenciais()!.base)
  return true
}

let timer: NodeJS.Timeout | null = null
export function iniciarNuvem(): void {
  if (timer) return
  timer = setInterval(() => {
    if (Date.now() >= proximaTentativa) void sincronizar()
  }, INTERVALO)
}

/** "Sincronizar agora" nas configurações: tenta já, sem esperar o intervalo. */
export async function sincronizarAgora(): Promise<ReturnType<typeof estadoNuvem>> {
  proximaTentativa = 0
  await sincronizar()
  return estadoNuvem()
}
