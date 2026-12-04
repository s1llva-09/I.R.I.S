import { ler } from './config'

/**
 * CLIMA pelo Open-Meteo: grátis, sem chave e sem cadastro. Só o nome da cidade
 * sai do PC (para achar a coordenada). Cache de 20 min: o "Seu dia" relê a cada 5 s.
 */
export type Clima = {
  cidade: string
  temperatura: number
  descricao: string
  minima: number
  maxima: number
  chuva: number
}

// Códigos WMO resumidos (https://open-meteo.com/en/docs).
function descrever(codigo: number): string {
  if (codigo === 0) return 'Céu limpo'
  if (codigo <= 2) return 'Poucas nuvens'
  if (codigo === 3) return 'Nublado'
  if (codigo <= 48) return 'Neblina'
  if (codigo <= 57) return 'Garoa'
  if (codigo <= 67) return 'Chuva'
  if (codigo <= 77) return 'Neve'
  if (codigo <= 82) return 'Pancadas de chuva'
  return 'Tempestade'
}

let cache: { cidade: string; em: number; dados: Clima } | null = null

export async function clima(): Promise<Clima | null> {
  const cidade = String(ler('cidade') ?? '').trim()
  if (!cidade) return null
  if (cache && cache.cidade === cidade && Date.now() - cache.em < 20 * 60_000) return cache.dados
  const geo = (await (
    await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=${encodeURIComponent(cidade)}`,
      { signal: AbortSignal.timeout(10000) }
    )
  ).json()) as { results?: { name: string; latitude: number; longitude: number }[] }
  const lugar = geo.results?.[0]
  if (!lugar) throw new Error(`Não achei a cidade "${cidade}". Confira o nome em Configurações.`)
  const p = (await (
    await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lugar.latitude}&longitude=${lugar.longitude}` +
        '&current=temperature_2m,weather_code' +
        '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
        '&timezone=auto&forecast_days=1',
      { signal: AbortSignal.timeout(10000) }
    )
  ).json()) as {
    current?: { temperature_2m: number; weather_code: number }
    daily?: {
      temperature_2m_max: number[]
      temperature_2m_min: number[]
      precipitation_probability_max: (number | null)[]
    }
  }
  if (!p.current || !p.daily) throw new Error('O serviço de clima não respondeu.')
  const dados: Clima = {
    cidade: lugar.name,
    temperatura: Math.round(p.current.temperature_2m),
    descricao: descrever(p.current.weather_code),
    minima: Math.round(p.daily.temperature_2m_min[0]),
    maxima: Math.round(p.daily.temperature_2m_max[0]),
    chuva: Math.round(p.daily.precipitation_probability_max[0] ?? 0)
  }
  cache = { cidade, em: Date.now(), dados }
  return dados
}
