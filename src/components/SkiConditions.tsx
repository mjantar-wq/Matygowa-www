import type { Dictionary } from '@/i18n/dictionaries'
import type { Locale } from '@/i18n/locales'
import type { StationData } from '@/lib/ski-conditions'

const fmt = (locale: Locale, d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === 'pl' ? 'pl-PL' : 'en-GB', { timeZone: 'Europe/Warsaw', ...opts }).format(new Date(d))

/** Cztery karty ośrodków: wyciągi i trasy x/n, śnieg na stoku, śnieg z modelu i pogoda na trzy dni. */
export function SkiConditions({ data, at, locale, t }: { data: StationData[]; at: string; locale: Locale; t: Dictionary['conditions'] }) {
  return (
    <>
      <ul className="mo-warunki" role="list">
        {data.map(({ station, status, forecast }) => {
          const snow = status?.snow ? (status.snow.min === status.snow.max ? `${status.snow.max} cm` : `${status.snow.min}–${status.snow.max} cm`) : t.snowNone
          return (
            <li key={station.id} className="mo-warunki__karta">
              <h2 className="mo-h3">{station.name}</h2>
              <p className="mo-warunki__miejsce">{station.place[locale === 'pl' ? 'pl' : 'en']}</p>
              {status ? (
                <dl className="mo-warunki__liczby mo-warunki__liczby--trzy">
                  <div>
                    <dd>{status.lifts.open}<small>/{status.lifts.total}</small></dd>
                    <dt className="mo-label">{t.lifts}</dt>
                  </div>
                  <div>
                    <dd>{status.runs.open}<small>/{status.runs.total}</small></dd>
                    <dt className="mo-label">{t.runs}</dt>
                  </div>
                  <div>
                    <dd className={status.snow ? 'mo-warunki__tekst' : 'mo-warunki__tekst mo-warunki__brak'}>{snow}</dd>
                    <dt className="mo-label">{t.snowSlope}</dt>
                  </div>
                </dl>
              ) : null}
              {forecast ? (
                <>
                  <dl className="mo-warunki__liczby">
                    <div>
                      <dd>{forecast.snowDepthCm ?? '–'}<small> cm</small></dd>
                      <dt className="mo-label">{t.snowModel}</dt>
                    </div>
                    <div>
                      <dd>{forecast.freshCm}<small> cm</small></dd>
                      <dt className="mo-label">{t.fresh}</dt>
                    </div>
                  </dl>
                  <ol className="mo-warunki__dni" role="list">
                    {forecast.days.map((d, i) => (
                      <li key={d.date}>
                        <b>{i === 0 ? t.today : fmt(locale, d.date, { weekday: 'short' })}</b>
                        <strong>{d.max}°</strong>
                        <span>{d.min}° {t.night}</span>
                        <span>{d.precip} mm</span>
                        <span>{t.wind} {d.wind} {t.kmh}</span>
                      </li>
                    ))}
                  </ol>
                </>
              ) : null}
              <p className="mo-warunki__zrodlo">
                {status ? `${t.sourceOwn}. ` : `${t.sourceMissing} `}
                <a href={station.url} target="_blank" rel="noopener">{t.check} →</a>
              </p>
            </li>
          )
        })}
      </ul>
      <p className="mo-warunki__nota">
        {t.weatherSource}. {t.updated} {fmt(locale, at, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. {t.note}
      </p>
    </>
  )
}
