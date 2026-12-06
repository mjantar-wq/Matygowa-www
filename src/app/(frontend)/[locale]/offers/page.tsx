import type { Metadata } from 'next'
import { CmsPage, getPage } from '@/components/CmsPage'
import { OfferItem } from '@/components/OfferItem'
import { Placeholder } from '@/components/Placeholder'
import { SeasonOffersEmpty } from '@/components/SeasonOffersEmpty'
import { href } from '@/i18n/routes'
import { buildMetadata, pageContext, type LocaleParams } from '@/lib/page'
import { getPromoCards } from '@/lib/promo-cards'

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const ctx = await pageContext(params)
  const page = await getPage('offers', ctx)
  return buildMetadata(ctx.locale, 'offers', { title: page?.title ?? ctx.t.nav.offers, description: page?.intro, seo: page?.seo })
}

/** Oferty to promocje z cennika IceColdRes (Michał, 25.10.2026): tytuł, opisy i daty z IceColdRes, z panelu tylko zdjęcie. */
export default async function OffersPage({ params }: LocaleParams) {
  const ctx = await pageContext(params)
  const cards = await getPromoCards(ctx.locale)
  return (
    <CmsPage route="offers" ctx={ctx}>
      <section className="mo-section mo-container">
        <p className="mo-label">{ctx.settings?.priceSlogan || ctx.t.booking.lowestPrice}</p>
        <ul className="mo-cards" role="list">
          {/* klik w ofertę otwiera okienko z dłuższym opisem i „Rezerwuj” (Michał, 26.10.2026), jak atrakcje na Okolicy */}
          {cards.map((card) => (
            <OfferItem key={card.promotion.id} card={card} ctx={ctx} offersHref={href(ctx.locale, 'offers')} className="mo-oferta" />
          ))}
        </ul>
        {cards.length ? <SeasonOffersEmpty seasons={cards.map((c) => c.promotion.season)} ctx={ctx} /> : <Placeholder label={ctx.t.offers.empty} />}
      </section>
    </CmsPage>
  )
}
