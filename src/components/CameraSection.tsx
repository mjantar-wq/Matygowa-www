import { CameraLive } from '@/components/CameraLive'
import { Media } from '@/components/Media'
import { LOCALES } from '@/i18n/locales'
import type { PageContext } from '@/lib/page'

/** „Osada na żywo”: pokazuje się tylko po włączeniu w panelu (Ustawienia strony → Kamera). */
export function CameraSection({ ctx }: { ctx: PageContext }) {
  const { settings, t, locale } = ctx
  if (!settings?.cameraEnabled) return null
  return (
    <section className="mo-section mo-container" aria-labelledby="mo-kamera-tytul">
      <h2 className="mo-h2" id="mo-kamera-tytul">{t.camera.title}</h2>
      <CameraLive
        labels={t.camera}
        intl={LOCALES[locale].intl}
        fallback={<Media media={settings.cameraFallback} alt={t.camera.alt} fallback="" />}
      />
    </section>
  )
}
