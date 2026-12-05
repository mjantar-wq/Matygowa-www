/** Czyste parsery odpowiedzi ośrodków i prognozy (bez sieci), żeby dało się je testować na zapisanych próbkach. */

export type Station = { id: 'bialka' | 'kasprowy' | 'jurgow' | 'szymoszkowa'; name: string; place: { pl: string; en: string }; lat: number; lon: number; url: string }

/** Atrakcja z Okolicy (slug w panelu), której opis otwiera się po kliknięciu nazwy ośrodka. */
export const ATTRACTION_SLUG: Record<Station['id'], string> = { bialka: 'bialka-narty', kasprowy: 'kasprowy-wierch', jurgow: 'jurgow-ski', szymoszkowa: 'szymoszkowa' }

/** Wyciągi i trasy w postaci „czynne z wszystkich”, śnieg na stoku w cm (null: ośrodek nie podaje). */
export type StationStatus = {
  lifts: { open: number; total: number }
  runs: { open: number; total: number }
  snow: { min: number; max: number } | null
}

export type Forecast = {
  /** Pokrywa z modelu w cm i suma świeżego śniegu z trzech ostatnich dób w cm. */
  snowDepthCm: number | null
  freshCm: number
  days: { date: string; max: number; min: number; precip: number; wind: number }[]
}

const range = (values: number[]) => (values.length ? { min: Math.min(...values), max: Math.max(...values) } : null)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null)

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v)

/** Własny plik JSON Kotelnicy (bialkatatrzanska.pl/json/ski-conditions.json): obiekty „ski-run” i „lift” z polem live.active. */
export function parseBialka(data: unknown): StationStatus | null {
  if (!isRec(data)) return null
  const items = Object.values(data).filter(isRec)
  const runs = items.filter((i) => i['object-type'] === 'ski-run')
  const lifts = items.filter((i) => i['object-type'] === 'lift')
  if (!runs.length || !lifts.length) return null
  const active = (i: Rec) => isRec(i.live) && (i.live.active === 1 || i.live.active === '1' || i.live.active === true)
  const openRuns = runs.filter(active)
  const snow = openRuns.map((r) => num(isRec(r.live) ? r.live['ice-sheet'] : null)).filter((n): n is number => n !== null && n > 0)
  return { lifts: { open: lifts.filter(active).length, total: lifts.length }, runs: { open: openRuns.length, total: runs.length }, snow: range(snow) }
}

/** Widget Berg Regions (api.skiportal.bergregions.pl): runs[].state i lifts[].status = OPEN/CLOSED, pokrywa w weather. */
export function parseBerg(data: unknown): StationStatus | null {
  if (!isRec(data) || !Array.isArray(data.runs) || !Array.isArray(data.lifts) || !data.runs.length || !data.lifts.length) return null
  const runs = data.runs.filter(isRec)
  const lifts = data.lifts.filter(isRec)
  const w = isRec(data.weather) ? data.weather : {}
  const lo = num(w.minSnowCoverThickness)
  const hi = num(w.maxSnowCoverThickness)
  const fromRuns = runs.filter((r) => r.state === 'OPEN').map((r) => num(r.snowCoverThickness)).filter((n): n is number => n !== null && n > 0)
  const snow = lo !== null && hi !== null && hi > 0 ? { min: lo, max: hi } : range(fromRuns)
  return {
    lifts: { open: lifts.filter((l) => l.status === 'OPEN').length, total: lifts.length },
    runs: { open: runs.filter((r) => r.state === 'OPEN').length, total: runs.length },
    snow,
  }
}

const strip = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

/** Wiersze tabeli jednego ośrodka na stronach PKL: [status, komórki]. Nagłówek ośrodka (colspan) i uwagi (colspan) pomijamy. */
function pklRows(html: string, resort: string): { open: boolean; cells: string[] }[] | null {
  for (const table of html.split(/<table/i).slice(1)) {
    const rows = table.split(/<tr[\s>]/i).slice(1).map((r) => '<tr ' + r)
    const head = rows.find((r) => /colspan/i.test(r) && !/<th/i.test(r))
    if (!head || strip(head).toLowerCase() !== resort.toLowerCase()) continue
    const out: { open: boolean; cells: string[] }[] = []
    for (const row of rows) {
      if (/colspan/i.test(row) || /<th/i.test(row)) continue
      const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => strip(m[1]!))
      const status = cells[0]?.toLowerCase()
      if (status === 'czynna' || status === 'nieczynna') out.push({ open: status === 'czynna', cells })
    }
    return out
  }
  return null
}

/** Strony PKL: koleje-i-wyciagi.html (wyciągi) i trasy-narciarskie.html (trasy, kolumna 3 to pokrywa, np. „20-40cm”). */
export function parsePkl(liftsHtml: string | null, runsHtml: string | null, resort: string): StationStatus | null {
  if (!liftsHtml || !runsHtml) return null
  const lifts = pklRows(liftsHtml, resort)
  const runs = pklRows(runsHtml, resort)
  if (!lifts?.length || !runs?.length) return null
  const snow = runs
    .filter((r) => r.open)
    .flatMap((r) => [...(r.cells[2] ?? '').matchAll(/\d+/g)].map((m) => Number(m[0])))
  return {
    lifts: { open: lifts.filter((l) => l.open).length, total: lifts.length },
    runs: { open: runs.filter((r) => r.open).length, total: runs.length },
    snow: range(snow.filter((n) => n > 0)),
  }
}

type OpenMeteo = { daily?: { time?: string[]; temperature_2m_max?: number[]; temperature_2m_min?: number[]; precipitation_sum?: number[]; snowfall_sum?: number[]; wind_speed_10m_max?: number[] }; hourly?: { time?: string[]; snow_depth?: (number | null)[] } }

/** Open-Meteo z past_days=3 i forecast_days=3: doby 0–2 to ostatnie trzy doby (świeży śnieg), 3–5 to dziś i dwa kolejne dni. */
export function parseOpenMeteo(data: unknown, now = new Date()): Forecast | null {
  const d = (data as OpenMeteo | null)?.daily
  if (!d?.time || d.time.length < 6) return null
  const at = (a: number[] | undefined, i: number) => a?.[i] ?? 0
  const days = [3, 4, 5].map((i) => ({
    date: d.time![i]!,
    max: Math.round(at(d.temperature_2m_max, i)),
    min: Math.round(at(d.temperature_2m_min, i)),
    precip: Math.round(at(d.precipitation_sum, i) * 10) / 10,
    wind: Math.round(at(d.wind_speed_10m_max, i)),
  }))
  const fresh = [0, 1, 2].reduce((s, i) => s + at(d.snowfall_sum, i), 0)
  const h = (data as OpenMeteo).hourly
  // godzina bieżąca w Polsce: szukamy najbliższego wpisu w siatce godzinowej
  const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' }).format(now).replace(' ', 'T').slice(0, 13) + ':00'
  const idx = h?.time ? h.time.indexOf(stamp) : -1
  const depth = idx >= 0 ? h?.snow_depth?.[idx] : null
  return { snowDepthCm: typeof depth === 'number' ? Math.round(depth * 100) : null, freshCm: Math.round(fresh * 10) / 10, days }
}
