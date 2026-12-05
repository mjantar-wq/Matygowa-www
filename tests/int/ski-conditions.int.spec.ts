import { describe, expect, it } from 'vitest'
import { href, parsePath } from '@/i18n/routes'
import { parseBerg, parseBialka, parseOpenMeteo, parsePkl } from '@/lib/ski-conditions-parse'

const run = (active: number, ice: string) => ({ 'object-type': 'ski-run', live: { active, 'ice-sheet': ice } })
const lift = (active: number) => ({ 'object-type': 'lift', live: { active } })

describe('Białka (JSON ośrodka)', () => {
  it('liczy czynne wyciągi i trasy oraz zakres śniegu tylko z czynnych tras', () => {
    const data = { a: run(1, '90'), b: run(1, '100'), c: run(0, '60'), d: lift(1), e: lift(0), f: lift(0), g: { 'object-type': 'marker' } }
    expect(parseBialka(data)).toEqual({ lifts: { open: 1, total: 3 }, runs: { open: 2, total: 3 }, snow: { min: 90, max: 100 } })
  })
  it('zły kształt danych to null, nie błąd', () => {
    expect(parseBialka(null)).toBeNull()
    expect(parseBialka([])).toBeNull()
    expect(parseBialka({ a: lift(1) })).toBeNull()
  })
})

describe('Berg Regions (Jurgów, Szymoszkowa)', () => {
  it('bierze pokrywę z pogody stacji i stany OPEN', () => {
    const data = {
      weather: { minSnowCoverThickness: 40, maxSnowCoverThickness: 50 },
      runs: [{ state: 'OPEN' }, { state: 'CLOSED' }, { state: 'OPEN' }],
      lifts: [{ status: 'OPEN' }, { status: 'CLOSED' }],
    }
    expect(parseBerg(data)).toEqual({ lifts: { open: 1, total: 2 }, runs: { open: 2, total: 3 }, snow: { min: 40, max: 50 } })
  })
  it('bez pokrywy w pogodzie liczy ją z czynnych tras', () => {
    const data = { weather: {}, runs: [{ state: 'OPEN', snowCoverThickness: 30 }, { state: 'CLOSED', snowCoverThickness: 90 }], lifts: [{ status: 'CLOSED' }] }
    expect(parseBerg(data)?.snow).toEqual({ min: 30, max: 30 })
  })
  it('Kasprowy (sezon zakończony): same zamknięte, bez śniegu i bez pogody stacji', () => {
    const data = {
      weather: { minSnowCoverThickness: null as number | null, maxSnowCoverThickness: null as number | null },
      runs: [{ state: 'CLOSED', snowCoverThickness: 0 }, { state: 'CLOSED', snowCoverThickness: 0 }, { state: 'CLOSED', snowCoverThickness: 0 }],
      lifts: [{ status: 'CLOSED' }, { status: 'CLOSED' }, { status: 'CLOSED' }],
    }
    expect(parseBerg(data)).toEqual({ lifts: { open: 0, total: 3 }, runs: { open: 0, total: 3 }, snow: null })
  })
  it('brak list to null', () => {
    expect(parseBerg({ runs: null, lifts: null })).toBeNull()
  })
})

const table = (resort: string, cols: number, rows: string) =>
  `<table><thead><tr><th>Status</th></tr></thead><tbody><tr><td colspan="${cols}">${resort}</td></tr>${rows}</tbody></table>`
const row = (status: string, ...rest: string[]) => `<tr><td><span class="icon"></span>${status}</td>${rest.map((c) => `<td>${c}</td>`).join('')}</tr>`

describe('PKL (Kasprowy Wierch)', () => {
  const lifts =
    table('Gubałówka', 9, row('Czynna', 'x')) +
    table('Kasprowy Wierch', 9, row('Czynna', 'a') + row('Nieczynna', 'b') + row('Nieczynna', 'c'))
  const runs = table('Kasprowy Wierch', 7, row('Nieczynna', 'T1', '-') + '<tr class="alert"><td colspan="7">Koniec sezonu</td></tr>' + row('Czynna', 'T2', '20-40cm') + row('Nieczynna', 'T3', '-'))
  it('liczy wiersze statusu tylko w tabeli wybranego ośrodka i pomija uwagi', () => {
    expect(parsePkl(lifts, runs, 'Kasprowy Wierch')).toEqual({ lifts: { open: 1, total: 3 }, runs: { open: 1, total: 3 }, snow: { min: 20, max: 40 } })
  })
  it('bez śniegu przy czynnych trasach zostaje null', () => {
    const closed = table('Kasprowy Wierch', 7, row('Nieczynna', 'T1', '-'))
    expect(parsePkl(lifts, closed, 'Kasprowy Wierch')).toEqual({ lifts: { open: 1, total: 3 }, runs: { open: 0, total: 1 }, snow: null })
  })
  it('próbka z prawdziwej strony PKL (5.12.2026, koniec sezonu na Kasprowym)', () => {
    const lifts = '<table class="table-a r-all r-2"> <thead> <tr> <th>Status</th> <th colspan="2">Nazwa</th> <th class="hidden-xs">Rodzaj</th> </tr> </thead> <tbody> <tr> <td colspan="9">Kasprowy Wierch</td> </tr> <tr> <td><span class="icon icon-confirm"></span>Czynna</td> <td> <img src="https://www.pkl.pl/skipkl/data/piktogramy/4.png" width="40" alt=""> </td> <td> Kolej Kasprowy Wierch <br><small>Czynna 08:00-16:00</small> </td> <td class="hidden-xs"><span class="info">kolej kabinowa</span></td> </tr> <tr> <td><span class="icon icon-decrease"></span>Nieczynna</td> <td> <img src="x.png" alt=""> </td> <td> Kolej Krzesełkowa Gąsienicowa </td> <td class="hidden-xs"><span class="info">krzesełkowa 4 os.</span></td> </tr> <tr> <td><span class="icon icon-decrease"></span>Nieczynna</td> <td> <img src="x.png" alt=""> </td> <td> Kolej Krzesłkowa Goryczkowa </td> <td class="hidden-xs"><span class="info">KRZESEŁKOWA 2 OS.</span></td> </tr> </tbody> </table>'
    const runs = '<table class="table-d r-all r-2"> <thead> <tr> <th>Status</th> <th>Nazwa</th> <th>Pokrywa śnieżna</th> </tr> </thead> <tbody> <tr> <td colspan="7">Kasprowy Wierch</td> </tr> <tr> <td><span class="icon icon-decrease"></span>Nieczynna</td> <td> Trasa Narciarska w Kotle Gąsienicowym <br><small></small> </td> <td class="small">-</td> </tr> <tr class="alert"> <td colspan="7"><span>Koniec sezonu narciarskiego.</span></td> </tr> <tr> <td><span class="icon icon-decrease"></span>Nieczynna</td> <td> Nartostrada z Hali Goryczkowej <br><small></small> </td> <td class="small">-</td> </tr> </tbody> </table>'
    expect(parsePkl(lifts, runs, 'Kasprowy Wierch')).toEqual({ lifts: { open: 1, total: 3 }, runs: { open: 0, total: 2 }, snow: null })
  })
  it('zmieniony układ strony (brak ośrodka) to null', () => {
    expect(parsePkl('<table></table>', runs, 'Kasprowy Wierch')).toBeNull()
    expect(parsePkl(null, runs, 'Kasprowy Wierch')).toBeNull()
  })
})

describe('Open-Meteo', () => {
  it('dziś i dwa dni naprzód, świeży śnieg z trzech ostatnich dób, pokrywa z bieżącej godziny', () => {
    const time = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07']
    const data = {
      daily: { time, temperature_2m_max: [0, 0, 0, 1.4, 2, 3], temperature_2m_min: [-5, -5, -5, -6.2, -4, -3], precipitation_sum: [0, 0, 0, 0.34, 1, 0], snowfall_sum: [1, 2.5, 0, 9, 9, 9], wind_speed_10m_max: [5, 5, 5, 9.4, 12, 8] },
      hourly: { time: ['2026-12-05T10:00', '2026-12-05T11:00'], snow_depth: [0.08, 0.09] },
    }
    const f = parseOpenMeteo(data, new Date('2026-12-05T10:20:00Z'))!
    expect(f.freshCm).toBe(3.5)
    expect(f.snowDepthCm).toBe(9)
    expect(f.days[0]).toEqual({ date: '2026-12-05', max: 1, min: -6, precip: 0.3, wind: 9 })
    expect(f.days).toHaveLength(3)
  })
  it('za mało danych to null', () => {
    expect(parseOpenMeteo({ daily: { time: ['2026-12-05'] } })).toBeNull()
  })
})

describe('adres strony Warunki narciarskie', () => {
  it('polski i angielski segment', () => {
    expect(href('pl', 'conditions')).toBe('/warunki-narciarskie')
    expect(href('en', 'conditions')).toBe('/en/ski-conditions')
    expect(parsePath('/en/ski-conditions', ['pl', 'en'])).toEqual({ locale: 'en', route: 'conditions', slug: undefined })
  })
})
