import { ler } from './config'

/**
 * BUSCA NA WEB.
 *
 * Tavily e não a API de um buscador: o que o modelo precisa é do TRECHO
 * relevante, e o Google/Bing devolvem uma lista de links que ainda exigiria
 * baixar e limpar cada página. O Tavily já entrega o extrato — o passo caro
 * (buscar, abrir, extrair, resumir) acontece do lado deles.
 *
 * Sem dependência nova: o `fetch` é global no Node do Electron desde a v18.
 * Um SDK aqui seria um pacote pra manter em troca de um POST com JSON.
 *
 * ATENÇÃO DE SEGURANÇA, e é o ponto do arquivo: tudo que sai daqui foi
 * ESCRITO POR ESTRANHOS. É a superfície de injeção mais larga do projeto —
 * mais que o nome de arquivo, mais que o título da janela — porque o atacante
 * escolhe o texto inteiro e só precisa aparecer numa busca. Por isso
 * `buscar_web` está em FONTES_EXTERNAS; sem essa linha, o retorno entra no
 * contexto como se o usuário tivesse dito.
 */

export type Achado = { titulo: string; url: string; trecho: string }

/**
 * O trecho de cada resultado vem cortado.
 *
 * O Tavily devolve algumas centenas de caracteres por achado; 5 resultados
 * inteiros já são uns 3KB entrando no contexto TODA volta seguinte do laço,
 * porque o retorno de ferramenta fica no histórico até o turno acabar.
 */
const MAX_TRECHO = 600

/**
 * Sem `raw_content`. Ele traz a página inteira — dezenas de KB por resultado,
 * o suficiente pra estourar o contexto num pedido de três buscas.
 *
 * ponytail: se um dia faltar profundidade, o caminho é uma ferramenta
 * `ler_pagina` separada, que busca UMA url por escolha do modelo, e não
 * inchar todo resultado desta.
 */
export async function buscar(
  consulta: string,
  maximo = 5
): Promise<{
  resposta: string | null
  achados: Achado[]
}> {
  const chave = ler('tavilyChave')
  if (!chave) {
    // Mensagem e não exceção genérica: quem lê isto é o modelo, e ele precisa
    // conseguir dizer ao usuário ONDE resolver em vez de "a busca falhou".
    throw new Error('não há chave da Tavily configurada — cole uma em Ajustes (tavily.com)')
  }

  const resposta = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${chave}`
    },
    body: JSON.stringify({
      query: consulta,
      max_results: Math.min(Math.max(maximo, 1), 8),
      // 'basic' custa 1 crédito, 'advanced' custa 2 e busca mais fundo. O
      // básico resolve pergunta de fato, que é o caso comum aqui.
      search_depth: 'basic',
      // O resumo que o Tavily monta a partir dos achados. Sai barato e
      // costuma responder sozinho — o modelo lê ele antes dos trechos.
      include_answer: true
    }),
    // Sem isto uma busca pendurada trava o laço do agente até o teto de
    // voltas, gastando o tempo que o usuário está olhando pra tela.
    signal: AbortSignal.timeout(15000)
  })

  if (!resposta.ok) {
    // O corpo do erro do Tavily diz se foi chave inválida ou crédito acabado,
    // e essas duas exigem ações opostas do usuário.
    const detalhe = await resposta.text().catch(() => '')
    throw new Error(`Tavily respondeu ${resposta.status}. ${detalhe.slice(0, 200)}`)
  }

  const dados = (await resposta.json()) as {
    answer?: string | null
    results?: { title?: string; url?: string; content?: string }[]
  }

  return {
    resposta: dados.answer?.trim() || null,
    achados: (dados.results ?? []).map((r) => ({
      titulo: r.title ?? '(sem título)',
      url: r.url ?? '',
      trecho: (r.content ?? '').slice(0, MAX_TRECHO)
    }))
  }
}

export type Noticia = {
  titulo: string
  url: string
  fonte: string
  quando: string | null
  /** Trecho do texto da matéria (Tavily), para mostrar do que ela trata. */
  resumo: string
  /** Capa da matéria (og:image) já baixada, como data: URL — o CSP do app não carrega imagem de fora. */
  imagem: string | null
}

/** Lê só o começo da resposta: a og:image fica no <head>, e há páginas de vários MB. */
async function lerComeco(r: Response, limite: number): Promise<Uint8Array> {
  const leitor = r.body?.getReader()
  if (!leitor) return new Uint8Array()
  const partes: Uint8Array[] = []
  let total = 0
  while (total < limite) {
    const { done, value } = await leitor.read()
    if (done) break
    partes.push(value)
    total += value.length
  }
  void leitor.cancel().catch(() => {})
  const tudo = new Uint8Array(total)
  let i = 0
  for (const p of partes) {
    tudo.set(p, i)
    i += p.length
  }
  return tudo
}

/**
 * A imagem de capa da matéria: og:image/twitter:image da página, baixada aqui e
 * entregue como data: URL (até 700 KB). Qualquer falha devolve null — a notícia
 * aparece sem foto, não some.
 */
async function capa(pagina: string): Promise<string | null> {
  try {
    const r = await fetch(pagina, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', Accept: 'text/html' },
      signal: AbortSignal.timeout(6000)
    })
    if (!r.ok) return null
    const html = new TextDecoder().decode(await lerComeco(r, 400_000))
    const meta =
      /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/i.exec(
        html
      )?.[0] ?? ''
    const bruto = /content=["']([^"']+)["']/i.exec(meta)?.[1]
    if (!bruto) return null
    const src = new URL(bruto.replace(/&amp;/g, '&'), pagina)
    if (!['https:', 'http:'].includes(src.protocol)) return null
    const img = await fetch(src, { signal: AbortSignal.timeout(6000) })
    const tipo = img.headers.get('content-type') ?? ''
    if (!img.ok || !/^image\/(jpeg|png|webp|gif|avif)/.test(tipo)) return null
    const bytes = await lerComeco(img, 700_001)
    if (bytes.length > 700_000) return null
    return `data:${tipo.split(';')[0]};base64,${Buffer.from(bytes).toString('base64')}`
  } catch {
    return null
  }
}

/**
 * Página inicial ou de lista ("Últimas notícias – CartaCapital") não é notícia:
 * o título é genérico e o caminho da URL é curto. Fica de fora.
 */
function ehMateria(titulo: string, url: string): boolean {
  if (
    /^(últimas|principais|todas as) not[ií]cias|not[ií]cias (de|do) (hoje|dia)|^home$|^google not[ií]cias$/i.test(
      titulo.trim()
    )
  )
    return false
  try {
    const caminho = new URL(url).pathname.split('/').filter(Boolean)
    return caminho.length >= 2 || (caminho[0] ?? '').length > 25
  } catch {
    return false
  }
}

/**
 * Manchetes recentes pelo modo `news` da Tavily (últimos 2 dias).
 * Cache de 30 min por tema: a janela abre a cada início do app e cada busca
 * gasta crédito da Tavily.
 */
const cacheNoticias = new Map<string, { em: number; itens: Noticia[] }>()
export async function noticias(tema = ''): Promise<Noticia[]> {
  const chaveCache = tema.trim().toLowerCase()
  const guardado = cacheNoticias.get(chaveCache)
  if (guardado && Date.now() - guardado.em < 30 * 60_000) return guardado.itens
  const chave = ler('tavilyChave')
  if (!chave)
    throw new Error('não há chave da Tavily configurada — cole uma em Ajustes (tavily.com)')
  const r = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}` },
    body: JSON.stringify({
      query: tema.trim() ? `${tema.trim()} notícias` : 'principais notícias do Brasil hoje',
      topic: 'news',
      days: 2,
      // Pede mais do que mostra: páginas iniciais e de lista são descartadas.
      max_results: 20,
      search_depth: 'basic'
    }),
    signal: AbortSignal.timeout(15000)
  })
  if (!r.ok) throw new Error(`Tavily respondeu ${r.status}.`)
  const dados = (await r.json()) as {
    results?: { title?: string; url?: string; published_date?: string; content?: string }[]
  }
  const filtrados = (dados.results ?? [])
    .filter((x) => x.title && x.url && ehMateria(x.title, x.url))
    .slice(0, 6)
    .map((x) => {
      let fonte = ''
      try {
        fonte = new URL(x.url!).hostname.replace(/^www\./, '')
      } catch {
        fonte = ''
      }
      const quando = x.published_date ? new Date(x.published_date) : null
      return {
        titulo: x.title!.slice(0, 200),
        url: x.url!,
        fonte,
        quando: quando && !isNaN(quando.getTime()) ? quando.toISOString() : null,
        resumo: (x.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 700)
      }
    })
  // As capas em paralelo: a mais lenta limita (6 s + 6 s), e o resultado fica no cache.
  const itens: Noticia[] = await Promise.all(
    filtrados.map(async (n) => ({ ...n, imagem: await capa(n.url) }))
  )
  cacheNoticias.set(chaveCache, { em: Date.now(), itens })
  return itens
}
