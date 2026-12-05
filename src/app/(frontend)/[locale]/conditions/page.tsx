import type { Metadata } from 'next'
import { SkiConditions } from '@/components/SkiConditions'
import type { Attraction } from '@/payload-types'
import { buildMetadata, pageContext, type LocaleParams } from '@/lib/page'
import { findMany } from '@/lib/cms'
import { getConditions } from '@/lib/ski-conditions'

export async function generateMetadata({ params }: LocaleParams): Promise<Metadata> {
  const ctx = await pageContext(params)
  return buildMetadata(ctx.locale, 'conditions', { title: ctx.t.conditions.title, description: ctx.t.conditions.description })
}

/**
 * Warunki narciarskie: wyciągi i trasy x/n, śnieg i pogoda w czterech pobliskich ośrodkach. Pozycja w górnym menu
 * jest widoczna tylko przy przełączniku Zima (data-tylko="zima"); sama strona działa przez cały rok, bo w lecie ośrodki pokażą stan „nieczynne”.
 */
export default async function ConditionsPage({ params }: LocaleParams) {
  const ctx = await pageContext(params)
  const [{ stations, at }, attractions] = await Promise.all([getConditions(), findMany<Attraction>('attractions', ctx.locale, { depth: 1 })])
  return (
    <>
      <header className="mo-section mo-container" style={{ paddingBlockEnd: 0 }}>
        <h1 className="mo-h1">{ctx.t.conditions.title}</h1>
        <p className="mo-lede">{ctx.t.conditions.intro}</p>
      </header>
      <section className="mo-section mo-container">
        <SkiConditions data={stations} at={at} ctx={ctx} attractions={attractions} />
      </section>
    </>
  )
}
