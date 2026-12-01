import { app } from 'electron'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'fs'
import { join } from 'path'

/**
 * Grupos de câmeras (MELHORIAS.md, etapas 3 e 4). Banco isolado.
 *
 *   npm run teste:grupos
 */
mkdirSync('out/testes', { recursive: true })
const dir = mkdtempSync(join(process.cwd(), 'out/testes/grupos-'))
process.env.IRIS_BANCO = join(dir, 'teste.sqlite')
app.setPath('userData', dir)

void app.whenReady().then(async () => {
  let codigo = 0
  try {
    const a = await import('../src/main/acesso')
    const g = await import('../src/main/grupos')
    const existe = (id: string): boolean => ['sala', 'corredor', 'portao', 'garagem'].includes(id)

    const admin = a.criarAdminInicial({
      nome: 'Pablo Junior',
      login: 'pablo',
      senha: 'segredo2026',
      pin: '9081'
    })
    const morador = a.criarUsuario({
      nome: 'Ana Souza',
      login: 'ana',
      senha: 'morador123',
      pin: '5566',
      papel: 'morador'
    })
    const baba = a.criarUsuario({
      nome: 'Bia Lima',
      login: 'bia',
      senha: 'convida99',
      pin: '7788',
      papel: 'convidado'
    })

    // ---- criar e editar grupos (Admin); uma câmera pode estar em vários
    const internas = g.salvarGrupo(
      { nome: 'Internas', cor: g.CORES_GRUPO[0], cameras: ['sala', 'corredor'] },
      existe
    )
    const externas = g.salvarGrupo(
      { nome: 'Externas', cor: g.CORES_GRUPO[1], cameras: ['portao', 'garagem'] },
      existe
    )
    const garagem = g.salvarGrupo(
      { nome: 'Garagem', cor: g.CORES_GRUPO[2], cameras: ['garagem'] },
      existe
    )
    assert.deepEqual(
      g.listarGrupos().map((x) => [x.nome, x.cameras.length]),
      [
        ['Internas', 2],
        ['Externas', 2],
        ['Garagem', 1]
      ]
    )
    assert.throws(
      () => g.salvarGrupo({ nome: 'internas', cor: g.CORES_GRUPO[0], cameras: [] }, existe),
      /Já existe um grupo/
    )
    assert.throws(
      () =>
        g.salvarGrupo({ nome: 'Quintal', cor: g.CORES_GRUPO[0], cameras: ['fantasma'] }, existe),
      /não existe mais/
    )
    console.log('PASS grupos: criar, câmera em mais de um grupo, nome único e câmera inexistente')

    // ---- só o Admin mexe nos grupos, nem chamando a função direto
    a.desbloquearComPin(morador.id, '5566')
    assert.throws(
      () => g.salvarGrupo({ nome: 'Quintal', cor: g.CORES_GRUPO[0], cameras: [] }, existe),
      /Sem permissão: Morador/
    )
    assert.throws(() => g.removerGrupo(garagem.id), /Sem permissão/)
    console.log('PASS grupos: Morador não cria nem remove grupo')

    // ---- convidado só vê as câmeras dos grupos liberados
    a.desbloquearComPin(admin.id, '9081')
    assert.equal(g.camerasVisiveis(a.quemEstaNoPainel()), null, 'Admin vê tudo')
    assert.deepEqual(g.camerasVisiveis({ ...baba }), new Set(), 'convidado sem grupo não vê nada')
    g.definirGruposConvidado(baba.id, [internas.id])
    assert.deepEqual(g.camerasVisiveis({ ...baba }), new Set(['sala', 'corredor']))
    assert.throws(() => g.definirGruposConvidado(morador.id, [internas.id]), /só para convidados/)
    console.log('PASS convidado só vê as câmeras dos grupos liberados para ele')

    // ---- Fora de casa por grupo e privacidade por grupo
    const protegidas = ['sala', 'corredor', 'portao', 'garagem'].map((cameraId) => ({ cameraId }))
    const ids = (lista: { cameraId: string }[]): string[] => lista.map((c) => c.cameraId)
    assert.deepEqual(ids(g.camerasAtivasDoFora(protegidas, [])), [
      'sala',
      'corredor',
      'portao',
      'garagem'
    ])
    assert.deepEqual(ids(g.camerasAtivasDoFora(protegidas, [externas.id])), ['portao', 'garagem'])
    a.desbloquearComPin(morador.id, '5566')
    g.definirPrivacidadeGrupo(internas.id, true)
    assert.deepEqual(
      ids(g.camerasAtivasDoFora(protegidas, [])),
      ['portao', 'garagem'],
      'privacidade nas Internas: só as externas continuam analisando'
    )
    assert.deepEqual(
      ids(g.camerasAtivasDoFora(protegidas, [internas.id])),
      [],
      'armar só as Internas com elas em privacidade não protege nada'
    )
    g.definirPrivacidadeGrupo(internas.id, false)
    assert.deepEqual(ids(g.camerasAtivasDoFora(protegidas, [internas.id])), ['sala', 'corredor'])
    a.desbloquearComPin(baba.id, '7788')
    assert.throws(() => g.definirPrivacidadeGrupo(internas.id, true), /Sem permissão: Convidado/)
    console.log('PASS Fora de casa por grupo e privacidade por grupo')

    // ---- remover grupo limpa privacidade e acesso de convidado
    a.desbloquearComPin(admin.id, '9081')
    g.definirPrivacidadeGrupo(internas.id, true)
    g.removerGrupo(internas.id)
    assert.deepEqual(g.gruposEmPrivacidade(), [])
    assert.deepEqual(g.gruposDoConvidado(baba.id), [])
    console.log('PASS remover grupo limpa a privacidade e o acesso do convidado')
  } catch (e) {
    console.error(e)
    codigo = 1
  } finally {
    app.exit(codigo)
  }
})
