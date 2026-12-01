import { useEffect, useState, type FormEvent, type JSX } from 'react'
import { NOME_PAPEL, erroLimpo, iniciais } from './acessoUtil'
import { NomeMarca, SLOGAN, Simbolo } from './Marca'
import './assets/acesso.css'

/**
 * As telas do acesso (MELHORIAS, etapas 1 e 2): primeiro uso, bloqueio por
 * PIN, minha conta e gestão de usuários. Nada aqui DECIDE permissão — quem
 * decide é o main (acesso.ts). Esconder um botão é só para não oferecer o
 * que o main vai recusar.
 */

function Campo(props: {
  rotulo: string
  valor: string
  mudar: (v: string) => void
  tipo?: string
  dica?: string
  autoFocus?: boolean
  numerico?: boolean
  completar?: string
}): JSX.Element {
  return (
    <label className="acesso-campo">
      <span>{props.rotulo}</span>
      <input
        type={props.tipo ?? 'text'}
        value={props.valor}
        onChange={(e) =>
          props.mudar(
            props.numerico ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value
          )
        }
        inputMode={props.numerico ? 'numeric' : undefined}
        autoFocus={props.autoFocus}
        autoComplete={props.completar ?? 'off'}
        required
      />
      {props.dica && <small>{props.dica}</small>}
    </label>
  )
}

// ---------------------------------------------------------------- primeiro uso
export function ConfiguracaoInicial({ aoConcluir }: { aoConcluir: () => void }): JSX.Element {
  const [d, setD] = useState({ nome: '', login: '', senha: '', senha2: '', pin: '', pin2: '' })
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const mudar = (k: keyof typeof d) => (v: string) => setD((x) => ({ ...x, [k]: v }))

  async function criar(e: FormEvent): Promise<void> {
    e.preventDefault()
    if (d.senha !== d.senha2) return setErro('As senhas não conferem.')
    if (d.pin !== d.pin2) return setErro('Os PINs não conferem.')
    setOcupado(true)
    try {
      await window.api.acesso.configurar({
        nome: d.nome,
        login: d.login,
        senha: d.senha,
        pin: d.pin
      })
      aoConcluir()
    } catch (falha) {
      setErro(erroLimpo(falha))
    } finally {
      setOcupado(false)
    }
  }

  return (
    <main className="acesso-inicio">
      <form
        className="acesso-cartao"
        onSubmit={(e) => void criar(e)}
        aria-labelledby="acesso-inicio-titulo"
      >
        <div className="acesso-marca">
          <Simbolo width={46} height={35} />
          <div>
            <NomeMarca />
            <small>{SLOGAN}</small>
          </div>
        </div>
        <h1 id="acesso-inicio-titulo">Configure a central</h1>
        <p>
          Crie a conta de administrador. Só ela desenha áreas protegidas, cadastra rostos, gerencia
          câmeras e usuários e aprova as ações de maior risco do assistente.
        </p>
        <Campo rotulo="Seu nome" valor={d.nome} mudar={mudar('nome')} autoFocus completar="name" />
        <Campo rotulo="Usuário" valor={d.login} mudar={mudar('login')} completar="username" />
        <div className="acesso-par">
          <Campo
            rotulo="Senha"
            tipo="password"
            valor={d.senha}
            mudar={mudar('senha')}
            completar="new-password"
            dica="8+ caracteres, letras e números"
          />
          <Campo
            rotulo="Confirmar senha"
            tipo="password"
            valor={d.senha2}
            mudar={mudar('senha2')}
            completar="new-password"
          />
        </div>
        <div className="acesso-par">
          <Campo
            rotulo="PIN do painel"
            tipo="password"
            numerico
            valor={d.pin}
            mudar={mudar('pin')}
            dica="4 a 6 dígitos, para o dia a dia"
          />
          <Campo
            rotulo="Confirmar PIN"
            tipo="password"
            numerico
            valor={d.pin2}
            mudar={mudar('pin2')}
          />
        </div>
        {erro && (
          <p className="acesso-erro" role="alert">
            {erro}
          </p>
        )}
        <button className="acesso-principal" disabled={ocupado}>
          {ocupado ? 'Criando…' : 'Criar conta e entrar'}
        </button>
        <small className="acesso-rodape">
          Senha e PIN ficam só neste computador, guardados com hash.
        </small>
      </form>
    </main>
  )
}

// ---------------------------------------------------------------- bloqueio
/**
 * A tela bloqueada: as câmeras continuam visíveis atrás (o app fica inerte, não
 * escondido) e este painel é a única coisa que aceita entrada.
 */
export function TelaBloqueio({
  estado,
  aoEntrar
}: {
  estado: EstadoAcesso
  aoEntrar: () => void
}): JSX.Element {
  const [quem, setQuem] = useState(estado.usuario?.id ?? estado.usuarios[0]?.id ?? '')
  const [pin, setPin] = useState('')
  const [comSenha, setComSenha] = useState(false)
  const [login, setLogin] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState('')
  const [agora, setAgora] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])
  const espera = estado.esperaSegundos

  async function entrar(e: FormEvent): Promise<void> {
    e.preventDefault()
    try {
      if (comSenha) await window.api.acesso.entrar(login, senha)
      else await window.api.acesso.desbloquear(quem, pin)
      setPin('')
      setSenha('')
      setErro('')
      aoEntrar()
    } catch (falha) {
      setErro(erroLimpo(falha))
      setPin('')
      aoEntrar()
    }
  }

  return (
    <div
      className="acesso-bloqueio"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bloqueio-titulo"
    >
      <form className="acesso-painel" onSubmit={(e) => void entrar(e)}>
        <div className="acesso-marca">
          <Simbolo width={38} height={29} />
          <NomeMarca />
        </div>
        <time className="acesso-relogio">
          {agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
        </time>
        <h2 id="bloqueio-titulo">Painel bloqueado</h2>
        <p>As câmeras continuam ao vivo. Para agir, desbloqueie com o seu PIN.</p>

        {comSenha ? (
          <>
            <Campo rotulo="Usuário" valor={login} mudar={setLogin} autoFocus completar="username" />
            <Campo
              rotulo="Senha"
              tipo="password"
              valor={senha}
              mudar={setSenha}
              completar="current-password"
            />
          </>
        ) : (
          <>
            <div className="acesso-pessoas" role="radiogroup" aria-label="Quem vai desbloquear">
              {estado.usuarios.map((u) => (
                <button
                  type="button"
                  key={u.id}
                  role="radio"
                  aria-checked={quem === u.id}
                  className={quem === u.id ? 'is-on' : ''}
                  onClick={() => setQuem(u.id)}
                >
                  <span className="acesso-avatar">{iniciais(u.nome)}</span>
                  <span>
                    {u.nome.split(' ')[0]}
                    <small>{NOME_PAPEL[u.papel]}</small>
                  </span>
                </button>
              ))}
            </div>
            <Campo
              rotulo="PIN"
              tipo="password"
              numerico
              valor={pin}
              mudar={setPin}
              autoFocus
              completar="one-time-code"
            />
          </>
        )}

        {(erro || espera > 0) && (
          <p className="acesso-erro" role="alert">
            {espera > 0 ? `Muitas tentativas erradas. Aguarde ${espera} s.` : erro}
          </p>
        )}
        <button className="acesso-principal" disabled={espera > 0}>
          {comSenha ? 'Entrar' : 'Desbloquear'}
        </button>
        <button
          type="button"
          className="acesso-link"
          onClick={() => {
            setComSenha((c) => !c)
            setErro('')
          }}
        >
          {comSenha ? 'Usar o PIN' : 'Entrar com usuário e senha'}
        </button>
      </form>
    </div>
  )
}

// ---------------------------------------------------------------- minha conta
export function SecaoConta({ usuario }: { usuario: UsuarioAcesso }): JSX.Element {
  const [tipo, setTipo] = useState<'pin' | 'senha'>('pin')
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [aviso, setAviso] = useState('')

  async function salvar(e: FormEvent): Promise<void> {
    e.preventDefault()
    try {
      await window.api.acesso.trocar(tipo, atual, nova)
      setAviso(tipo === 'pin' ? 'PIN alterado.' : 'Senha alterada.')
      setAtual('')
      setNova('')
    } catch (falha) {
      setAviso(erroLimpo(falha))
    }
  }

  return (
    <section className="settings-group" id="ajustes-conta" aria-labelledby="ajustes-conta-titulo">
      <div className="settings-group-heading">
        <h3 id="ajustes-conta-titulo">Minha conta</h3>
        <p>
          {usuario.nome} · {NOME_PAPEL[usuario.papel]} · usuário <code>{usuario.login}</code>
        </p>
      </div>
      <form className="acesso-form-linha" onSubmit={(e) => void salvar(e)}>
        <div className="acesso-escolha" role="radiogroup" aria-label="O que trocar">
          {(['pin', 'senha'] as const).map((t) => (
            <button
              type="button"
              key={t}
              role="radio"
              aria-checked={tipo === t}
              className={tipo === t ? 'is-on' : ''}
              onClick={() => setTipo(t)}
            >
              Trocar {t === 'pin' ? 'PIN' : 'senha'}
            </button>
          ))}
        </div>
        <Campo
          rotulo="Senha atual"
          tipo="password"
          valor={atual}
          mudar={setAtual}
          completar="current-password"
        />
        <Campo
          rotulo={tipo === 'pin' ? 'Novo PIN' : 'Nova senha'}
          tipo="password"
          numerico={tipo === 'pin'}
          valor={nova}
          mudar={setNova}
          completar="new-password"
        />
        <button className="security-button security-button-primary">Salvar</button>
        {aviso && <p role="status">{aviso}</p>}
      </form>
    </section>
  )
}

// ---------------------------------------------------------------- usuários (Admin)
type Sessao = Awaited<ReturnType<typeof window.api.acesso.sessoes>>[number]
type Aprovacao = Awaited<ReturnType<typeof window.api.acesso.aprovacoes>>[number]

function aparelho(agente: string): string {
  if (/iPhone/i.test(agente)) return 'iPhone'
  if (/iPad/i.test(agente)) return 'iPad'
  if (/Android/i.test(agente)) return 'Android'
  if (/Windows/i.test(agente)) return 'Windows'
  return 'Navegador'
}

export function SecaoUsuarios({
  usuario,
  bloqueioMinutos
}: {
  usuario: UsuarioAcesso
  bloqueioMinutos: number
}): JSX.Element {
  const [usuarios, setUsuarios] = useState<(UsuarioAcesso & { criadoEm: number })[]>([])
  const [sessoes, setSessoes] = useState<Sessao[]>([])
  const [aprovacoes, setAprovacoes] = useState<Aprovacao[]>([])
  const [novo, setNovo] = useState({
    nome: '',
    login: '',
    senha: '',
    pin: '',
    papel: 'morador' as PapelAcesso
  })
  const [aviso, setAviso] = useState('')
  const [minutos, setMinutos] = useState(bloqueioMinutos)

  const recarregar = (): void => {
    void window.api.acesso
      .usuarios()
      .then(setUsuarios)
      .catch(() => {})
    void window.api.acesso
      .sessoes()
      .then(setSessoes)
      .catch(() => {})
    void window.api.acesso
      .aprovacoes()
      .then(setAprovacoes)
      .catch(() => {})
  }
  useEffect(recarregar, [])

  const tentar = async (fazer: () => Promise<unknown>, ok: string): Promise<void> => {
    try {
      await fazer()
      setAviso(ok)
      recarregar()
    } catch (falha) {
      setAviso(erroLimpo(falha))
    }
  }

  return (
    <section className="settings-group" id="ajustes-acesso" aria-labelledby="ajustes-acesso-titulo">
      <div className="settings-group-heading">
        <h3 id="ajustes-acesso-titulo">Usuários e acesso</h3>
        <p>Quem entra no painel, o que cada papel pode fazer e os celulares conectados.</p>
      </div>
      {aviso && (
        <p className="acesso-aviso" role="status">
          {aviso}
        </p>
      )}

      <label className="acesso-campo acesso-campo-curto">
        <span>Bloquear o painel depois de</span>
        <select
          value={minutos}
          onChange={(e) => {
            const v = Number(e.target.value)
            setMinutos(v)
            void tentar(
              () => window.api.acesso.bloqueioMinutos(v),
              `O painel bloqueia após ${v} min sem uso.`
            )
          }}
        >
          {[1, 2, 5, 10, 30].map((m) => (
            <option key={m} value={m}>
              {m} {m === 1 ? 'minuto' : 'minutos'} sem uso
            </option>
          ))}
        </select>
      </label>

      <h4 className="acesso-subtitulo">Pessoas</h4>
      <ul className="acesso-lista">
        {usuarios.map((u) => (
          <li key={u.id}>
            <span className="acesso-avatar">{iniciais(u.nome)}</span>
            <span className="acesso-lista-texto">
              <strong>{u.nome}</strong>
              <small>
                {u.login} · {NOME_PAPEL[u.papel]}
              </small>
            </span>
            {u.papel === 'convidado' && <GruposDoConvidado usuarioId={u.id} />}
            {u.id === usuario.id ? (
              <span className="acesso-voce">você</span>
            ) : (
              <button
                className="security-button"
                onClick={() =>
                  void tentar(
                    () => window.api.acesso.removerUsuario(u.id),
                    `${u.nome} removido(a).`
                  )
                }
              >
                Remover
              </button>
            )}
          </li>
        ))}
      </ul>

      <form
        className="acesso-novo"
        onSubmit={(e) => {
          e.preventDefault()
          void tentar(async () => {
            await window.api.acesso.criarUsuario(novo)
            setNovo({ nome: '', login: '', senha: '', pin: '', papel: 'morador' })
          }, `${novo.nome} cadastrado(a).`)
        }}
      >
        <h4 className="acesso-subtitulo">Adicionar pessoa</h4>
        <div className="acesso-par">
          <Campo
            rotulo="Nome"
            valor={novo.nome}
            mudar={(v) => setNovo((x) => ({ ...x, nome: v }))}
          />
          <Campo
            rotulo="Usuário"
            valor={novo.login}
            mudar={(v) => setNovo((x) => ({ ...x, login: v }))}
          />
        </div>
        <div className="acesso-par">
          <Campo
            rotulo="Senha inicial"
            tipo="password"
            valor={novo.senha}
            mudar={(v) => setNovo((x) => ({ ...x, senha: v }))}
            completar="new-password"
          />
          <Campo
            rotulo="PIN inicial"
            tipo="password"
            numerico
            valor={novo.pin}
            mudar={(v) => setNovo((x) => ({ ...x, pin: v }))}
          />
        </div>
        <label className="acesso-campo">
          <span>Papel</span>
          <select
            value={novo.papel}
            onChange={(e) => setNovo((x) => ({ ...x, papel: e.target.value as PapelAcesso }))}
          >
            <option value="morador">
              Morador: arma e desarma, privacidade, histórico e assistente
            </option>
            <option value="convidado">Convidado: só vê as câmeras</option>
            <option value="admin">Administrador: acesso total</option>
          </select>
        </label>
        <button className="security-button security-button-primary">Adicionar</button>
      </form>

      <h4 className="acesso-subtitulo">Celulares conectados</h4>
      {sessoes.length ? (
        <ul className="acesso-lista">
          {sessoes.map((s) => (
            <li key={s.id}>
              <span className="acesso-lista-texto">
                <strong>
                  {aparelho(s.dispositivo)} · {s.usuario}
                </strong>
                <small>Expira em {new Date(s.expiraEm).toLocaleDateString('pt-BR')}</small>
              </span>
              <button
                className="security-button"
                onClick={() =>
                  void tentar(() => window.api.acesso.revogarSessao(s.id), 'Celular desconectado.')
                }
              >
                Desconectar
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="acesso-vazio">Nenhum celular conectado agora.</p>
      )}

      <h4 className="acesso-subtitulo">Aprovações do assistente</h4>
      {aprovacoes.length ? (
        <ul className="acesso-lista acesso-auditoria">
          {aprovacoes.slice(0, 10).map((a) => (
            <li key={a.id}>
              <span className="acesso-lista-texto">
                <strong>
                  {a.status === 'aprovada'
                    ? 'Aprovada'
                    : a.status === 'recusada'
                      ? 'Recusada'
                      : 'Expirou'}{' '}
                  · nível {a.nivel}
                </strong>
                <small title={a.acao}>
                  {new Date(a.criado_em).toLocaleString('pt-BR')} · pedida por{' '}
                  {a.solicitado_por ?? '—'}
                  {a.aprovado_por ? ` · aprovada por ${a.aprovado_por}` : ''} · {a.acao}
                </small>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="acesso-vazio">Nenhuma aprovação registrada ainda.</p>
      )}
    </section>
  )
}

/** Os grupos que o convidado pode ver. Sem nenhum marcado, ele não vê câmera alguma. */
function GruposDoConvidado({ usuarioId }: { usuarioId: string }): JSX.Element {
  const [grupos, setGrupos] = useState<GrupoCamera[]>([])
  const [liberados, setLiberados] = useState<string[]>([])
  const [erro, setErro] = useState('')
  useEffect(() => {
    void Promise.all([window.api.grupos.listar(), window.api.grupos.convidado(usuarioId)])
      .then(([g, l]) => {
        setGrupos(g)
        setLiberados(l)
      })
      .catch(() => {})
  }, [usuarioId])
  if (!grupos.length)
    return <small className="acesso-grupos-convidado">Crie grupos para liberar câmeras.</small>
  return (
    <span className="acesso-grupos-convidado" role="group" aria-label="Grupos liberados">
      {grupos.map((g) => (
        <label key={g.id}>
          <input
            type="checkbox"
            checked={liberados.includes(g.id)}
            onChange={(e) => {
              const novo = e.target.checked
                ? [...liberados, g.id]
                : liberados.filter((x) => x !== g.id)
              setLiberados(novo)
              window.api.grupos
                .definirConvidado(usuarioId, novo)
                .then(() => setErro(''))
                .catch((falha) => setErro(erroLimpo(falha)))
            }}
          />
          {g.nome}
        </label>
      ))}
      {erro && <em role="alert">{erro}</em>}
    </span>
  )
}
