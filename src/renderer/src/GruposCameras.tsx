import { useCallback, useEffect, useState, type JSX } from 'react'
import { erroLimpo, useAcesso, plural } from './acessoUtil'

/**
 * GRUPOS DE CÂMERAS (MELHORIAS, etapas 3 e 4).
 *
 * Organiza as câmeras por ambiente e liga a privacidade só de uma parte da
 * casa. Quem decide o que cada papel pode fazer é o main; aqui os controles
 * só aparecem para quem o main vai aceitar.
 */

/** A mesma paleta de grupos.ts (CORES_GRUPO). */
const CORES = ['#35e0f2', '#5ad19c', '#f2c46d', '#ff8b98', '#a99cff']

type Camera = Awaited<ReturnType<typeof window.api.central.listar>>[number]
type Formulario = { id?: string; nome: string; cor: string; cameras: string[] }

export default function GruposCameras(): JSX.Element {
  const [acesso] = useAcesso()
  const papel = acesso?.usuario?.papel
  const admin = papel === 'admin'
  const podePrivacidade = papel === 'admin' || papel === 'morador'
  const [grupos, setGrupos] = useState<GrupoCamera[]>([])
  const [cameras, setCameras] = useState<Camera[]>([])
  const [form, setForm] = useState<Formulario | null>(null)
  const [aviso, setAviso] = useState('')

  const recarregar = useCallback(async (): Promise<void> => {
    const [g, c] = await Promise.allSettled([
      window.api.grupos.listar(),
      window.api.central.listar()
    ])
    if (g.status === 'fulfilled') setGrupos(g.value)
    if (c.status === 'fulfilled') setCameras(c.value)
  }, [])
  useEffect(() => {
    const ler = (): void => {
      void Promise.allSettled([window.api.grupos.listar(), window.api.central.listar()]).then(
        ([g, c]) => {
          if (g.status === 'fulfilled') setGrupos(g.value)
          if (c.status === 'fulfilled') setCameras(c.value)
        }
      )
    }
    ler()
    const id = window.setInterval(ler, 8000)
    return () => window.clearInterval(id)
  }, [])

  const tentar = async (fazer: () => Promise<unknown>, ok: string): Promise<void> => {
    try {
      await fazer()
      setAviso(ok)
      await recarregar()
    } catch (e) {
      setAviso(erroLimpo(e))
    }
  }

  const nomeDa = (id: string): string => cameras.find((c) => c.id === id)?.nome ?? 'Câmera removida'
  const semGrupo = cameras.filter((c) => !grupos.some((g) => g.cameras.includes(c.id)))

  return (
    <section
      id="seguranca-grupos"
      className="security-panel grupos-painel"
      aria-labelledby="grupos-titulo"
    >
      <div className="grupos-cabecalho">
        <div>
          <h2 id="grupos-titulo">Grupos de câmeras</h2>
          <p>
            Organize por ambiente para filtrar a central, liberar câmeras para convidados, proteger
            só uma parte da casa e ligar a privacidade por grupo.
          </p>
        </div>
        {admin && !form && (
          <button
            className="security-button security-button-primary"
            onClick={() => setForm({ nome: '', cor: CORES[0], cameras: [] })}
          >
            Novo grupo
          </button>
        )}
      </div>
      {aviso && (
        <p className="grupos-aviso" role="status">
          {aviso}
        </p>
      )}

      {form && (
        <form
          className="grupos-form"
          onSubmit={(e) => {
            e.preventDefault()
            void tentar(async () => {
              await window.api.grupos.salvar(form)
              setForm(null)
            }, `Grupo ${form.nome} salvo.`)
          }}
        >
          <label className="acesso-campo">
            <span>Nome do grupo</span>
            <input
              value={form.nome}
              onChange={(e) => setForm({ ...form, nome: e.target.value })}
              placeholder="Externas, Garagem, Internas…"
              autoFocus
              required
            />
          </label>
          <fieldset className="grupos-cores">
            <legend>Cor</legend>
            {CORES.map((cor) => (
              <button
                type="button"
                key={cor}
                aria-label={`Cor ${cor}`}
                aria-pressed={form.cor === cor}
                style={{ background: cor }}
                onClick={() => setForm({ ...form, cor })}
              />
            ))}
          </fieldset>
          <fieldset className="grupos-cameras">
            <legend>Câmeras do grupo</legend>
            {cameras.length ? (
              cameras.map((c) => (
                <label key={c.id}>
                  <input
                    type="checkbox"
                    checked={form.cameras.includes(c.id)}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        cameras: e.target.checked
                          ? [...form.cameras, c.id]
                          : form.cameras.filter((x) => x !== c.id)
                      })
                    }
                  />
                  {c.nome} <small>{c.ambiente}</small>
                </label>
              ))
            ) : (
              <p>Cadastre câmeras na central para montar grupos.</p>
            )}
          </fieldset>
          <div className="grupos-acoes">
            <button className="security-button security-button-primary">Salvar grupo</button>
            <button type="button" className="security-button" onClick={() => setForm(null)}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      {grupos.length ? (
        <ul className="grupos-lista">
          {grupos.map((g) => (
            <li
              key={g.id}
              className={g.privacidade ? 'is-privado' : ''}
              style={{ ['--cor-grupo' as string]: g.cor }}
            >
              <div className="grupos-topo">
                <strong>{g.nome}</strong>
                <span>{plural(g.cameras.length, 'câmera', 'câmeras')}</span>
              </div>
              <p>
                {g.cameras.length
                  ? g.cameras.map(nomeDa).join(' · ')
                  : 'Nenhuma câmera neste grupo.'}
              </p>
              <div className="grupos-acoes">
                {podePrivacidade && (
                  <button
                    className="security-button"
                    aria-pressed={g.privacidade}
                    onClick={() =>
                      void tentar(
                        () => window.api.grupos.privacidade(g.id, !g.privacidade),
                        g.privacidade
                          ? `Privacidade desligada em ${g.nome}. As câmeras podem voltar a conectar.`
                          : `Privacidade em ${g.nome}: câmeras pausadas e fora da análise.`
                      )
                    }
                  >
                    {g.privacidade ? 'Privacidade ligada' : 'Ligar privacidade'}
                  </button>
                )}
                {admin && (
                  <>
                    <button className="security-button" onClick={() => setForm({ ...g })}>
                      Editar
                    </button>
                    <button
                      className="security-button"
                      onClick={() =>
                        void tentar(
                          () => window.api.grupos.remover(g.id),
                          `Grupo ${g.nome} removido.`
                        )
                      }
                    >
                      Remover
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="grupos-vazio">
          {admin
            ? 'Nenhum grupo ainda. Crie um para separar, por exemplo, as câmeras externas das internas.'
            : 'Nenhum grupo de câmeras criado.'}
        </p>
      )}
      {grupos.length > 0 && semGrupo.length > 0 && (
        <p className="grupos-sem">
          Sem grupo (funcionam normalmente): {semGrupo.map((c) => c.nome).join(' · ')}
        </p>
      )}
    </section>
  )
}
