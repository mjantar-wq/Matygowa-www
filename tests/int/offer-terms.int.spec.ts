import { describe, expect, it } from 'vitest'
import { getDictionary } from '@/i18n/dictionaries'
import { amountOffTerm, depositTerm, normalizeAmountOff } from '@/lib/offer-terms'

const pl = getDictionary('pl').offers
const en = getDictionary('en').offers
const zl = (g: number) => `${g / 100} zł`

describe('rabat kwotowy w warunkach oferty', () => {
  it('obiekt z API: za pobyt i za każdą noc, bez NaN', () => {
    expect(amountOffTerm({ amount: 15_000, per: 'stay' }, pl, zl)).toBe('150 zł rabatu za pobyt')
    expect(amountOffTerm({ amount: 5_000, per: 'night' }, pl, zl)).toBe('50 zł rabatu za każdą noc')
    expect(amountOffTerm({ amount: 5_000, per: 'night' }, en, zl)).toBe('50 zł off every night')
  })
  it('starsze API z samą kwotą liczy za pobyt', () => {
    expect(amountOffTerm(15_000, pl, zl)).toBe('150 zł rabatu za pobyt')
  })
  it('zły kształt albo kwota to brak wiersza, nigdy NaN', () => {
    for (const bad of [null, undefined, 0, NaN, {}, { amount: 'x', per: 'stay' }, { amount: -1, per: 'stay' }, 'abc']) {
      expect(normalizeAmountOff(bad)).toBeNull()
      expect(amountOffTerm(bad as never, pl, zl)).toBeNull()
    }
  })
})

describe('płatność w warunkach oferty', () => {
  it('zaliczka, a przy pełnej kwocie przedpłata 100%', () => {
    expect(depositTerm(3000, pl)).toBe('zaliczka 30% ceny pobytu przy rezerwacji')
    expect(depositTerm(10_000, pl)).toBe('przedpłata 100% ceny pobytu przy rezerwacji')
    expect(depositTerm(10_000, en)).toBe('prepayment of 100% of the price when booking')
    expect(depositTerm(0, pl)).toBeNull()
    expect(depositTerm(undefined, pl)).toBeNull()
  })
})
