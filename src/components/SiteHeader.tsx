import Link from 'next/link'
import type { Dictionary } from '@/i18n/dictionaries'
import type { Locale } from '@/i18n/locales'
import { href, type RouteKey } from '@/i18n/routes'
import { HomeLink } from './HomeLink'
import { LanguageSwitcher } from './LanguageSwitcher'
import { MenuAutoClose } from './MenuAutoClose'
import { AmbienceSwitch } from './effects/AmbienceSwitch'

/** Główne sekcje menu (koncepcja: Szkielet strony). Kontakt i FAQ (strona Przewodnik) są tylko na dolnej belce (Michał, 12.11.2026). */
export const MAIN_NAV: RouteKey[] = ['houses', 'settlement', 'rituals', 'surroundings', 'gallery', 'offers', 'news', 'conditions']

/** Pozycje menu widoczne tylko w jednej porze roku (przełącznik Zima / Lato; CSS: [data-tylko] w effects.css). */
const SEASON_ONLY: Partial<Record<RouteKey, 'zima' | 'lato'>> = { conditions: 'zima' }

export function SiteHeader({ locale, t, bookingHref }: { locale: Locale; t: Dictionary; bookingHref: string }) {
  return (
    <header className="mo-header">
      <div className="mo-container mo-header__inner">
        <HomeLink href={href(locale, 'home')} className="mo-logo">
          <span className="mo-sr">{t.siteName}</span>
        </HomeLink>
        {/* na każdej stronie: telefon w pasku nagłówka, tablet i desktop pod przełącznikami (stale widoczny) */}
        <a href={bookingHref} className="mo-btn mo-btn--glowny mo-btn--maly mo-reserve" data-track="header_reserve">
          {t.booking.reserve}
        </a>
        <button type="button" className="mo-menu-btn mo-btn mo-btn--obrys mo-btn--maly" popoverTarget="menu-glowne">
          {t.menu}
        </button>
        <nav aria-label={t.menu} className="mo-nav" id="menu-glowne" popover="auto">
          {MAIN_NAV.map((key) => (
            <Link key={key} href={href(locale, key)} prefetch={false} data-tylko={SEASON_ONLY[key]}>
              {t.navMenu[key] ?? t.nav[key]}
            </Link>
          ))}
          <AmbienceSwitch t={t.effects} />
        </nav>
        <MenuAutoClose id="menu-glowne" />
        <AmbienceSwitch t={t.effects} />
        <LanguageSwitcher locale={locale} label={t.language} />
      </div>
    </header>
  )
}
