import { app } from 'electron'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync } from 'fs'
import { join } from 'path'

/**
 * Login, PIN, papéis e aprovação de nível 3 (MELHORIAS.md, seção 8).
 * Banco isolado: nada aqui toca o banco do app.
 *
 *   npm run teste:acesso
 */
mkdirSync('out/testes', { recursive: true })
const dir = mkdtempSync(join(process.cwd(), 'out/testes/acesso-'))
process.env.IRIS_BANCO = join(dir, 'teste.sqlite')
app.setPath('userData', dir)

void app.whenReady().then(async () => {
  let codigo = 0
  try {
    // Dinâmico: o banco lê IRIS_BANCO ao carregar.
    const a = await import('../src/main/acesso')
    const { CAMINHO_BANCO } = await import('../src/main/banco')
    const alertas: string[] = []
    a.ouvirAcesso({ aoAlertar: (t) => alertas.push(t) })
    const t0 = 1_800_000_000_000

    // ---- primeiro uso cria o Admin, e só uma vez
    const admin = a.criarAdminInicial(
      { nome: 'Pablo Junior', login: 'Pablo', senha: 'segredo2026', pin: '908172' },
      t0
    )
    assert.equal(admin.papel, 'admin')
    assert.equal(admin.login, 'pablo', 'login guardado em minúsculas')
    assert.throws(
      () =>
        a.criarAdminInicial({ nome: 'Outro', login: 'outro', senha: 'segredo2026', pin: '1234' }),
      /já tem um administrador/
    )
    const morador = a.criarUsuario({
      nome: 'Ana Souza',
      login: 'ana',
      senha: 'morador123',
      pin: '5566',
      papel: 'morador'
    })
    const convidado = a.criarUsuario({
      nome: 'Babá',
      login: 'bia',
      senha: 'convida99',
      pin: '7788',
      papel: 'convidado'
    })
    console.log('PASS conta Admin no primeiro uso e cadastro de morador e convidado')

    // ---- senha: certa entra; errada e usuário inexistente dão a MESMA mensagem
    a.bloquear()
    assert.equal(a.entrarComSenha('PABLO', 'segredo2026', t0).id, admin.id)
    a.bloquear()
    assert.throws(
      () => a.entrarComSenha('pablo', 'errada123', t0),
      /^Error: Usuário ou senha incorretos\.$/
    )
    assert.throws(
      () => a.entrarComSenha('ninguem', 'errada123', t0),
      /^Error: Usuário ou senha incorretos\.$/
    )
    console.log('PASS login com senha: mensagem genérica, não revela quem existe')

    // ---- 5 PINs errados bloqueiam e avisam o Admin; nem o PIN certo entra durante a espera
    a._reiniciarParaTeste()
    for (let i = 1; i < a.LIMITE_TENTATIVAS; i++)
      assert.throws(() => a.desbloquearComPin(admin.id, '000000', t0), /PIN incorreto/)
    assert.equal(alertas.length, 0, 'quatro erros ainda não alarmam')
    assert.throws(() => a.desbloquearComPin(admin.id, '000000', t0), /Muitas tentativas/)
    assert.equal(alertas.length, 1, 'o quinto erro gera alerta para o Admin')
    assert.throws(() => a.desbloquearComPin(admin.id, '908172', t0 + 1000), /Muitas tentativas/)
    assert.equal(
      a.desbloquearComPin(admin.id, '908172', t0 + a.ESPERA_APOS_LIMITE + 1).id,
      admin.id
    )
    console.log('PASS 5 PINs errados: bloqueio temporário e alerta ao Admin')

    // ---- bloqueado: o handler protegido nem roda
    let rodou = 0
    const armar = a.protegido('protecao.armar', () => ++rodou)
    a.bloquear()
    assert.throws(() => armar(), /Painel bloqueado/)
    assert.equal(rodou, 0, 'painel bloqueado não executa nenhuma ação')
    assert.equal(a.estadoAcesso(t0).bloqueado, true)
    console.log('PASS painel bloqueado não permite ação')

    // ---- bloqueio automático por ociosidade (padrão 2 minutos)
    const t1 = t0 + a.ESPERA_APOS_LIMITE + 10_000
    a.desbloquearComPin(admin.id, '908172', t1)
    a.verificarOcioso(t1 + 119_000)
    assert.equal(a.estadoAcesso().bloqueado, false, 'antes dos 2 minutos continua aberto')
    a.verificarOcioso(t1 + 121_000)
    assert.equal(a.estadoAcesso().bloqueado, true, 'depois de 2 minutos sem uso bloqueia')
    console.log('PASS bloqueio automático após 2 minutos sem uso')

    // ---- papéis: Morador não desenha áreas nem chamando a função direto
    a.desbloquearComPin(morador.id, '5566', t1)
    let areas = 0
    const salvarAreas = a.protegido('protecao.areas', () => ++areas)
    assert.throws(() => salvarAreas(), /Sem permissão: Morador/)
    assert.equal(areas, 0, 'a função das áreas não roda para Morador')
    assert.equal(armar(), 1, 'Morador arma e desarma o Fora de casa')
    assert.throws(() => a.exigir('rostos.cadastrar'), /Sem permissão/)
    assert.throws(() => a.listarUsuarios(), /Sem permissão/)
    a.desbloquearComPin(convidado.id, '7788', t1)
    assert.throws(() => armar(), /Sem permissão: Convidado/)
    assert.throws(() => a.exigir('assistente.usar'), /Sem permissão/)
    assert.doesNotThrow(() => a.exigir('cameras.ver'))
    console.log('PASS papéis: Morador não edita áreas; Convidado só vê câmeras')

    // ---- nível 3 pedido por Morador: só fecha com um Admin
    a.desbloquearComPin(morador.id, '5566', t1)
    assert.throws(() => a.confirmarAdmin(undefined, t1), /aprovação de um administrador/)
    assert.throws(() => a.confirmarAdmin({ login: 'ana', pin: '5566' }, t1), /PIN incorreto/)
    assert.equal(a.confirmarAdmin({ login: 'pablo', pin: '908172' }, t1).id, admin.id)
    a.desbloquearComPin(admin.id, '908172', t1)
    assert.equal(a.confirmarAdmin(undefined, t1).id, admin.id, 'Admin logado aprova com a sessão')
    console.log('PASS nível 3: Morador não aprova; Admin aprova com a sessão ou com o PIN')

    // ---- gestão: nem a si mesmo, nem o último Admin
    assert.throws(() => a.removerUsuario(admin.id), /própria conta/)
    a.removerUsuario(convidado.id)
    assert.equal(a.listarUsuarios().length, 2)
    console.log('PASS remoção de usuário com as travas de segurança')

    // ---- celular: sessão por aparelho, revogação e usuário removido
    const tokenAna = a.criarSessaoCelular(morador.id, 'iPhone da Ana', t1)
    const tokenPablo = a.criarSessaoCelular(admin.id, 'iPhone do Pablo', t1)
    assert.equal(a.sessaoCelular(tokenAna, t1 + 1000)?.login, 'ana')
    assert.equal(a.sessaoCelular(tokenAna, t1 + a.VALIDADE_CELULAR + 1), null, 'expira em 7 dias')
    const sessoes = a.listarSessoesCelular(t1 + 1000)
    a.revogarSessaoCelular(sessoes.find((s) => s.usuario === 'Ana Souza')!.id)
    assert.equal(a.sessaoCelular(tokenAna, t1 + 1000), null, 'Admin desconecta um aparelho')
    assert.equal(a.sessaoCelular(tokenPablo, t1 + 1000)?.login, 'pablo', 'os outros continuam')
    const tokenAna2 = a.criarSessaoCelular(morador.id, 'iPhone da Ana', t1)
    a.removerUsuario(morador.id)
    assert.equal(a.sessaoCelular(tokenAna2, t1 + 1000), null, 'usuário removido perde o celular')
    console.log('PASS celular: sessão de 7 dias, revogação individual e usuário removido')

    // ---- nada em texto puro
    const bruto = readFileSync(CAMINHO_BANCO)
    for (const segredo of ['segredo2026', 'morador123', '908172', tokenPablo])
      assert.ok(!bruto.includes(segredo), `${segredo.slice(0, 6)}… não aparece no banco`)
    console.log('PASS senhas, PINs e tokens não aparecem em texto puro no banco')
  } catch (e) {
    console.error(e)
    codigo = 1
  } finally {
    app.exit(codigo)
  }
})
