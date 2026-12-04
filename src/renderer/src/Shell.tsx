import { useEffect, useState, type JSX, type ReactNode } from 'react'
import {
  Ajustes,
  Arco,
  Cadeado,
  Camera,
  Escudo,
  PainelLateral,
  Mudo,
  Prompt,
  Seta,
  Som
} from './icones'
import { NomeMarca, Orbe, SLOGAN, Simbolo, type EstadoIris } from './Marca'
import { NOME_PAPEL, iniciais } from './acessoUtil'

export type Destino = 'assistente' | 'seguranca' | 'porta' | 'ajustes'

export default function Shell({
  children,
  destino,
  navegar,
  voz,
  alternarVoz,
  pensando,
  ouvindo = false,
  falando = false,
  escuta = false,
  estado,
  rostos,
  desconhecidos,
  capturando,
  usuario,
  aoBloquear
}: {
  children: ReactNode
  destino: Destino
  navegar: (destino: Destino) => void
  voz: boolean
  alternarVoz: () => void
  pensando: boolean
  /** Microfone aberto ou transcrevendo um comando de voz. */
  ouvindo?: boolean
  /** A voz da Íris tocando agora. */
  falando?: boolean
  /** Escuta contínua ligada: microfone aberto esperando "Íris". */
  escuta?: boolean
  estado: Awaited<ReturnType<typeof window.api.estado>> | null
  rostos: number
  desconhecidos: number
  capturando: boolean
  /** Quem está no painel; null enquanto bloqueado. */
  usuario: UsuarioAcesso | null
  aoBloquear: () => void
}): JSX.Element {
  const [agora, setAgora] = useState(() => new Date())
  // Sempre abre recolhida (só ícones); o botão do topo abre e fecha. Não persiste: pedido do usuário.
  const [menuAberto, setMenuAberto] = useState(false)
  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])
  const destinos = [
    {
      id: 'seguranca' as const,
      nome: 'Segurança',
      detalhe: 'Visão e monitoramento',
      icone: Escudo
    },
    {
      id: 'assistente' as const,
      nome: 'Assistente',
      detalhe: 'Consultas e comandos',
      icone: Prompt
    },
    { id: 'porta' as const, nome: 'Modo porta', detalhe: 'Monitor dedicado', icone: Camera }
  ]
  const uso = estado?.uso
  const percentual =
    uso && uso.teto > 0 ? Math.min(100, Math.max(0, (uso.usadas / uso.teto) * 100)) : 0

  return (
    <div className="app-shell">
      <header className="window-bar">
        <span className="window-brand">
          <Simbolo width={20} height={15} /> <NomeMarca /> <span>/</span> Controle do ambiente
        </span>
        <span className="window-time">
          {agora.toLocaleDateString('pt-BR')} <span>·</span> {agora.toLocaleTimeString('pt-BR')}
        </span>
      </header>
      <div className="app-body">
        <aside id="navegacao-lateral" className={`sidebar ${menuAberto ? '' : 'is-recolhida'}`}>
          <div className="brand-lockup">
            <div className="brand-emblem">
              <Simbolo width={34} height={26} />
            </div>
            <div>
              <strong>
                <NomeMarca />
              </strong>
              <small>{SLOGAN}</small>
            </div>
          </div>
          <span className="nav-caption">Navegação</span>
          <nav aria-label="Navegação principal">
            {destinos.map(({ id, nome, detalhe, icone: Icone }) => (
              <button
                key={id}
                className={`nav-item ${destino === id ? 'is-active' : ''}`}
                onClick={() => navegar(id)}
                aria-current={destino === id ? 'page' : undefined}
                title={nome}
              >
                <Icone width={19} height={19} />
                <span>
                  <strong>{nome}</strong>
                  <small>{detalhe}</small>
                </span>
                {destino === id && <i />}
              </button>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="local-status">
              <span className={`status-dot ${rostos >= 0 ? 'is-on' : ''}`} />
              <span>{rostos >= 0 ? 'Sensor conectado' : 'Sensor desconectado'}</span>
              <small>Processamento local</small>
            </div>
            {uso && (
              <div className="quota-card">
                <div>
                  <span>Solicitações hoje</span>
                  <strong>
                    {uso.usadas}
                    <small> / {uso.teto}</small>
                  </strong>
                </div>
                <div
                  className={`quota-track ${percentual >= 80 ? 'is-warning' : ''}`}
                  role="meter"
                  aria-label="Chamadas de IA utilizadas hoje"
                  aria-valuemin={0}
                  aria-valuemax={uso.teto}
                  aria-valuenow={uso.usadas}
                >
                  <i style={{ width: `${percentual}%` }} />
                </div>
                <small>{uso.restantes} disponíveis hoje</small>
              </div>
            )}
            <button
              hidden={!usuario}
              className={`nav-item nav-settings ${destino === 'ajustes' ? 'is-active' : ''}`}
              onClick={() => navegar('ajustes')}
              aria-current={destino === 'ajustes' ? 'page' : undefined}
              title="Configurações"
            >
              <Ajustes width={19} height={19} />
              <span>
                <strong>Configurações</strong>
              </span>
            </button>
            <div className="sidebar-signature">
              <span className="profile-mark">{usuario ? iniciais(usuario.nome) : '—'}</span>
              <span>
                {usuario ? usuario.nome.split(' ')[0] : 'Painel bloqueado'}
                <small>{usuario ? NOME_PAPEL[usuario.papel] : 'Desbloqueie com o PIN'}</small>
              </span>
              {usuario && (
                <button
                  className="acesso-sair"
                  onClick={aoBloquear}
                  aria-label="Bloquear o painel"
                  title="Bloquear o painel"
                >
                  <Cadeado width={16} height={16} />
                </button>
              )}
            </div>
          </div>
        </aside>
        <div className="workspace">
          <div className="workspace-bar">
            <div className="workspace-breadcrumb">
              <button
                className="menu-alternar"
                onClick={() => setMenuAberto((a) => !a)}
                aria-expanded={menuAberto}
                aria-controls="navegacao-lateral"
                aria-label={menuAberto ? 'Recolher menu' : 'Abrir menu'}
                title={menuAberto ? 'Recolher menu' : 'Abrir menu'}
              >
                <PainelLateral width={16} height={16} />
              </button>
              <span>I.R.I.S</span>
              <Seta width={12} height={12} />
              <strong>
                {destino === 'ajustes'
                  ? 'Configurações'
                  : destinos.find((d) => d.id === destino)?.nome}
              </strong>
            </div>
            <div className="workspace-tools">
              {capturando && <span className="capture-label">Capturando tela</span>}
              {/* Indicação persistente (DESIGN.md): microfone aberto não pode ser segredo. */}
              {escuta && <span className="capture-label">Microfone aberto · diga “Íris”</span>}
              <span
                className={`engine-state ${pensando || ouvindo || falando ? 'is-thinking' : ''}`}
              >
                {pensando ? (
                  <Arco width={12} height={12} className="arco" />
                ) : (
                  <span className="status-dot" />
                )}
                {pensando ? 'Processando' : ouvindo ? 'Ouvindo' : falando ? 'Falando' : 'Em espera'}
              </span>
              <button
                className="icon-button"
                onClick={alternarVoz}
                title={voz ? 'Silenciar voz' : 'Ativar voz'}
                aria-label={voz ? 'Silenciar voz' : 'Ativar voz'}
                aria-pressed={voz}
              >
                {voz ? <Som /> : <Mudo />}
              </button>
            </div>
          </div>
          <div className="workspace-content">{children}</div>
          <footer className="system-footer">
            <span>
              <span
                className={`status-dot ${desconhecidos > 0 ? 'is-alert' : rostos >= 0 ? 'is-on' : ''}`}
              />
              {desconhecidos > 0
                ? 'Presença não reconhecida'
                : rostos >= 0
                  ? 'Sensor de presença ativo'
                  : 'Sensor de presença inativo'}
            </span>
            <span className="focus-label" title={estado?.foco?.titulo}>
              {estado?.foco ? `Em foco: ${estado.foco.programa}` : 'Aguardando contexto'}
            </span>
            <span>CTRL + SPACE</span>
          </footer>
        </div>
      </div>
    </div>
  )
}

const ROTULO_ESTADO: Record<EstadoIris, string> = {
  espera: 'Em espera',
  ouvindo: 'Ouvindo',
  pensando: 'Processando',
  falando: 'Falando'
}

function saudacao(hora: number): string {
  if (hora < 5) return 'Boa madrugada'
  if (hora < 12) return 'Bom dia'
  if (hora < 18) return 'Boa tarde'
  return 'Boa noite'
}

/** A abertura: o orbe vivo e a saudação. Os dados abrem em janelas (Janelas.tsx). */
export function BoasVindas({
  estado,
  nome,
  legenda = ''
}: {
  estado: EstadoIris
  nome?: string
  /** A frase que ela está falando agora (vira legenda sob o orbe). */
  legenda?: string
}): JSX.Element {
  return (
    <div className="welcome">
      <h1 className="sr-only">Assistente</h1>
      <Orbe estado={estado} />
      <span className="welcome-estado" aria-live="polite">
        {ROTULO_ESTADO[estado]}
      </span>
      <p className="welcome-saudacao">
        {saudacao(new Date().getHours())}
        {nome ? `, ${nome.split(' ')[0]}` : ''}.
      </p>
      <p className="welcome-legenda" aria-live="polite" key={legenda}>
        {legenda}
      </p>
    </div>
  )
}
