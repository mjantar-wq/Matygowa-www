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
  intervalMs?: number
}

type Frame = { url: string; at: Date }

/** Godzina klatki w czasie Europe/Warsaw. */
export const frameTime = (at: Date, intl: string) => new Intl.DateTimeFormat(intl, { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit' }).format(at)

/**
 * „Osada na żywo”: ostatnia klatka z kamery, odświeżana co minutę tylko przy widocznej karcie.
 * Nowa klatka wczytuje się w tle (obiekt Image), a podmiana następuje dopiero po onload, więc obraz nie miga.
 * Klatka nieaktualna (X-Image-Stale: 1), brak klatki albo błąd sieci: zdjęcie zastępcze i tekst o niedostępności.
 */
export function CameraLive({ labels, fallback, intl, src = '/kamera.jpg', intervalMs = 60_000 }: Props) {
  const [frame, setFrame] = useState<Frame | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const current = useRef<Frame | null>(null)
  const lastTry = useRef(0)
  const busy = useRef(false)

  useEffect(() => {
    let alive = true
    const forget = (url?: string) => url && URL.revokeObjectURL(url)

    async function load() {
      if (busy.current) return
      busy.current = true
      lastTry.current = Date.now()
      try {
        // parametr zaokrąglony do minuty: przeglądarka i krawędź nie dostają tysiąca różnych adresów
        const minute = Math.floor(Date.now() / 60_000)
        const res = await fetch(`${src}?t=${minute}`)
        if (!res.ok || res.headers.get('x-image-stale') === '1') {
          if (alive) setUnavailable(true)
          return
        }
        const modified = res.headers.get('last-modified')
        const at = modified ? new Date(modified) : new Date()
        const url = URL.createObjectURL(await res.blob())
        const img = new Image()
        img.onload = () => {
          if (!alive) return forget(url)
          const previous = current.current
          current.current = { url, at }
          setFrame(current.current)
          setUnavailable(false)
          forget(previous?.url)
        }
        img.onerror = () => {
          forget(url)
          if (alive) setUnavailable(true)
        }
        img.src = url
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
      forget(current.current?.url)
    }
  }, [src, intervalMs])

  const live = frame && !unavailable
  return (
    <figure className="mo-kamera" data-stan={live ? 'live' : 'zastepczy'}>
      <div className="mo-kamera__kadr">
        {live ? (
          // eslint-disable-next-line @next/next/no-img-element -- klatka z obiektu blob, nie z biblioteki mediów
          <img src={frame.url} alt={labels.alt} loading="lazy" decoding="async" width={1920} height={1080} />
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
