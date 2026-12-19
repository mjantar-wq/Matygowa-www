import { AttractionPopup } from '@/components/effects/AttractionPopup'
import { Markdown } from '@/components/Markdown'
import { PromoMedia } from '@/components/PromoMedia'
import type { Locale } from '@/i18n/locales'
import { departureAfter } from '@/lib/availability'
import { bookingUrl, engineSettings, formatPrice } from '@/lib/booking'
import { promoSeason } from '@/lib/icecoldres'
import type { PageContext } from '@/lib/page'
import { amountOffTerm, depositTerm } from '@/lib/offer-terms'
import { promoText, type PromoCard } from '@/lib/promo-cards'

const fmtDate = (d: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))
const weekdays = (days: number[], locale: Locale) =>
  days.map((d) => new Intl.DateTimeFormat(locale === 'pl' ? 'pl-PL' : 'en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + d)))).join(', ')

/** Okres, warunki rabatu, płatność i rezygnacja z IceColdRes (Michał, 26.10.2026). */
function OfferTerms({ card, ctx }: { card: PromoCard; ctx: PageContext }) {
  const { promotion: p, offer } = card
  const t = ctx.t.offers
  const l = ctx.locale
  const d = (x: string) => fmtDate(x, l)
  // IceColdRes podaje ostatnią noc; gość widzi dzień wyjazdu po niej
  const out = (lastNight: string) => d(departureAfter(lastNight))
  const period = [
    p.stayFrom && p.stayTo ? t.stay(d(p.stayFrom), out(p.stayTo)) : p.stayFrom ? t.stayFrom(d(p.stayFrom)) : p.stayTo ? t.stayTo(out(p.stayTo)) : null,
    p.bookFrom || p.bookTo ? t.booking(p.bookFrom ? d(p.bookFrom) : '…', p.bookTo ? d(p.bookTo) : '…') : null,
  ]
  const conditions = [
    p.discountBp ? t.discount(p.discountBp / 100, p.fromNight && p.fromNight > 1 ? p.fromNight : null) : null,
    amountOffTerm(p.amountOff, t, (grosze) => formatPrice(grosze, l)),
    p.freeNights ? t.freeNights(p.freeNights) : null,
    p.minNights ? t.minNights(p.minNights) : null,
    p.minLeadDays ? t.minLead(p.minLeadDays) : null,
    p.maxLeadDays ? t.maxLead(p.maxLeadDays) : null,
    p.arrivalDays?.length ? t.arrivalDays(weekdays(p.arrivalDays, l)) : null,
    p.excludedWeekdays?.length ? t.excludedWeekdays(weekdays(p.excludedWeekdays, l)) : null,
    p.excludedPeriods?.length ? t.excludedPeriods(p.excludedPeriods.map((x) => `${d(x.from)} – ${out(x.to)}`).join(', ')) : null,
  ]
  // warunki z liczb IceColdRes, bez czytania wpisanych tekstów (Michał, 26.10.2026); promocję z ofertą i ustawieniami składa IceColdRes
  const terms = (offer && p.terms?.[offer.id]) || offer?.terms
  const payment = [
    depositTerm(terms?.depositBp, t),
    terms?.balanceDueDaysBeforeArrival ? t.balance(terms.balanceDueDaysBeforeArrival) : null,
    card.onlinePayments ? t.online : null,
  ]
  const cancellation = terms
    ? [
        terms.freeCancellationDays !== null ? t.freeCancel(terms.freeCancellationDays) : null,
        terms.partialRefund ? t.partialRefund(terms.partialRefund.share / 100, terms.partialRefund.days) : null,
        terms.freeCancellationDays === null && !terms.partialRefund ? t.noRefund : null,
      ]
    : []
  const rows: [string, (string | null)[]][] = [
    [t.period, period],
    [t.conditions, conditions],
    [t.payment, payment],
    [t.cancellation, cancellation],
  ]
  const shown = rows.map(([k, v]) => [k, v.filter((x): x is string => !!x)] as const).filter(([, v]) => v.length)
  if (!shown.length) return null
  return (
    <section className="mo-oferta__warunki" aria-label={t.terms}>
      <h3 className="mo-label">{t.terms}</h3>
      <dl>
        {shown.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              {v.length > 1 ? (
                <ul>
                  {v.map((x) => <li key={x}>{x}</li>)}
                </ul>
              ) : (
                v[0]
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}


/**
 * Oferta z okienkiem (strona Oferty i główna): klik w kartę otwiera okienko z dłuższym opisem, warunkami i „Rezerwuj”
 * bez przechodzenia na inną stronę. Bez JS albo przy otwarciu w nowej karcie link prowadzi na stronę Oferty (#id).
 */
export function OfferItem({ card, ctx, offersHref, className, linkClassName }: { card: PromoCard; ctx: PageContext; offersHref: string; className?: string; linkClassName?: string }) {
  const { promotion: p, photo, image, offerId } = card
  const x = promoText(p, ctx.locale)
  const engine = engineSettings(ctx.settings)
  const book = (
    <a href={bookingUrl(engine, ctx.locale, { offer: offerId || undefined, promotion: p.id })} data-track="offers" className="mo-btn mo-btn--glowny">
      {ctx.t.booking.book}
    </a>
  )
  return (
    <AttractionPopup
      slug={p.id}
      href={`${offersHref}#${p.id}`}
      label={x.title}
      closeLabel={ctx.t.effects.close}
      className={className}
      linkClassName={linkClassName}
      season={promoSeason(p.season)}
      card={
        <>
          <div className="mo-card__media"><PromoMedia card={card} /></div>
          <p className="mo-card__eyebrow">
            <span className="mo-badge">{x.badge ?? ctx.t.offers.onlyHere}</span>
          </p>
          <h2 className="mo-h3 mo-card__title">{x.title}</h2>
          {x.description ? <p className="mo-body-s mo-card__text">{x.description}</p> : <span />}
          <p className="mo-card__meta">
            <span className="mo-label">{ctx.t.booking.details}</span>
            <span className="mo-card__arrow" aria-hidden="true">→</span>
          </p>
        </>
      }
    >
      <article className="mo-atrakcja">
        {photo || image ? (
          <figure className="mo-zdjecie mo-atrakcja__zdjecie">
            <PromoMedia card={card} />
          </figure>
        ) : null}
        <div className="mo-atrakcja__tekst">
          <p className="mo-label">{x.badge ?? ctx.t.offers.onlyHere}</p>
          <h2 className="mo-h2">{x.title}</h2>
          {x.description ? <p className="mo-prose">{x.description}</p> : null}
          {x.story ? <Markdown text={x.story} className="mo-prose" /> : null}
          <OfferTerms card={card} ctx={ctx} />
          <p>{book}</p>
        </div>
      </article>
    </AttractionPopup>
  )
}
