import { useEffect, useState, type JSX } from 'react'
import { diagnosticarImagem } from './diagnostico'
import { definirFonteTeste, pararPresenca, pararQuadros, type EstadoSensor } from './presenca'

export default function SegurancaExtras({
  sensor,
  aoMudar
}: {
  sensor: EstadoSensor
  aoMudar: () => void
}): JSX.Element {
  const [qualidade, setQualidade] = useState<ReturnType<typeof diagnosticarImagem>>({
    luz: null,
    avisos: []
  })
  const [eventos, setEventos] = useState<Awaited<ReturnType<typeof window.api.seguranca.visuais>>>(
    []
  )
  const [miniaturas, setMiniaturas] = useState(false)
  const [mensagem, setMensagem] = useState('')
  const [erroRede, setErroRede] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [agora, setAgora] = useState(Date.now)
  const [confirmar, setConfirmar] = useState<'imagens' | 'historico' | null>(null)
  useEffect(() => {
    let vivo = true
    void window.api.config.ler().then((c) => {
      if (vivo) setMiniaturas(Boolean(c.miniaturasSeguranca))
    })
    const atualizar = async (): Promise<void> => {
      try {
        const [lista, rede] = await Promise.all([
          window.api.seguranca.visuais(),
          window.api.camera.erro()
        ])
        if (vivo) {
          setErroRede(rede)
          setAgora(Date.now())
          setEventos(lista)
          setQualidade(diagnosticarImagem())
        }
      } catch {
        if (vivo) setMensagem('Não foi possível atualizar o histórico visual.')
      }
    }
    void atualizar()
    const timer = window.setInterval(() => void atualizar(), 2000)
    return () => {
      vivo = false
      window.clearInterval(timer)
    }
  }, [])
  const executar = async (tarefa: () => Promise<void>): Promise<void> => {
    if (ocupado) return
    setOcupado(true)
    try {
      await tarefa()
    } catch (e) {
      setMensagem((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  const conexao = !sensor.ativo
    ? { valor: 'Pausada', tom: 'neutro' }
    : sensor.sinal
      ? { valor: 'Recebendo', tom: 'ok' }
      : erroRede.includes('Reconectando') || sensor.erro?.includes('Reconectando')
        ? { valor: 'Reconectando', tom: 'atencao' }
        : { valor: sensor.erro?.includes('parada') ? 'Imagem parada' : 'Sem sinal', tom: 'perigo' }
  const segundos = sensor.ultimoQuadroEm
    ? Math.max(0, Math.floor((agora - sensor.ultimoQuadroEm) / 1000))
    : null
  const leituras = [
    { rotulo: 'Conexão', ...conexao },
    {
      rotulo: 'Último quadro',
      valor: sensor.fonte === 'teste' ? 'Foto' : segundos === null ? '—' : `há ${segundos} s`,
      tom: segundos === null ? 'neutro' : segundos < 6 ? 'ok' : 'perigo'
    },
    {
      rotulo: 'Luminosidade',
      valor: qualidade.luz === null ? '—' : `${qualidade.luz}%`,
      tom:
        qualidade.luz === null
          ? 'neutro'
          : qualidade.luz < 20 || qualidade.luz > 90
            ? 'atencao'
            : 'ok'
    }
  ]
  // Repetições seguidas viram uma linha só, com contador: "Sinal indisponível ×6".
  const linhas: { e: (typeof eventos)[number]; vezes: number }[] = []
  for (const e of eventos) {
    const ultima = linhas.at(-1)
    if (ultima && ultima.e.texto === e.texto && !e.miniatura) ultima.vezes++
    else linhas.push({ e, vezes: 1 })
  }
  return (
    <section className="security-panel security-extras">
      <div className="diag-topo">
        <h2>Diagnóstico e privacidade</h2>
        <button
          className="security-button"
          disabled={ocupado}
          onClick={() =>
            void executar(async () => {
              pararPresenca()
              pararQuadros()
              await definirFonteTeste(null)
              await window.api.seguranca.privacidade()
              aoMudar()
              setMensagem(
                'Privacidade ativada: câmera, análise e conexões encerradas. Para retomar, use Ativar câmera.'
              )
            })
          }
        >
          Ativar privacidade
        </button>
      </div>
      <div className="diag-leituras">
        {leituras.map((l) => (
          <div key={l.rotulo} className={`diag-leitura tom-${l.tom}`}>
            <small>{l.rotulo}</small>
            <strong>{l.valor}</strong>
          </div>
        ))}
      </div>
      {(sensor.erro?.includes('parada') || qualidade.avisos.length > 0) && (
        <p className="diag-aviso">
          {sensor.erro?.includes('parada') ? sensor.erro : qualidade.avisos.join(' ')}
        </p>
      )}
      {mensagem && (
        <p className="diag-aviso" role="status">
          {mensagem}
        </p>
      )}

      <div className="diag-historico-topo">
        <h3>
          Histórico visual <small>· 50 mais recentes</small>
        </h3>
        <label className="diag-chave">
          <input
            type="checkbox"
            role="switch"
            className="vigia-chave"
            checked={miniaturas}
            disabled={ocupado}
            onChange={(e) => {
              const ativa = e.target.checked
              void executar(async () => {
                if (!(await window.api.config.gravar('miniaturasSeguranca', ativa)))
                  throw new Error('Não foi possível salvar a preferência.')
                setMiniaturas(ativa)
                aoMudar()
                setMensagem(
                  ativa
                    ? 'Novos eventos podem guardar miniaturas neste computador.'
                    : 'Novos eventos sem imagens. Para remover as anteriores, use Apagar imagens.'
                )
              })
            }}
          />
          Miniaturas
        </label>
        <button className="diag-link" disabled={ocupado} onClick={() => setConfirmar('imagens')}>
          Apagar imagens
        </button>
        <button className="diag-link" disabled={ocupado} onClick={() => setConfirmar('historico')}>
          Apagar histórico
        </button>
      </div>
      {confirmar && (
        <div className="security-notice" role="alert">
          <span>
            {confirmar === 'imagens'
              ? 'Remover todas as miniaturas salvas?'
              : 'Remover eventos visuais e alarmes de presença? As decisões de risco permanecem.'}
          </span>
          <button
            disabled={ocupado}
            onClick={() =>
              void executar(async () => {
                await window.api.seguranca.limpar(confirmar)
                setEventos(await window.api.seguranca.visuais())
                setConfirmar(null)
                aoMudar()
                setMensagem('Registros removidos.')
              })
            }
          >
            Confirmar exclusão
          </button>
          <button onClick={() => setConfirmar(null)}>Cancelar</button>
        </div>
      )}
      <ol className="diag-linha-tempo">
        {!linhas.length && <li className="diag-vazio">Nenhuma mudança de presença registrada.</li>}
        {linhas.map(({ e, vezes }) => (
          <li key={e.id}>
            <time>{new Date(e.momento).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</time>
            <span>
              {e.texto}
              {vezes > 1 && <b> ×{vezes}</b>}
            </span>
            {e.miniatura && <img src={e.miniatura} alt="Imagem capturada no evento" loading="lazy" />}
          </li>
        ))}
      </ol>
    </section>
  )
}
