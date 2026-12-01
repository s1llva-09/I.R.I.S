import { app } from 'electron'
import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'http'
import { mkdirSync, mkdtempSync } from 'fs'
import { join } from 'path'

/**
 * Sincronização com o Supabase (banco principal na nuvem, cópia no PC).
 *
 * Primeiro contra um Supabase SIMULADO (sem internet, chave recusada, ordem,
 * retenção e restauração). Com NUVEM_REAL_URL e NUVEM_REAL_CHAVE, repete o
 * caminho feliz no projeto de verdade e apaga o que criou.
 *
 *   npm run teste:nuvem
 */
mkdirSync('out/testes', { recursive: true })
const dir = mkdtempSync(join(process.cwd(), 'out/testes/nuvem-'))
process.env.IRIS_BANCO = join(dir, 'teste.sqlite')
app.setPath('userData', dir)

type Linha = Record<string, unknown>
const CHAVES: Record<string, string[]> = {
  usuarios: ['id'],
  grupos_camera: ['id'],
  camera_grupo: ['camera_id', 'grupo_id'],
  acesso_convidado: ['usuario_id', 'grupo_id'],
  aprovacoes_assistente: ['id'],
  eventos: ['id']
}

/** Um PostgREST de bolso: upsert pela chave primária, delete com eq/lt/not.is.null. */
function supabaseFalso(): {
  servidor: ReturnType<typeof createServer>
  tabelas: Map<string, Linha[]>
  pedidos: string[]
  chaveValida: { valor: string }
} {
  const tabelas = new Map<string, Linha[]>(Object.keys(CHAVES).map((t) => [t, []]))
  const pedidos: string[] = []
  const chaveValida = { valor: 'sb_secret_teste' }
  const servidor = createServer((req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://x')
    const tabela = url.pathname.replace('/rest/v1/', '')
    pedidos.push(`${req.method} ${tabela}${url.search}`)
    if (req.headers.apikey !== chaveValida.valor) {
      res
        .writeHead(401, { 'content-type': 'application/json' })
        .end('{"message":"Invalid API key"}')
      return
    }
    const linhas = tabelas.get(tabela)
    if (!linhas) return void res.writeHead(404).end()
    const filtros = [...url.searchParams].filter(([k]) => !['select', 'order', 'limit'].includes(k))
    const passa = (l: Linha): boolean =>
      filtros.every(([col, cond]) => {
        if (cond === 'not.is.null') return l[col] != null
        const [op, valor] = [cond.slice(0, cond.indexOf('.')), cond.slice(cond.indexOf('.') + 1)]
        return op === 'eq'
          ? String(l[col]) === valor
          : op === 'lt'
            ? Number(l[col]) < Number(valor)
            : false
      })
    if (req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(linhas))
      return
    }
    if (req.method === 'DELETE') {
      tabelas.set(
        tabela,
        linhas.filter((l) => !passa(l))
      )
      return void res.writeHead(204).end()
    }
    let corpo = ''
    req.on('data', (d) => (corpo += d))
    req.on('end', () => {
      const novas = ([] as Linha[]).concat(JSON.parse(corpo))
      const chave = (l: Linha): string => CHAVES[tabela].map((c) => l[c]).join('|')
      const atual = tabelas.get(tabela)!
      for (const n of novas) {
        const i = atual.findIndex((l) => chave(l) === chave(n))
        if (i >= 0) atual[i] = { ...atual[i], ...n }
        else atual.push(n)
      }
      res.writeHead(201).end()
    })
  })
  return { servidor, tabelas, pedidos, chaveValida }
}

void app.whenReady().then(async () => {
  let codigo = 0
  const falso = supabaseFalso()
  try {
    const { gravar } = await import('../src/main/config')
    const b = await import('../src/main/banco')
    const n = await import('../src/main/nuvem')
    const a = await import('../src/main/acesso')
    await new Promise<void>((ok) => falso.servidor.listen(0, '127.0.0.1', ok))
    const base = `http://127.0.0.1:${(falso.servidor.address() as { port: number }).port}`

    // ---- PC novo: sem conta local, restaura da nuvem e não devolve nada para a fila
    falso.tabelas.set('usuarios', [
      {
        id: 'u-nuvem',
        nome: 'Pablo Junior',
        login: 'pablo',
        senha_hash: a.gerarHash('segredo2026'),
        pin_hash: a.gerarHash('9081'),
        papel: 'admin',
        ativo: 1,
        criado_em: 1
      }
    ])
    falso.tabelas.set('grupos_camera', [
      { id: 'g-ext', nome: 'Externas', cor: '#35e0f2', criado_em: 1 }
    ])
    falso.tabelas.set('camera_grupo', [{ camera_id: 'portao', grupo_id: 'g-ext' }])
    gravar('nuvemUrl', base)
    gravar('nuvemChave', 'sb_secret_teste')
    assert.equal(await n.restaurarDaNuvem(), true)
    assert.equal(b.usuariosBanco()[0].login, 'pablo')
    assert.deepEqual(b.camerasGruposBanco(), [{ camera_id: 'portao', grupo_id: 'g-ext' }])
    assert.equal(b.tamanhoFilaNuvem(), 0, 'o que veio da nuvem não volta para a fila')
    assert.equal(a.desbloquearComPin('u-nuvem', '9081').login, 'pablo', 'PIN restaurado funciona')
    assert.equal(await n.restaurarDaNuvem(), false, 'com conta local não restaura de novo')
    console.log('PASS PC novo: contas e grupos voltam da nuvem, e o PIN funciona')

    // ---- sem internet: o painel segue funcionando e a fila guarda tudo
    gravar('nuvemUrl', 'http://127.0.0.1:1')
    const ana = a.criarUsuario({
      nome: 'Ana Souza',
      login: 'ana',
      senha: 'morador123',
      pin: '5566',
      papel: 'morador'
    })
    await n.sincronizarAgora()
    assert.match(n.estadoNuvem().erro, /Sem conexão/)
    assert.ok(n.estadoNuvem().pendentes >= 1, 'a mudança ficou guardada no PC')
    console.log('PASS sem internet: nada se perde, a fila espera')

    // ---- chave errada: avisa e não perde o item
    gravar('nuvemUrl', base)
    falso.chaveValida.valor = 'outra'
    await n.sincronizarAgora()
    assert.match(n.estadoNuvem().erro, /recusou a chave/)
    assert.ok(n.estadoNuvem().pendentes >= 1)
    falso.chaveValida.valor = 'sb_secret_teste'
    console.log('PASS chave recusada: aviso claro e fila intacta')

    // ---- com internet: a fila drena, na ordem, sem segredo em texto puro
    b.salvarGrupoBanco({ id: 'g-ext', nome: 'Externas', cor: '#35e0f2', criado_em: 1 }, [
      'portao',
      'garagem'
    ])
    b.salvarEventoPerimetro({
      id: 'ev-1',
      momento: Date.now(),
      cameraId: 'portao',
      camera: 'Portão',
      tipo: 'pessoa',
      texto: 'Pessoa na área',
      imagem: 'data:image/jpeg;base64,AAAA',
      entrega: 'desativado'
    })
    falso.pedidos.length = 0
    const estado = await n.sincronizarAgora()
    assert.equal(estado.erro, '')
    assert.equal(estado.pendentes, 0, 'fila vazia depois de sincronizar')
    const usuariosNuvem = falso.tabelas.get('usuarios')!
    assert.ok(usuariosNuvem.some((u) => u.login === 'ana' && u.id === ana.id))
    assert.ok(
      !JSON.stringify(usuariosNuvem).includes('morador123'),
      'senha nunca sobe em texto puro'
    )
    assert.deepEqual(
      falso.tabelas
        .get('camera_grupo')!
        .map((r) => r.camera_id)
        .sort(),
      ['garagem', 'portao']
    )
    const iDelete = falso.pedidos.findIndex((p) => p.startsWith('DELETE camera_grupo'))
    const iUpsert = falso.pedidos.findIndex(
      (p, i) => i > iDelete && p.startsWith('POST camera_grupo')
    )
    assert.ok(iDelete >= 0 && iUpsert > iDelete, 'relações do grupo: apaga antes de regravar')
    const evento = falso.tabelas.get('eventos')!.find((e) => e.id === 'ev-1')!
    assert.equal(evento.texto, 'Pessoa na área')
    assert.ok(!('imagem' in evento), 'a imagem do evento fica no painel')
    console.log('PASS com internet: fila enviada em ordem, sem senha e sem imagem')

    // ---- retenção: evento vencido sai do PC e da nuvem
    b.salvarEventoPerimetro({
      id: 'ev-velho',
      momento: Date.now() - 40 * 86_400_000,
      cameraId: 'portao',
      camera: 'Portão',
      tipo: 'pessoa',
      texto: 'Antigo',
      entrega: 'desativado'
    })
    await n.sincronizarAgora()
    assert.ok(falso.tabelas.get('eventos')!.some((e) => e.id === 'ev-velho'))
    b.listarEventosPerimetro(7)
    await n.sincronizarAgora()
    assert.ok(
      !falso.tabelas.get('eventos')!.some((e) => e.id === 'ev-velho'),
      'retenção vale na nuvem'
    )
    assert.ok(
      falso.tabelas.get('eventos')!.some((e) => e.id === 'ev-1'),
      'o evento recente fica'
    )
    const antes = b.tamanhoFilaNuvem()
    b.listarEventosPerimetro(7)
    assert.equal(b.tamanhoFilaNuvem(), antes, 'leitura sem nada vencido não enche a fila')
    console.log('PASS retenção: o que vence sai do PC e da nuvem')

    // ---- Supabase de verdade (opcional)
    const realUrl = process.env.NUVEM_REAL_URL
    const realChave = process.env.NUVEM_REAL_CHAVE
    if (realUrl && realChave) {
      gravar('nuvemUrl', realUrl)
      gravar('nuvemChave', realChave)
      const r = await n.sincronizarAgora()
      assert.equal(r.erro, '', `Supabase real: ${r.erro}`)
      assert.equal(r.pendentes, 0)
      const ver = async (caminho: string): Promise<Linha[]> =>
        (await fetch(`${realUrl}/rest/v1/${caminho}`, { headers: { apikey: realChave } })).json()
      const nomes = (await ver(`usuarios?select=login&id=in.(u-nuvem,${ana.id})`)).map(
        (u) => u.login
      )
      assert.deepEqual(nomes.sort(), ['ana', 'pablo'])
      assert.equal((await ver('camera_grupo?select=camera_id&grupo_id=eq.g-ext')).length, 2)
      assert.equal((await ver('eventos?select=id&id=eq.ev-1')).length, 1)
      // Limpa o que o teste criou no projeto de verdade.
      for (const caminho of [
        `usuarios?id=in.(u-nuvem,${ana.id})`,
        'grupos_camera?id=eq.g-ext',
        'eventos?id=in.(ev-1,ev-velho)'
      ])
        await fetch(`${realUrl}/rest/v1/${caminho}`, {
          method: 'DELETE',
          headers: { apikey: realChave }
        })
      assert.equal((await ver('usuarios?select=id')).length, 0, 'projeto real limpo de novo')
      console.log('PASS Supabase real: contas, grupo e evento chegaram, e o teste limpou o projeto')
    }
  } catch (e) {
    console.error(e)
    codigo = 1
  } finally {
    falso.servidor.close()
    app.exit(codigo)
  }
})
