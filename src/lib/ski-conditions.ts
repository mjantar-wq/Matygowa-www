import 'server-only'
import { parseBerg, parseBialka, parseOpenMeteo, parsePkl, type Forecast, type Station, type StationStatus } from './ski-conditions-parse'

/**
 * Warunki narciarskie czterech ośrodków (zatwierdzone przez Michała 5.12.2026). Dane ośrodków pobiera serwer,
 * nie przeglądarka gościa: bez zewnętrznego skryptu, bez ciasteczek i bez zgody. Odpowiedzi trzyma bufor Cloudflare
 * (cf.cacheTtl), a strona z bufora odświeża się w tle (src/edge/pages.ts), więc ośrodki widzą zapytanie najwyżej co 30 minut.
 * Gdy źródło nie odpowie, ośrodek pokazuje samą pogodę i link do strony ośrodka.
 */
const TTL_S = 30 * 60

export const STATIONS: Station[] = [
  { id: 'bialka', name: 'Białka Tatrzańska', place: { pl: 'Kotelnica, Kaniówka, Bania', en: 'Kotelnica, Kaniówka, Bania' }, lat: 49.385, lon: 20.112, url: 'https://www.bialkatatrzanska.pl/warunki-narciarskie' },
  { id: 'jurgow', name: 'Jurgów Ski', place: { pl: 'Stok w Jurgowie', en: 'Slope in Jurgów' }, lat: 49.392, lon: 20.176, url: 'https://www.jurgowski.pl/' },
  { id: 'szymoszkowa', name: 'Polana Szymoszkowa', place: { pl: 'Zakopane', en: 'Zakopane' }, lat: 49.2787, lon: 19.9697, url: 'https://szymoszkowa.pl/trasy-narciarskie-zakopane/' },
  { id: 'kasprowy', name: 'Kasprowy Wierch', place: { pl: 'Zakopane, PKL', en: 'Zakopane, PKL' }, lat: 49.2318, lon: 19.9818, url: 'https://www.pkl.pl/koleje-i-wyciagi.html' },
]

/** Widgety Berg Regions (to samo API, z którego korzysta widget na stronach ośrodków); widget Szymoszkowej zna też inne stacje (parametr skiStationId). */
const BERG = (id: string, station?: string) => `https://api.skiportal.bergregions.pl/api/external/v1/widgets/${id}${station ? `?skiStationId=${station}` : ''}`
const BERG_FEEDS = {
  jurgow: BERG('60462a16e759103b9560c38b'),
  szymoszkowa: BERG('60098ce5fcca6d1d17202927'),
  // PKL Kasprowy: serwery Cloudflare nie dostają strony pkl.pl, a Berg Regions ma te same koleje i trasy
  kasprowy: BERG('60098ce5fcca6d1d17202927', '5fd382ddfd450b284be0b9f4'),
} as const

async function get(url: string): Promise<Response | null> {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': 'MatygowaOsada/1.0 (+https://matygowaosada.pl)' },
      signal: AbortSignal.timeout(6000),
      // bufor Cloudflare (Workers); poza nim zwykły fetch z odświeżaniem Next
      ...({ cf: { cacheTtl: TTL_S, cacheEverything: true } } as object),
      next: { revalidate: TTL_S },
    })
    return res.ok ? res : null
  } catch {
    return null
  }
}

async function json<T>(url: string): Promise<T | null> {
  const res = await get(url)
  if (!res) return null
  try {
    return (await res.json()) as T
  } catch {
    return null
  }
}

async function text(url: string): Promise<string | null> {
  const res = await get(url)
  return res ? res.text().catch((): string | null => null) : null
}

async function stationStatus(id: Station['id']): Promise<StationStatus | null> {
  try {
    if (id === 'bialka') return parseBialka(await json('https://bialkatatrzanska.pl/json/ski-conditions.json'))
    if (id !== 'kasprowy') return parseBerg(await json(BERG_FEEDS[id]))
    const berg = parseBerg(await json(BERG_FEEDS.kasprowy))
    if (berg) return berg
    // zapasowo strony PKL (tabele HTML)
    const [lifts, runs] = await Promise.all([text('https://www.pkl.pl/koleje-i-wyciagi.html'), text('https://www.pkl.pl/trasy-narciarskie.html')])
    return parsePkl(lifts, runs, 'Kasprowy Wierch')
  } catch {
    return null
  }
}

async function forecast(s: Station): Promise<Forecast | null> {
  const q = new URLSearchParams({
    latitude: String(s.lat),
    longitude: String(s.lon),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,wind_speed_10m_max',
    hourly: 'snow_depth',
    forecast_days: '3',
    past_days: '3',
    timezone: 'Europe/Warsaw',
  })
  return parseOpenMeteo(await json(`https://api.open-meteo.com/v1/forecast?${q}`))
}

export type StationData = { station: Station; status: StationStatus | null; forecast: Forecast | null }

export async function getConditions(): Promise<{ stations: StationData[]; at: string }> {
  const stations = await Promise.all(
    STATIONS.map(async (station) => {
      const [status, fc] = await Promise.all([stationStatus(station.id), forecast(station)])
      return { station, status, forecast: fc }
    }),
  )
  return { stations, at: new Date().toISOString() }
}
