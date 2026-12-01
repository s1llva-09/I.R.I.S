import { createSign } from 'crypto'
import { ler } from './config'

/**
 * ALERTAS NO APP ANDROID (Firebase Cloud Messaging, API HTTP v1).
 *
 * O app nativo abre o Íris móvel num WebView, e WebView não recebe Web Push.
 * Por isso os celulares com o app recebem pelo FCM: o PC assina um JWT com a
 * conta de serviço do projeto Firebase da casa, troca por um token de acesso
 * do Google e manda a notificação. A conta de serviço é secreta (fcmConta, no
 * safeStorage) e nunca sai do PC.
 */

type Conta = { project_id: string; client_email: string; private_key: string }

/** Trocáveis só pelo teste, que sobe um Google falso. */
export const enderecosFcm = {
  token: 'https://oauth2.googleapis.com/token',
  envio: (projeto: string) => `https://fcm.googleapis.com/v1/projects/${projeto}/messages:send`
}

let acesso: { token: string; expira: number; email: string } | null = null

export function contaFcm(): Conta | null {
  const bruto = ler('fcmConta').trim()
  if (!bruto) return null
  try {
    const c = JSON.parse(bruto) as Partial<Conta>
    if (c.project_id && c.client_email && c.private_key?.includes('PRIVATE KEY')) return c as Conta
  } catch {
    /* JSON quebrado = não configurado */
  }
  return null
}

async function tokenDeAcesso(c: Conta, agora = Date.now()): Promise<string> {
  if (acesso && acesso.email === c.client_email && acesso.expira > agora + 60_000)
    return acesso.token
  const s = Math.floor(agora / 1000)
  const b64 = (o: object): string => Buffer.from(JSON.stringify(o)).toString('base64url')
  const corpo = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: c.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: enderecosFcm.token,
    iat: s,
    exp: s + 3600
  })}`
  const assinatura = createSign('RSA-SHA256').update(corpo).sign(c.private_key, 'base64url')
  const r = await fetch(enderecosFcm.token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${corpo}.${assinatura}`
    }),
    signal: AbortSignal.timeout(15_000)
  })
  if (!r.ok) throw new Error('O Google recusou a conta de serviço do Firebase. Gere outra chave.')
  const j = (await r.json()) as { access_token: string; expires_in: number }
  acesso = { token: j.access_token, expira: agora + j.expires_in * 1000, email: c.client_email }
  return j.access_token
}

/**
 * Manda um alerta para um app. Token que o Firebase não reconhece mais (app
 * desinstalado) volta com statusCode 410, o mesmo que o Web Push usa, e quem
 * chama remove o aparelho.
 */
export async function enviarFcm(
  token: string,
  aviso: { title: string; body: string; id: string },
  ttlSegundos = 3600
): Promise<void> {
  const c = contaFcm()
  if (!c)
    throw new Error('Firebase não configurado no PC. Cole a conta de serviço em Configurações.')
  const r = await fetch(enderecosFcm.envio(c.project_id), {
    method: 'POST',
    headers: {
      authorization: `Bearer ${await tokenDeAcesso(c)}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      message: {
        token,
        notification: { title: aviso.title, body: aviso.body },
        data: { id: aviso.id },
        android: {
          priority: 'high',
          ttl: `${ttlSegundos}s`,
          notification: { channel_id: 'alertas', tag: aviso.id }
        }
      }
    }),
    signal: AbortSignal.timeout(15_000)
  })
  if (r.ok) return
  const detalhe = await r.text().catch(() => '')
  if (r.status === 404 || /UNREGISTERED/.test(detalhe))
    throw Object.assign(new Error('Este app não está mais registrado.'), { statusCode: 410 })
  if (r.status === 401 || r.status === 403) acesso = null
  throw new Error(`O Firebase respondeu ${r.status}.`)
}
