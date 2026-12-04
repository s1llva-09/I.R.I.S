/**
 * O que a resposta ESCRITA tem e a voz não deve ler: marcação de markdown,
 * links, emojis, blocos de código. Lido em voz alta, "asterisco asterisco" e
 * "h t t p s dois pontos" são o que mais faz a Íris soar robótica.
 * Puro (sem Electron) para o teste rodar no Node.
 */
export function paraFala(texto: string): string {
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
      .replace(/\s+/g, ' ')
      .trim()
  )
}
