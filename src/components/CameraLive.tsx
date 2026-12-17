'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'

export type CameraLabels = {
  alt: string
  caption: string // np. „Ostatnia klatka”
  unavailable: string // „Podgląd chwilowo niedostępny”
  privacy: string // informacja RODO
}

type Props = {
  labels: CameraLabels
  /** Zdjęcie zastępcze z galerii (renderowane na serwerze), gdy kamera nie nadaje. */
  fallback: ReactNode
  /** Język do formatu godziny (np. pl-PL, en-GB). */
  intl: string
  src?: string
  smallSrc?: string
  intervalMs?: number
}

type Frame = { src: string; srcSet: string; at: Date }

/** Układ: sekcja ma szerokość kontenera (do ok. 1200 px), na telefonach całą szerokość okna. */
const SIZES = '(min-width: 1280px) 1200px, 100vw'

/** Godzina klatki w czasie Europe/Warsaw. */
export const frameTime = (at: Date, intl: string) => new Intl.DateTimeFormat(intl, { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' }).format(at)

/**
 * „Osada na żywo”: ostatnia klatka z kamery, odświeżana co minutę tylko przy widocznej karcie.
 * Najpierw HEAD sprawdza aktualność klatki (X-Image-Stale) i godzinę, potem nowa klatka wczytuje się w tle (obiekt Image
 * z srcset/sizes: telefon pobiera wersję 1280 px, szeroki ekran 2560 px), a podmiana następuje dopiero po onload, więc obraz nie miga.
 * Klatka nieaktualna, brak klatki albo błąd sieci: zdjęcie zastępcze i tekst o niedostępności.
 */
export function CameraLive({ labels, fallback, intl, src = '/kamera.jpg', smallSrc = '/kamera-1280.jpg', intervalMs = 60_000 }: Props) {
  const [frame, setFrame] = useState<Frame | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const lastTry = useRef(0)
  const busy = useRef(false)

  useEffect(() => {
    let alive = true

    async function load() {
      if (busy.current) return
      busy.current = true
      lastTry.current = Date.now()
      try {
        // parametr zaokrąglony do minuty: przeglądarka i krawędź nie dostają tysiąca różnych adresów
        const minute = Math.floor(Date.now() / 60_000)
        const head = await fetch(`${src}?t=${minute}`, { method: 'HEAD' })
        if (!head.ok || head.headers.get('x-image-stale') === '1') {
          if (alive) setUnavailable(true)
          return
        }
        const modified = head.headers.get('last-modified')
        const at = modified ? new Date(modified) : new Date()
        const srcSet = `${smallSrc}?t=${minute} 1280w, ${src}?t=${minute} 2560w`
        const img = new Image()
        img.sizes = SIZES
        img.onload = () => {
          if (!alive) return
          setFrame({ src: img.currentSrc || `${src}?t=${minute}`, srcSet, at })
          setUnavailable(false)
        }
        img.onerror = () => {
          if (alive) setUnavailable(true)
        }
        img.srcset = srcSet
        img.src = `${src}?t=${minute}`
      } catch {
        if (alive) setUnavailable(true)
      } finally {
        busy.current = false
      }
    }

    const tick = () => {
      if (document.visibilityState === 'visible') void load()
    }
    const onVisible = () => {
      // po powrocie na kartę odświeżamy od razu, jeśli ostatnia próba była dawniej niż interwał
      if (document.visibilityState === 'visible' && Date.now() - lastTry.current >= intervalMs) void load()
    }
    tick()
    const timer = window.setInterval(tick, intervalMs)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [src, smallSrc, intervalMs])

  const live = frame && !unavailable
  return (
    <figure className="mo-kamera" data-stan={live ? 'live' : 'zastepczy'}>
      <div className="mo-kamera__kadr">
        {live ? (
          // eslint-disable-next-line @next/next/no-img-element -- klatka z kamery (Worker, src/edge/camera.ts), nie z biblioteki mediów
          <img src={frame.src} srcSet={frame.srcSet} sizes={SIZES} alt={labels.alt} loading="lazy" decoding="async" width={1920} height={1080} />
        ) : (
          <>
            {fallback}
            <p className="mo-kamera__brak" role="status">{labels.unavailable}</p>
          </>
        )}
      </div>
      <figcaption className="mo-kamera__podpis">
        {live ? <span className="mo-label">{labels.caption}: {frameTime(frame.at, intl)}</span> : null}
        <small>{labels.privacy}</small>
      </figcaption>
    </figure>
  )
}
