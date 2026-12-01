import { app } from 'electron'
import assert from 'node:assert/strict'
import { createServer } from 'http'
import { createVerify, generateKeyPairSync } from 'crypto'
import { mkdirSync, mkdtempSync } from 'fs'
import { join } from 'path'

/**
 * Alertas do app Android pelo Firebase (FCM v1), contra um Google simulado
 * que confere a assinatura RS256 do JWT com a chave pública da conta.
 *
 *   npm run teste:fcm
 */
mkdirSync('out/testes', { recursive: true })
const dir = mkdtempSync(join(process.cwd(), 'out/testes/fcm-'))
process.env.IRIS_BANCO = join(dir, 'teste.sqlite')
app.setPath('userData', dir)

void app.whenReady().then(async () => {
  let codigo = 0
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const recebidos: { auth: string; corpo: Record<string, unknown> }[] = []
  let tokensEmitidos = 0
  const google = createServer((req, res) => {
    let corpo = ''
    req.on('data', (d) => (corpo += d))
    req.on('end', () => {
      if (req.url === '/token') {
        const jwt = new URLSearchParams(corpo).get('assertion') ?? ''
        const [cab, carga, assinatura] = jwt.split('.')
        const ok = createVerify('RSA-SHA256')
          .update(`${cab}.${carga}`)
          .verify(publicKey, assinatura, 'base64url')
        const c = JSON.parse(Buffer.from(carga, 'base64url').toString())
        if (!ok || c.scope !== 'https://www.googleapis.com/auth/firebase.messaging')
          return void res.writeHead(400).end()
        tokensEmitidos++
        res
          .writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify({ access_token: 'acesso-1', expires_in: 3600 }))
        return
      }
      const msg = JSON.parse(corpo)
      if (msg.message.token === 'token-desinstalado-xxxxxxxxxxxx')
        return void res.writeHead(404).end('{"error":{"status":"NOT_FOUND"}}')
      recebidos.push({ auth: String(req.headers.authorization), corpo: msg })
      res.writeHead(200).end('{}')
    })
  })
  try {
    await new Promise<void>((ok) => google.listen(0, '127.0.0.1', ok))
    const base = `http://127.0.0.1:${(google.address() as { port: number }).port}`
    const { gravar } = await import('../src/main/config')
    const f = await import('../src/main/fcm')
    const n = await import('../src/main/notificacoesCelular')
    f.enderecosFcm.token = `${base}/token`
    f.enderecosFcm.envio = (p) => `${base}/v1/projects/${p}/messages:send`

    await assert.rejects(
      f.enviarFcm('token-app-aaaaaaaaaaaaaaaaaaaa', { title: 't', body: 'b', id: '1' }),
      /não configurado/
    )
    gravar(
      'fcmConta',
      JSON.stringify({
        project_id: 'iris-teste',
        client_email: 'iris@iris-teste.iam.gserviceaccount.com',
        private_key: privateKey.export({ type: 'pkcs8', format: 'pem' })
      })
    )
    assert.equal(f.contaFcm()?.project_id, 'iris-teste')

    // app cadastra o token; token torto é recusado
    assert.throws(() => n.cadastrarFcm('curto', 'x', 'u1'), /inválido/)
    n.cadastrarFcm('token-app-aaaaaaaaaaaaaaaaaaaa', 'App I.R.I.S · Android', 'u-admin')
    n.cadastrarFcm('token-app-aaaaaaaaaaaaaaaaaaaa', 'App I.R.I.S · Android', 'u-admin')
    assert.equal(n.estadoPush().dispositivos.length, 1, 'mesmo token não duplica')
    n.cadastrarFcm('token-morador-bbbbbbbbbbbbbbbb', 'App da Ana', 'u-morador')

    // aviso de aprovação só para os Admins, pelo Firebase
    assert.equal(
      await n.avisarContas(new Set(['u-admin']), { title: 'Aprovação', body: 'b', id: 'a1' }),
      1
    )
    assert.equal(recebidos.length, 1)
    assert.equal(recebidos[0].auth, 'Bearer acesso-1')
    const m = recebidos[0].corpo.message as Record<string, Record<string, unknown>>
    assert.equal(m.token as unknown, 'token-app-aaaaaaaaaaaaaaaaaaaa')
    assert.equal(m.android.priority, 'high')
    assert.equal((m.android.notification as { channel_id: string }).channel_id, 'alertas')

    // o token de acesso do Google é reaproveitado até vencer
    await f.enviarFcm('token-app-aaaaaaaaaaaaaaaaaaaa', { title: 't', body: 'b', id: '2' })
    assert.equal(tokensEmitidos, 1)

    // app desinstalado: o aparelho sai da lista
    n.cadastrarFcm('token-desinstalado-xxxxxxxxxxxx', 'Celular velho', 'u-admin')
    assert.equal(await n.avisarContas(new Set(['u-admin']), { title: 'x', body: 'y', id: 'a2' }), 1)
    assert.ok(!n.estadoPush().dispositivos.some((d) => d.nome === 'Celular velho'))
    console.log(
      'PASS FCM: JWT assinado, aviso só para Admins, token reaproveitado, app removido sai'
    )
  } catch (e) {
    console.error(e)
    codigo = 1
  } finally {
    google.close()
    app.exit(codigo)
  }
})
