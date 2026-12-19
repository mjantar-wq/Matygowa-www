import 'server-only'

/**
 * Klient publicznego API IceColdRes (kontrakt: docs/integracja-strony.md w repozytorium IceColdRes).
 * Zapytania idą z serwera strony, więc IceColdRes nie musi otwierać CORS. Kwoty w groszach (PLN).
 * IceColdRes jest jedynym źródłem prawdy o cenach i dostępności: strona nic nie liczy, tylko pokazuje.
 * Błąd lub brak API nie może zepsuć strony: funkcje zwracają null, a widok chowa ceny.
 */
import { sign } from './webhook'

const API = process.env.ICECOLDRES_API_URL ?? 'https://icecoldres.audiowizard.pl'
export const ICECOLDRES_SLUG = process.env.ICECOLDRES_SLUG ?? 'booking'

export interface PublicUnitType {
  id: string
  code?: string
  name: string
  content?: { en?: { name?: string } }
  kind: string
  stdOccupancy: number
  maxOccupancy: number
  maxChildren: number
  /** ile z `maxOccupancy` śpi na rozkładanej sofie w salonie (IceColdRes #510); brak w starszym API = 0 */
  sofaBedGuests?: number
  amenities: string[]
  amenitiesEn: string[]
  /** plik: `${src}/${szerokość}.${format}` dla jednej z `widths` */
  photos: { id: string; src: string; widths?: number[]; format?: string; focusX?: number; focusY?: number }[]
}

export interface PublicProperty {
  // checkInTime/checkOutTime: potrzeba strony zgłoszona IceColdRes (godziny z ustawień obiektu), do tego czasu domyślne 16:00 i 11:00
  property: { name: string; currency: string; today: string; checkInTime?: string; checkOutTime?: string }
  unitTypes: PublicUnitType[]
  bookingsEnabled: boolean
  onlinePayments?: boolean
  /** oferty silnika z warunkami płatności i rezygnacji */
  offers?: PublicOffer[]
  eur: number | null
}

/** Warunki płatności i rezygnacji (liczby z IceColdRes); partialRefund: zwrot `share` (bp) wpłaty najpóźniej `days` dni przed przyjazdem. */
export interface OfferTerms {
  depositBp: number
  balanceDueDaysBeforeArrival: number | null
  freeCancellationDays: number | null
  partialRefund?: { days: number; share: number } | null
  text?: { pl?: string; en?: string }
}

export interface PublicOffer {
  id: string
  name: string
  cancellationPolicy: string | null
  en: { name?: string | null; cancellationPolicy?: string | null }
  terms?: OfferTerms
}

export interface PriceFrom {
  unitTypeId: string
  code: string
  lowest: { nightly: number; arrival: string; nights: number; offerId: string } | null
}

/** Zdjęcie z panelu IceColdRes (zdjęcia domków i zdjęcie główne promocji): pliki `${src}/${szerokość}.webp|jpg`, punkt ostrości to ułamek 0–1. */
export interface PublicPhoto {
  id: string
  src: string
  width?: number | null
  height?: number | null
  widths?: number[]
  format?: string
  focusX?: number | null
  focusY?: number | null
  /** rozmyty podgląd (adres danych) */
  placeholder?: string | null
  /** opis zdjęcia: mapa język → tekst (jsonb, domyślnie {}); starsze dane mogą być zwykłym tekstem */
  alt?: Record<string, string | null | undefined> | string | null
}

export interface Promotion {
  id: string
  badge: string
  description: string
  /** dłuższy opis promocji (Markdown) z IceColdRes */
  story?: string | null
  /** nazwa promocji w cenniku (tytuł karty oferty); plakietka to zwykle rabat */
  name?: string | null
  en: { name?: string | null; badge?: string; description?: string; story?: string | null }
  /** zdjęcie główne z panelu IceColdRes (10.11.2026, punkt 32 kontraktu); null albo brak pola (starsze API): strona dobiera własne */
  photo?: PublicPhoto | null
  stayFrom: string | null
  stayTo: string | null
  bookFrom: string | null
  bookTo: string | null
  bookableNow: boolean
  /** false: promocja bez korzyści (np. „Ferie” jako oferta sezonu): karta na stronie, bez znaczka w kalendarzu; brak pola: starsze API */
  hasBenefit?: boolean
  /** sezon wyświetlania na stronie (IceColdRes); null albo brak: oba */
  season?: 'summer' | 'winter' | null
  unitTypeIds: string[] | null
  arrivalDays?: number[] | null
  excludedWeekdays?: number[] | null
  excludedPeriods?: { from: string; to: string }[] | null
  /** warunki rabatu (szczegóły oferty na stronie) */
  discountBp?: number | null
  /** rabat kwotowy: kwota w groszach, za pobyt albo za każdą noc (API: obiekt, nie liczba); starsze API mogło dać samą kwotę */
  amountOff?: { amount: number; per: 'stay' | 'night' } | number | null
  freeNights?: number | null
  minNights?: number | null
  fromNight?: number | null
  minLeadDays?: number | null
  maxLeadDays?: number | null
  /** warunki złożone już przez IceColdRes (promocja > oferta > ustawienia), po id oferty; null: jak w ofercie */
  terms?: Record<string, OfferTerms> | null
}

export interface Service {
  id: string
  name: string
  en: { name?: string }
  durationMinutes: number | null
  price: number
  includedPerDay: number
  unitTypeIds: string[] | null
}

/** Tematy webhooka „treść zmieniona” (kontrakt: sekcja Webhook); każde zapytanie ma tag tematów, z których korzysta. */
export const TOPICS = ['property', 'unitTypes', 'photos', 'services', 'pricing'] as const
export type Topic = (typeof TOPICS)[number]
export const topicTag = (t: Topic) => `icecoldres:${t}`

async function get<T>(path: string, revalidate: number, topics: Topic[] = []): Promise<T | null> {
  try {
    const res = await fetch(`${API}/api/public/${ICECOLDRES_SLUG}${path}`, {
      next: { revalidate, tags: ['icecoldres', ...topics.map(topicTag)] },
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

export const getProperty = () => get<PublicProperty>('', 300, ['property', 'unitTypes', 'photos', 'pricing'])

export async function getPricesFrom(): Promise<PriceFrom[]> {
  const today = new Date().toISOString().slice(0, 10)
  const data = await get<{ types: PriceFrom[] }>(`/prices-from?from=${today}&days=1`, 600, ['pricing'])
  return data?.types ?? []
}

/** Sezon promocji w wartościach przełącznika strony (data-sezon na <html>); undefined: oba sezony. */
export const promoSeason = (season?: string | null): 'lato' | 'zima' | undefined =>
  season === 'summer' ? 'lato' : season === 'winter' ? 'zima' : undefined

/** Czy promocję pokazać w sezonie strony (bez sezonu albo nieznany sezon strony: zawsze). */
export const promoInSeason = (season: string | null | undefined, sezon: string | null) => {
  const s = promoSeason(season)
  return !s || !sezon || s === sezon
}

/** Wszystkie promocje z cennika IceColdRes, także przyszłe i nieaktywne (lista do wyboru w panelu). */
// Promocje niosą zdjęcie główne, więc odświeża je też temat „photos” (wgranie zdjęcia bez publikacji cennika), a zgubiony
// webhook nadrabia bufor 5 minut zamiast godziny.
export async function getAllPromotions(): Promise<{ today: string; promotions: Promotion[] }> {
  // raz na godzinę (Michał, 25.10.2026); zmiany w IceColdRes i tak odświeża od razu webhook z tematem pricing
  const data = await get<{ today?: string; promotions: Promotion[] }>('/promotions', 300, ['pricing', 'photos'])
  return { today: data?.today ?? new Date().toISOString().slice(0, 10), promotions: data?.promotions ?? [] }
}

export async function getPromotions(): Promise<Promotion[]> {
  const { today, promotions } = await getAllPromotions()
  // strona pokazuje tylko promocje, które da się teraz zarezerwować i których pobyt jeszcze się nie skończył
  return promotions.filter((p) => p.bookableNow && (!p.stayTo || p.stayTo >= today))
}

export async function getServices(): Promise<Service[]> {
  return (await get<Service[]>('/services', 3600, ['services'])) ?? []
}

/** Wynik wyszukiwania dla jednego domu (GET /search): wolne sztuki i cena każdej oferty strony. */
export interface SearchOffer {
  offerId: string
  name: string
  available: boolean
  total?: number
  deposit?: number
  items?: { nights: number; total: number; promotion: { id: string; display: { badge?: string; en?: { badge?: string | null }; season?: 'summer' | 'winter' | null } | null } | null }[]
  unavailable?: { index: number; reasons: { code: string }[] }[]
}
export interface SearchResult {
  unitTypeId: string
  free: number
  offers: SearchOffer[]
}

export interface StayQuery {
  arrival: string
  departure: string
  adults: number
  children: number
  ages: number[]
}

/** Dostępność i ceny zmieniają się z każdą rezerwacją, więc bufor tylko 45 s (kontrakt: 30–60 s). */
const LIVE = 45

export async function searchStay(q: StayQuery): Promise<SearchResult[] | null> {
  const params = new URLSearchParams({ arrival: q.arrival, departure: q.departure, adults: String(q.adults), childCount: String(q.children) })
  if (q.ages.length) params.set('children', q.ages.join(','))
  const data = await get<{ results: SearchResult[] }>(`/search?${params}`, LIVE)
  return data?.results ?? null
}

export async function getPricesFromDays(from: string, days: number) {
  return get<{ from: string; types: (PriceFrom & { days: (number | null)[] })[] }>(`/prices-from?from=${from}&days=${days}`, 600, ['pricing'])
}

/** Aktualny tekst zgody na newsletter (strona pokazuje dokładnie ten tekst i odsyła jego `id` przy zapisie). */
export interface NewsletterConsent {
  id: string
  lang: string
  text: string
  privacyUrl: string
}

export const getNewsletterConsent = (lang: string) => get<NewsletterConsent>(`/newsletter/consent?lang=${lang === 'pl' ? 'pl' : 'en'}`, 600, ['property'])

/**
 * Zapis na newsletter (docs/newsletter-propozycja.md w IceColdRes): wysyłkę, potwierdzenie mailem i wypisanie robi IceColdRes
 * (Amazon SES). Z sekretem SITE_API_SECRET zapytanie jest podpisane i niesie adres IP gościa do limitów; bez sekretu
 * IceColdRes liczy limit po adresie Workera strony (działa, ale wszyscy goście dzielą jeden limit).
 */
export async function subscribeNewsletter(body: { email: string; lang: string; consentId: string; source: string; utm?: Record<string, string> }, clientIp: string | null) {
  const raw = JSON.stringify(body)
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const secret = process.env.SITE_API_SECRET
  if (secret && clientIp) {
    headers['X-IceColdRes-Signature'] = await sign(raw, secret)
    headers['X-Client-IP'] = clientIp
  }
  try {
    const res = await fetch(`${API}/api/public/${ICECOLDRES_SLUG}/newsletter`, { method: 'POST', headers, body: raw, signal: AbortSignal.timeout(8000) })
    return res.status
  } catch {
    return 503
  }
}
