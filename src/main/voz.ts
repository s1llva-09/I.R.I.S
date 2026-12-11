import { spawn, type ChildProcess } from 'child_process'
import { ler } from './config'
import { paraFala, paraSsml } from './textoFalado'

/**
 * Voz pelo SAPI do Windows.
 *
 * Por que não o speechSynthesis do navegador: no Electron ele existe mas
 * volta ZERO vozes — o speak() é um no-op silencioso. O Chrome tem a ponte
 * pro SAPI, o Electron não.
 *
 * Por que um processo PERSISTENTE e não um spawn por frase:
 *   - spawn custa ~285ms, e a fala é streaming (frase a frase)
 *   - processos separados falam AO MESMO TEMPO, um por cima do outro
 * Com um processo só, o $s.Speak bloqueia lá dentro e a fila sai de graça,
 * na ordem certa, sem nenhum código de fila aqui.
 */

let ps: ChildProcess | null = null

/**
 * QUANDO ela está falando. O Speak bloqueia dentro do PowerShell, então cada
 * frase escreve "I n" antes e "F n" depois na saída padrão; daqui sai o
 * estado que o orbe mostra (pulsando) e a frase atual, que vira legenda.
 */
let seq = 0
const frases = new Map<number, string>()
let ouvinte: ((e: { falando: boolean; frase: string }) => void) | null = null
export function aoMudarFala(cb: (e: { falando: boolean; frase: string }) => void): void {
  ouvinte = cb
}
function calou(): void {
  frases.clear()
  ouvinte?.({ falando: false, frase: '' })
}

/**
 * O Rate do SAPI é INTEIRO de -10 a 10, e 0 é a velocidade natural da voz.
 *
 * Não é multiplicador: 1.05 aqui vira 1 no arredondamento, e um campo com
 * "1.05" pareceria não fazer efeito nenhum. O clamp existe porque o valor vem
 * de um slider na tela e o SAPI simplesmente ignora fora da faixa, calado.
 */
function ritmo(): number {
  const n = Math.round(Number(ler('vozRitmo')))
  return Number.isFinite(n) ? Math.min(10, Math.max(-10, n)) : 1
}

// '-Command -' faz o PowerShell ler comandos do stdin até fechar.
// Prefere a voz pt-BR que NÃO seja "Desktop". As Desktop são as SAPI5 de
// ~2010 e soam robóticas; as OneCore (Maria/Daniel modernas) soam bem melhor.
// O System.Speech só enxerga as OneCore depois da cópia de registro — sem
// ela este filtro não acha nada e o fallback pega a Desktop do mesmo jeito.
//
// FUNÇÃO e não constante: o `pararFala` mata e sobe outro processo, e sem
// reler o ritmo aqui a voz voltaria na velocidade padrão toda vez que você
// interrompesse uma fala.
const preparo = (): string => `Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$br = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq 'pt-BR' }
$pt = $br | Where-Object { $_.VoiceInfo.Name -notlike '*Desktop*' } | Select-Object -First 1
if (-not $pt) { $pt = $br | Select-Object -First 1 }
if ($pt) { $s.SelectVoice($pt.VoiceInfo.Name) }
$s.Rate = ${ritmo()}
`

function processo(): ChildProcess {
  if (ps) return ps
  const p = spawn('powershell', ['-NoProfile', '-Command', '-'])
  ps = p
  p.stdin?.write(preparo())
  let resto = ''
  p.stdout?.setEncoding('utf8')
  p.stdout?.on('data', (d: string) => {
    resto += d
    const linhas = resto.split(/\r?\n/)
    resto = linhas.pop() ?? ''
    for (const l of linhas) {
      const m = /^([IF]) (\d+)$/.exec(l.trim())
      if (!m) continue
      const id = Number(m[2])
      if (m[1] === 'I') ouvinte?.({ falando: true, frase: frases.get(id) ?? '' })
      else {
        frases.delete(id)
        if (!frases.size) ouvinte?.({ falando: false, frase: '' })
      }
    }
  })
  // Morreu (kill nosso ou crash): zera pra próxima fala subir outro.
  p.on('exit', () => {
    if (ps === p) {
      ps = null
      calou()
    }
  })
  return p
}

/**
 * O texto vai em base64 de propósito. Ele vem do modelo, então pode ter
 * aspas, apóstrofo, quebra de linha, `@ — qualquer escape manual vira
 * injeção mais cedo ou mais tarde. Base64 é só [A-Za-z0-9+/=]: não existe
 * caractere capaz de escapar da string.
 */
export function falar(bruto: string): void {
  const texto = paraFala(bruto)
  if (!texto) return
  const b64 = Buffer.from(texto, 'utf8').toString('base64')
  // Com pausas de gente (ver paraSsml). Se o motor recusar o SSML, cai no texto simples.
  const ssml = Buffer.from(paraSsml(bruto), 'utf8').toString('base64')
  const id = ++seq
  frases.set(id, texto)
  const dec = (v: string): string => `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${v}'))`
  processo().stdin?.write(
    `[Console]::Out.WriteLine('I ${id}'); try { $s.SpeakSsml(${dec(ssml)}) } catch { $s.Speak(${dec(b64)}) }; [Console]::Out.WriteLine('F ${id}')\n`
  )
}

/**
 * Aplica o ritmo no processo QUE JÁ ESTÁ RODANDO.
 *
 * Não precisa respawnar porque o processo lê comandos do stdin: uma linha
 * `$s.Rate = n` chega e vale da próxima fala em diante. Matar e subir de novo
 * custaria os ~285ms do spawn pra mudar um número.
 *
 * Só toca no processo vivo — se não há nenhum, o `preparo()` já vai pegar o
 * valor novo quando ele nascer.
 */
export function ajustarRitmo(): void {
  ps?.stdin?.write(`$s.Rate = ${ritmo()}\n`)
}

/**
 * Sobe o processo antes de precisar dele. Chamado no whenReady: o spawn
 * (~285ms) acontece enquanto o app abre, não na primeira frase.
 */
export function aquecerVoz(): void {
  processo()
}

/**
 * Não dá pra esvaziar a fila do SAPI de fora do processo — o Speak já está
 * bloqueado lá dentro. Matar é o único corte.
 *
 * E já sobe o substituto na sequência: o parar() dispara quando você manda
 * uma mensagem nova, ou seja, logo antes de vários segundos de LLM pensando.
 * O spawn cabe inteiro nesse buraco e a próxima fala sai instantânea.
 */
export function pararFala(): void {
  const velho = ps
  ps = null
  velho?.kill()
  calou()
  processo()
}
