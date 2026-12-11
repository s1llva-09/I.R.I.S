/**
 * O que a resposta ESCRITA tem e a voz não deve ler: marcação de markdown,
 * links, emojis, blocos de código. Lido em voz alta, "asterisco asterisco" e
 * "h t t p s dois pontos" são o que mais faz a Íris soar robótica.
 * Puro (sem Electron) para o teste rodar no Node.
 */
function limpar(texto: string): string {
  return (
    texto
      // Código não se fala.
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]*)`/g, '$1')
      // [texto](link) → texto; link solto some.
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/gi, ' ')
      // Títulos, citações e marcadores de lista no começo da linha.
      .replace(/^[ \t]*(?:#{1,6}|>|[-*+•]|\d+[.)])[ \t]+/gm, '')
      // Negrito e itálico.
      .replace(/(\*\*|__)(.+?)\1/g, '$2')
      .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,!?;:]|$)/g, '$1$2')
      // Sobras de marcação; o _ só fora de palavra (snake_case fica).
      .replace(/[*#~|]+|(?<!\w)_+|_+(?!\w)/g, ' ')
      // Emojis e símbolos pictográficos.
      .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
      // Unidades que a voz lê errado.
      .replace(/\s*°\s*C\b/g, ' graus')
      .replace(/°/g, ' graus')
      .replace(/\bkm\/h\b/gi, 'quilômetros por hora')
  )
}

/** Texto puro, numa linha só: a legenda e o que os testes comparam. */
export function paraFala(texto: string): string {
  return limpar(texto).replace(/\s+/g, ' ').trim()
}

const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * O mesmo texto com PAUSAS de gente: respiro maior entre parágrafos, médio no
 * fim da frase, curto na vírgula, e um fio mais devagar. A voz sozinha lê tudo
 * no mesmo compasso, e é isso que soa robô.
 * ponytail: pausas fixas; se ficar lento ou rápido, ajustar os ms aqui.
 */
export function paraSsml(bruto: string): string {
  const paragrafos = limpar(bruto)
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  if (!paragrafos.length) return ''
  const corpo = paragrafos
    .map((p) =>
      // Marca as pausas ANTES de escapar: o ";" do "&amp;" não pode virar pausa.
      xml(
        p
          .replace(/([.!?…])\s+(?=\S)/g, '$1\u0001F')
          .replace(/([,;:])\s+(?=\S)/g, '$1\u0001V')
      )
        .replace(/\u0001F/g, ' <break time="320ms"/> ')
        .replace(/\u0001V/g, ' <break time="140ms"/> ')
    )
    .join(' <break time="600ms"/> ')
  return `<speak version="1.0" xml:lang="pt-BR" xmlns="http://www.w3.org/2001/10/synthesis"><prosody rate="-4%">${corpo}</prosody></speak>`
}
