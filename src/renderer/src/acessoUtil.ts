import { useEffect, useState } from 'react'

/** Utilidades do acesso, fora de Acesso.tsx (que só exporta componentes). */

export const NOME_PAPEL: Record<PapelAcesso, string> = {
  admin: 'Administrador',
  morador: 'Morador',
  convidado: 'Convidado'
}

/** O IPC embrulha o erro do main em "Error invoking remote method…": fica só a frase. */
export function erroLimpo(e: unknown): string {
  const texto = e instanceof Error ? e.message : String(e)
  return texto.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')
}

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/)
  return (
    (partes[0]?.[0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')
  ).toUpperCase()
}

/** Estado do acesso, atualizado quando o main avisa e a cada 5 s (contagem de espera). */
export function useAcesso(): [EstadoAcesso | null, () => void] {
  const [estado, setEstado] = useState<EstadoAcesso | null>(null)
  const recarregar = (): void => void window.api.acesso.estado().then(setEstado)
  useEffect(() => {
    recarregar()
    const parar = window.api.acesso.aoMudar(recarregar)
    const id = window.setInterval(recarregar, 5000)
    return () => {
      parar()
      window.clearInterval(id)
    }
  }, [])
  return [estado, recarregar]
}

/** "1 câmera", "3 câmeras": o número com a palavra certa, em vez de "câmera(s)". */
export const plural = (n: number, um: string, varios: string): string =>
  `${n} ${n === 1 ? um : varios}`
