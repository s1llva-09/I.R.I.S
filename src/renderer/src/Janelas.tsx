import { useEffect, useRef, useState, type CSSProperties, type JSX, type ReactNode } from 'react'
import type { CameraPainel, QuadroCamera } from '../../shared/cameras'
import type { EstadoVigilancia } from '../../shared/vigilancia'
import { DesenhoVisual } from './Painel'
import { Fechar } from './icones'

/**
 * JANELAS DA ÍRIS — o que ela traz para a tela no meio da conversa: uma câmera
 * ao vivo, os eventos com foto, um gráfico. Flutuam ao lado, até três; a mais
 * nova entra por cima e a mais antiga sai. Na conversa fica uma etiqueta que
 * reabre a janela.
 */
/** `atraso` (ms) escalona a entrada quando várias abrem juntas, como na abertura do app. */
export type Janela = { id: number; visual: Visual; atraso?: number; deOrbe?: boolean }

const SINAL_VALIDO = 6000
const ROTULO: Record<Visual['tipo'], string> = {
  camera: 'Câmera',
  eventos: 'Proteção',
  barra: 'Dados',
  linha: 'Dados',
  pizza: 'Dados',
  kpi: 'Dados',
  tabela: 'Dados',
  resumo: 'Ambiente',
  atividade: 'Proteção',
  dia: 'Hoje',
  noticias: 'Radar',
  navegar: 'Tela'
}

type Noticias = Awaited<ReturnType<typeof window.api.noticias>>

/** "há 2 h", "há 15 min", ou a data quando passa de um dia. */
function haQuanto(iso: string | null): string {
  if (!iso) return ''
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 60) return `há ${min} min`
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

/** Manchetes como texto puro (são de terceiros); o link abre no navegador. */
function NoticiasAoVivo({ tema }: { tema: string }): JSX.Element {
  const [n, setN] = useState<Noticias | null>(null)
  useEffect(() => {
    let vivo = true
    void window.api
      .noticias(tema)
      .then((x) => vivo && setN(x))
      .catch(() => vivo && setN({ configurado: true, itens: [], erro: 'Sem conexão.' }))
    return () => {
      vivo = false
    }
  }, [tema])
  if (!n) return <p className="janela-noticias-vazio">Buscando as manchetes…</p>
  if (!n.configurado)
    return (
      <p className="janela-noticias-vazio">
        Para ver as notícias, cole uma chave da Tavily em Configurações → Conexão e modelos.
      </p>
    )
  if (!n.itens.length)
    return <p className="janela-noticias-vazio">{n.erro ?? 'Nenhuma notícia agora.'}</p>
  return (
    <ol className="janela-noticias">
      {n.itens.map((item, i) => (
        <li key={item.url} style={{ '--i': i } as CSSProperties}>
          <a href={item.url} target="_blank" rel="noreferrer">
            <small>
              {item.fonte}
              {item.quando && ` · ${haQuanto(item.quando)}`}
            </small>
            <span>{item.titulo}</span>
          </a>
        </li>
      ))}
    </ol>
  )
}

type Dia = Awaited<ReturnType<typeof window.api.dia>>

/** Uso do PC em barras e a fila de tarefas. Barra amarela acima de 85%. */
function DiaAoVivo(): JSX.Element {
  const [d, setD] = useState<Dia | null>(null)
  useEffect(() => {
    let vivo = true
    const ler = (): void =>
      void window.api
        .dia()
        .then((x) => vivo && setD(x))
        .catch(() => {})
    ler()
    const t = window.setInterval(ler, 5000)
    return () => {
      vivo = false
      window.clearInterval(t)
    }
  }, [])
  const barras: [string, number | undefined][] = [
    ['Processador', d?.cpu],
    ['Memória', d?.memoria],
    ['Disco C:', d?.disco]
  ]
  return (
    <div className="janela-dia">
      {d?.clima ? (
        <div className="janela-clima">
          <strong>{d.clima.temperatura}°</strong>
          <div>
            <span>
              {d.clima.descricao} · {d.clima.cidade}
            </span>
            <small>
              mín {d.clima.minima}° · máx {d.clima.maxima}° · chuva {d.clima.chuva}%
            </small>
          </div>
        </div>
      ) : d?.climaErro ? (
        <p className="janela-dia-vazio">{d.climaErro}</p>
      ) : d ? (
        <p className="janela-dia-vazio">Clima: informe sua cidade em Configurações → Voz e dia.</p>
      ) : null}
      {barras.map(([rotulo, v]) => (
        <div key={rotulo} className="janela-barra">
          <span>{rotulo}</span>
          <div
            role="meter"
            aria-label={rotulo}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={v}
          >
            <i style={{ width: `${v ?? 0}%` }} className={(v ?? 0) > 85 ? 'is-alto' : ''} />
          </div>
          <b>{v === undefined ? '—' : `${v}%`}</b>
        </div>
      ))}
      <small>Tarefas na fila</small>
      {d && !d.tarefas.length && <p className="janela-dia-vazio">Nenhuma tarefa agendada.</p>}
      <ul>
        {d?.tarefas.map((t, i) => (
          <li key={i}>
            <span className={`janela-dia-status is-${t.status}`} />
            {t.descricao}
          </li>
        ))}
      </ul>
    </div>
  )
}

const HORA = 3_600_000
const DETECCAO = new Set(['pessoa', 'animal', 'veiculo', 'suspeito'])
const MODO: Record<EstadoVigilancia['modo'], string> = {
  armado: 'Armada',
  preparando: 'Preparando',
  desarmado: 'Desarmada',
  erro: 'Indisponível'
}

/** Leitura do ambiente a cada 5 s. Sem dado, as telas mostram "—", nunca um número inventado. */
function useAmbiente(): {
  v: EstadoVigilancia
  cams: CameraPainel[]
  uso: { usadas: number; teto: number }
  agora: number
} | null {
  const [dados, setDados] = useState<ReturnType<typeof useAmbiente>>(null)
  useEffect(() => {
    let vivo = true
    const ler = (): void =>
      void Promise.all([
        window.api.vigilancia.estado(),
        window.api.central.listar(),
        window.api.estado()
      ])
        .then(([v, cams, e]) => vivo && setDados({ v, cams, uso: e.uso, agora: Date.now() }))
        .catch(() => {})
    ler()
    const t = window.setInterval(ler, 5000)
    return () => {
      vivo = false
      window.clearInterval(t)
    }
  }, [])
  return dados
}

function ResumoAoVivo(): JSX.Element {
  const d = useAmbiente()
  const online =
    d?.cams.filter((c) => c.ligada && c.ultimoQuadro && d.agora - c.ultimoQuadro < SINAL_VALIDO)
      .length ?? 0
  const alertas =
    d?.v.eventos.filter((e) => DETECCAO.has(e.tipo) && d.agora - e.momento < 24 * HORA).length ?? 0
  const leituras: [string, ReactNode][] = [
    ['Proteção', d ? MODO[d.v.modo] : '—'],
    [
      'Câmeras ao vivo',
      d ? (
        <>
          {online}
          <span>/{d.cams.length}</span>
        </>
      ) : (
        '—'
      )
    ],
    ['Alertas · 24 h', d ? alertas : '—'],
    [
      'IA hoje',
      d ? (
        <>
          {d.uso.usadas}
          <span>/{d.uso.teto}</span>
        </>
      ) : (
        '—'
      )
    ]
  ]
  return (
    <>
      <div className="janela-resumo">
        {leituras.map(([rotulo, valor]) => (
          <div key={rotulo}>
            <small>{rotulo}</small>
            <strong>{valor}</strong>
          </div>
        ))}
      </div>
      <GraficoAtividade d={d} />
    </>
  )
}

function GraficoAtividade({ d }: { d: ReturnType<typeof useAmbiente> }): JSX.Element {
  const alertas =
    d?.v.eventos.filter((e) => DETECCAO.has(e.tipo) && d.agora - e.momento < 24 * HORA) ?? []
  // 24 colunas, da mais antiga (−24 h) até a hora corrente.
  const horas = Array.from(
    { length: 24 },
    (_, i) => alertas.filter((e) => Math.floor((d!.agora - e.momento) / HORA) === 23 - i).length
  )
  const pico = Math.max(...horas)
  const horaPico = d ? new Date(d.agora - (23 - horas.indexOf(pico)) * HORA).getHours() : 0
  return (
    <figure className="janela-atividade">
      <figcaption>
        {!d
          ? '—'
          : pico
            ? `${alertas.length === 1 ? '1 detecção' : `${alertas.length} detecções`} · pico de ${pico} às ${String(horaPico).padStart(2, '0')}h`
            : 'Tudo calmo: nenhuma detecção'}
      </figcaption>
      <svg
        viewBox="0 0 240 44"
        preserveAspectRatio="none"
        role="img"
        aria-label={`Detecções por hora nas últimas 24 horas: ${alertas.length} no total`}
      >
        {horas.map((n, i) => {
          // Hora sem detecção vira um ponto na linha de base: dá ritmo sem fingir dado.
          if (!n) return <circle key={i} cx={i * 10 + 5} cy={42} r={1.2} />
          const h = 6 + (n / pico) * 34
          return <rect key={i} x={i * 10 + 1.5} y={44 - h} width="7" height={h} rx="1.5" />
        })}
      </svg>
      <div className="janela-eixo">
        <span>−24 h</span>
        <span>−12 h</span>
        <span>agora</span>
      </div>
    </figure>
  )
}

function AtividadeAoVivo(): JSX.Element {
  return <GraficoAtividade d={useAmbiente()} />
}

function CameraAoVivo({ id }: { id: string }): JSX.Element {
  const [quadro, setQuadro] = useState<QuadroCamera | null>(null)
  const [agora, setAgora] = useState(Date.now)
  const [conectando, setConectando] = useState(false)
  useEffect(() => {
    let vivo = true
    const ler = (): void =>
      void window.api.central
        .quadro(id)
        .then((q) => {
          if (!vivo) return
          setQuadro(q)
          setAgora(Date.now())
        })
        .catch(() => {})
    ler()
    const t = window.setInterval(ler, 700)
    return () => {
      vivo = false
      window.clearInterval(t)
    }
  }, [id])
  const aoVivo = !!quadro && !quadro.foto && agora - quadro.momento < SINAL_VALIDO
  // Estado honesto (DESIGN.md): imagem velha aparece apagada e rotulada, nunca como "ao vivo".
  const selo = aoVivo ? 'Ao vivo' : quadro?.foto ? 'Foto' : quadro ? 'Imagem antiga' : 'Sem imagem'
  return (
    <div className={`janela-camera ${aoVivo ? '' : 'is-parada'}`}>
      {quadro && <img src={`data:image/jpeg;base64,${quadro.jpeg}`} alt="Imagem da câmera" />}
      <span className={`janela-selo ${aoVivo ? 'is-vivo' : ''}`}>{selo}</span>
      {!aoVivo && (
        <button
          className="security-button"
          disabled={conectando}
          onClick={() => {
            setConectando(true)
            void window.api.central
              .conectar(id)
              .catch(() => {})
              .finally(() => setConectando(false))
          }}
        >
          {conectando ? 'Conectando…' : 'Conectar'}
        </button>
      )}
    </div>
  )
}

function ListaEventos({ dados }: { dados: Visual['dados'] }): JSX.Element {
  return (
    <ol className="janela-eventos">
      {dados.map((e, i) => (
        <li key={i}>
          {e.imagem ? <img src={String(e.imagem)} alt="" /> : <span className="janela-sem-foto" />}
          <div>
            <time>
              {new Date(Number(e.momento)).toLocaleString('pt-BR', {
                dateStyle: 'short',
                timeStyle: 'short'
              })}{' '}
              · {String(e.camera)}
            </time>
            <p>{String(e.texto)}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}

let topo = 31 // z-index da janela mais à frente; sobe a cada toque

/**
 * Arrasta pelo cabeçalho (botões dele continuam sendo botões), traz para a
 * frente ao tocar e volta ao lugar com duplo clique. Sem dependência: pointer
 * events + translate.
 */
function Flutuante({
  titulo,
  atraso = 0,
  saindo = false,
  deOrbe = false,
  children
}: {
  titulo: string
  atraso?: number
  saindo?: boolean
  /** Aberta pela Íris no meio da conversa: brota de dentro do orbe. */
  deOrbe?: boolean
  children: ReactNode
}): JSX.Element {
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [z, setZ] = useState(topo)
  const inicio = useRef<{ x: number; y: number; px: number; py: number } | null>(null)
  return (
    <section
      className={`janela ${inicio.current ? 'is-arrastando' : ''} ${saindo ? 'is-saindo' : ''} ${deOrbe ? 'de-orbe' : ''}`}
      aria-label={titulo}
      style={{
        transform: `translate(${pos.x}px, ${pos.y}px)`,
        zIndex: z,
        animationDelay: `${atraso}ms`
      }}
      onPointerDown={() => setZ(++topo)}
    >
      <div
        className="janela-alca"
        title="Arraste para mover · duplo clique volta ao lugar"
        onDoubleClick={() => setPos({ x: 0, y: 0 })}
        onPointerDown={(e) => {
          // Só pelo cabeçalho: no corpo há links, botões e a imagem da câmera.
          const alvo = e.target as HTMLElement
          if (!alvo.closest('header') || alvo.closest('button, a')) return
          try {
            e.currentTarget.setPointerCapture(e.pointerId)
          } catch {
            // ponteiro sintético (teste) ou já liberado: o arraste segue sem captura
          }
          inicio.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }
        }}
        onPointerMove={(e) => {
          const i = inicio.current
          if (i) setPos({ x: i.px + e.clientX - i.x, y: i.py + e.clientY - i.y })
        }}
        onPointerUp={() => (inicio.current = null)}
        onPointerCancel={() => (inicio.current = null)}
      >
        {children}
      </div>
    </section>
  )
}

export default function Janelas({
  janelas,
  fechar
}: {
  janelas: Janela[]
  fechar: (id: number) => void
}): JSX.Element | null {
  // Fechar anima a saída (200 ms) antes de tirar a janela da lista.
  const [saindo, setSaindo] = useState<Set<number>>(() => new Set())
  const sair = (id: number): void => {
    setSaindo((s) => new Set(s).add(id))
    window.setTimeout(() => {
      fechar(id)
      setSaindo((s) => {
        const n = new Set(s)
        n.delete(id)
        return n
      })
    }, 200)
  }
  if (!janelas.length) return null
  return (
    <div className="janelas" aria-label="Janelas abertas pela Íris">
      {[...janelas].reverse().map(({ id, visual: v, atraso, deOrbe }) => (
        <Flutuante
          key={id}
          titulo={v.titulo}
          atraso={atraso}
          deOrbe={deOrbe}
          saindo={saindo.has(id)}
        >
          <header>
            <div>
              <small>
                {ROTULO[v.tipo] ?? 'Dados'}
                {v.tipo === 'camera' && v.dados[0]?.ambiente
                  ? ` • ${String(v.dados[0].ambiente)}`
                  : ''}
              </small>
              <strong>{v.titulo}</strong>
            </div>
            <button onClick={() => sair(id)} aria-label={`Fechar ${v.titulo}`} title="Fechar">
              <Fechar width={14} height={14} />
            </button>
          </header>
          <div className="janela-corpo">
            {v.tipo === 'camera' ? (
              <CameraAoVivo id={String(v.dados[0]?.id ?? '')} />
            ) : v.tipo === 'eventos' ? (
              <ListaEventos dados={v.dados} />
            ) : v.tipo === 'resumo' ? (
              <ResumoAoVivo />
            ) : v.tipo === 'atividade' ? (
              <AtividadeAoVivo />
            ) : v.tipo === 'dia' ? (
              <DiaAoVivo />
            ) : v.tipo === 'noticias' ? (
              <NoticiasAoVivo tema={String(v.dados[0]?.tema ?? '')} />
            ) : (
              <DesenhoVisual visual={v} />
            )}
          </div>
        </Flutuante>
      ))}
    </div>
  )
}
