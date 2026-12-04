import type { JSX, SVGProps } from 'react'

/**
 * A marca I.R.I.S (arquivos originais em docs/marca).
 *
 * Embutida como SVG e não como <img>: a CSP do renderer só aceita imagem
 * local ou data:, e o desenho precisa obedecer ao tema — o traço segue
 * --marca-traco e a íris segue o acento, então o símbolo nunca fica de
 * outra cor que o resto da interface.
 */
export function Simbolo(props: SVGProps<SVGSVGElement>): JSX.Element {
  return (
    <svg
      viewBox="16 28 168 126"
      width="28"
      height="21"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M100 36 L24 100 Q62 146 100 146 Q138 146 176 100 Z"
        stroke="var(--marca-traco)"
        strokeWidth="11"
      />
      {/* Agrupada para o orbe poder fazê-la "olhar em volta" (só lá ela se move). */}
      <g className="simbolo-iris">
        <circle
          cx="100"
          cy="99"
          r="27"
          stroke="var(--color-sinal)"
          strokeWidth="9"
          strokeDasharray="150 20"
          pathLength={170}
          transform="rotate(-38 100 99)"
        />
        <circle cx="100" cy="99" r="10" fill="var(--color-sinal)" />
        <circle cx="108" cy="91" r="3.6" fill="#fff" />
      </g>
    </svg>
  )
}

/**
 * O orbe da abertura: anéis de HUD em volta do símbolo. Parado em repouso;
 * só se mexe com estado real — microfone aberto (pulsa) ou processando (gira).
 * DESIGN.md: nada de movimento simulando análise que não existe.
 */
export type EstadoIris = 'espera' | 'ouvindo' | 'pensando' | 'falando'
export function Orbe({ estado }: { estado: EstadoIris }): JSX.Element {
  return (
    <svg
      className={`orbe is-${estado}`}
      viewBox="0 0 200 200"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="orbe-nucleo">
          <stop offset="0" stopColor="var(--color-sinal)" stopOpacity="0.22" />
          <stop offset="1" stopColor="var(--color-sinal)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="62" fill="url(#orbe-nucleo)" className="orbe-nucleo" />
      <circle
        className="orbe-ticks"
        cx="100"
        cy="100"
        r="94"
        stroke="var(--color-sinal)"
        strokeOpacity="0.35"
        strokeDasharray="1 5"
      />
      <circle
        className="orbe-fio"
        cx="100"
        cy="100"
        r="84"
        stroke="var(--color-sinal)"
        strokeOpacity="0.12"
      />
      <circle
        className="orbe-a"
        cx="100"
        cy="100"
        r="74"
        stroke="var(--color-sinal)"
        strokeOpacity="0.7"
        strokeWidth="2"
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray="22 6 8 14 30 20"
      />
      <circle
        className="orbe-b"
        cx="100"
        cy="100"
        r="62"
        stroke="var(--color-sinal)"
        strokeOpacity="0.3"
        pathLength={100}
        strokeDasharray="10 4"
      />
      <g className="orbe-olho">
        <Simbolo x="56" y="67" width="88" height="66" />
      </g>
      {/* Varredura de ignição: passa uma vez ao abrir. */}
      <rect className="orbe-scan" x="12" y="10" width="176" height="2" rx="1" fill="var(--color-sinal)" />
    </svg>
  )
}

/** O nome com os pontos no acento, como no logotipo. */
export function NomeMarca({ className = '' }: { className?: string }): JSX.Element {
  return (
    <span className={`marca-nome ${className}`} role="img" aria-label="I.R.I.S">
      I<i>.</i>R<i>.</i>I<i>.</i>S
    </span>
  )
}

export const SLOGAN = 'Sua casa, sempre sob os seus olhos.'
