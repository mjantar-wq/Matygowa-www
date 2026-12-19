/**
 * Warunki oferty w okienku: pola z IceColdRes zamieniane na zdania. Osobno od komponentu, żeby błędne dane
 * (np. kwota rabatu w złym kształcie) nigdy nie dawały „NaN zł” na stronie (Michał, 19.12.2026): zła kwota to brak wiersza.
 */
import type { Promotion } from '@/lib/icecoldres'

interface Phrases {
  amountOff: (amount: string, per: 'stay' | 'night') => string
  deposit: (pct: number) => string
  prepayment: (pct: number) => string
}

/** Rabat kwotowy: obiekt `{ amount, per }` (API IceColdRes) albo sama kwota ze starszego API (za pobyt); inaczej null. */
export function normalizeAmountOff(v: Promotion['amountOff'] | unknown): { amount: number; per: 'stay' | 'night' } | null {
  const raw = typeof v === 'number' ? { amount: v, per: 'stay' } : v && typeof v === 'object' ? (v as { amount?: unknown; per?: unknown }) : null
  const amount = raw && typeof raw.amount === 'number' ? raw.amount : NaN
  if (!Number.isFinite(amount) || amount <= 0) return null
  return { amount, per: raw?.per === 'night' ? 'night' : 'stay' }
}

export function amountOffTerm(v: Promotion['amountOff'], t: Phrases, format: (grosze: number) => string): string | null {
  const x = normalizeAmountOff(v)
  return x ? t.amountOff(format(x.amount), x.per) : null
}

/** Zaliczka albo, gdy IceColdRes podaje całość (promocja, w której rezerwacja zawsze wypada po terminie dopłaty), przedpłata 100%. */
export function depositTerm(depositBp: number | null | undefined, t: Phrases): string | null {
  if (!depositBp || !Number.isFinite(depositBp)) return null
  return depositBp >= 10_000 ? t.prepayment(100) : t.deposit(depositBp / 100)
}
