import { randomUUID } from 'crypto'
import {
  camerasGruposBanco,
  definirGruposConvidadoBanco,
  gravarConfig,
  grupoPorNome,
  gruposBanco,
  gruposDoConvidadoBanco,
  lerConfig,
  removerGrupoBanco,
  salvarGrupoBanco,
  usuarioPorId
} from './banco'
import { exigir, exigirDe, type Usuario } from './acesso'

/**
 * GRUPOS DE CÂMERAS (MELHORIAS, etapas 3 e 4).
 *
 * Um grupo junta câmeras por ambiente (Externas, Garagem, Internas). Ele
 * decide três coisas: o que o convidado vê, o que o Fora de casa protege
 * quando armado por grupo e o que a privacidade desliga. Uma câmera pode
 * estar em vários grupos; sem grupo, ela continua funcionando normalmente.
 */

export type Grupo = {
  id: string
  nome: string
  cor: string
  cameras: string[]
  /** Privacidade ligada: as câmeras do grupo param e saem da análise. */
  privacidade: boolean
}

/** Paleta fixa, a da marca: um grupo se reconhece pela cor sem virar arco-íris. */
export const CORES_GRUPO = ['#35e0f2', '#5ad19c', '#f2c46d', '#ff8b98', '#a99cff']
const MAX_GRUPOS = 20

export function gruposEmPrivacidade(): string[] {
  const v = lerConfig('privacidadeGrupos')
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

export function listarGrupos(): Grupo[] {
  const relacao = camerasGruposBanco()
  const privados = new Set(gruposEmPrivacidade())
  return gruposBanco().map((g) => ({
    id: g.id,
    nome: g.nome,
    cor: g.cor,
    cameras: relacao.filter((r) => r.grupo_id === g.id).map((r) => r.camera_id),
    privacidade: privados.has(g.id)
  }))
}

export function camerasDosGrupos(ids: string[]): Set<string> {
  const alvo = new Set(ids)
  return new Set(
    camerasGruposBanco()
      .filter((r) => alvo.has(r.grupo_id))
      .map((r) => r.camera_id)
  )
}

/** As câmeras que a privacidade de algum grupo desligou. */
export function camerasEmPrivacidade(): Set<string> {
  return camerasDosGrupos(gruposEmPrivacidade())
}

/**
 * As câmeras que o Fora de casa analisa: as que têm área marcada, dentro dos
 * grupos escolhidos ao armar (vazio = todos) e fora de qualquer grupo em
 * privacidade. Privacidade vence: com gente em casa, as internas param.
 */
export function camerasAtivasDoFora<T extends { cameraId: string }>(
  cameras: T[],
  escopo: string[]
): T[] {
  const privadas = camerasEmPrivacidade()
  const noEscopo = escopo.length ? camerasDosGrupos(escopo) : null
  return cameras.filter((c) => !privadas.has(c.cameraId) && (!noEscopo || noEscopo.has(c.cameraId)))
}

/**
 * O que esta pessoa pode ver. `null` = tudo (Admin, Morador ou ninguém logado
 * ainda, que é o painel recém-aberto e bloqueado). Convidado vê só as câmeras
 * dos grupos liberados para ele — nenhum grupo liberado, nenhuma câmera.
 */
export function camerasVisiveis(usuario: Usuario | null): Set<string> | null {
  if (!usuario || usuario.papel !== 'convidado') return null
  return camerasDosGrupos(gruposDoConvidadoBanco(usuario.id))
}

export function salvarGrupo(
  entrada: { id?: string; nome: string; cor: string; cameras: string[] },
  cameraExiste: (id: string) => boolean
): Grupo {
  exigir('cameras.gerenciar')
  const nome = String(entrada?.nome ?? '').trim()
  if (nome.length < 2 || nome.length > 40)
    throw new Error('Dê ao grupo um nome de 2 a 40 caracteres.')
  if (!CORES_GRUPO.includes(entrada.cor)) throw new Error('Escolha uma das cores do grupo.')
  const cameras = [...new Set(Array.isArray(entrada.cameras) ? entrada.cameras : [])]
  if (cameras.some((c) => typeof c !== 'string' || !cameraExiste(c)))
    throw new Error('Uma das câmeras não existe mais. Atualize a seleção.')
  const existente = entrada.id ? gruposBanco().find((g) => g.id === entrada.id) : undefined
  if (entrada.id && !existente) throw new Error('Grupo não encontrado.')
  const mesmoNome = grupoPorNome(nome)
  if (mesmoNome && mesmoNome.id !== entrada.id) throw new Error('Já existe um grupo com esse nome.')
  if (!existente && gruposBanco().length >= MAX_GRUPOS)
    throw new Error(`Limite de ${MAX_GRUPOS} grupos.`)
  const g = {
    id: existente?.id ?? randomUUID(),
    nome,
    cor: entrada.cor,
    criado_em: existente?.criado_em ?? Date.now()
  }
  salvarGrupoBanco(g, cameras)
  return listarGrupos().find((x) => x.id === g.id)!
}

export function removerGrupo(id: string): void {
  exigir('cameras.gerenciar')
  removerGrupoBanco(id)
  gravarConfig(
    'privacidadeGrupos',
    gruposEmPrivacidade().filter((g) => g !== id)
  )
}

/** Liga ou desliga a privacidade de um grupo. Devolve as câmeras afetadas. */
export function definirPrivacidadeGrupo(id: string, ligar: boolean, quem?: Usuario): string[] {
  if (quem) exigirDe(quem, 'privacidade')
  else exigir('privacidade')
  if (!gruposBanco().some((g) => g.id === id)) throw new Error('Grupo não encontrado.')
  const atuais = new Set(gruposEmPrivacidade())
  if (ligar) atuais.add(id)
  else atuais.delete(id)
  gravarConfig('privacidadeGrupos', [...atuais])
  return [...camerasDosGrupos([id])]
}

export function gruposDoConvidado(usuarioId: string): string[] {
  exigir('usuarios.gerenciar')
  return gruposDoConvidadoBanco(usuarioId)
}

export function definirGruposConvidado(usuarioId: string, grupos: string[]): void {
  exigir('usuarios.gerenciar')
  const u = usuarioPorId(usuarioId)
  if (!u) throw new Error('Usuário não encontrado.')
  if (u.papel !== 'convidado') throw new Error('Grupos liberados valem só para convidados.')
  const existentes = new Set(gruposBanco().map((g) => g.id))
  const ids = [...new Set(Array.isArray(grupos) ? grupos : [])]
  if (ids.some((g) => !existentes.has(g))) throw new Error('Um dos grupos não existe mais.')
  definirGruposConvidadoBanco(usuarioId, ids)
}
