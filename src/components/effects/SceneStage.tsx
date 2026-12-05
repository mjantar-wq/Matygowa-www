'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Scene } from '@/lib/scenes'
import { HeroStage } from './HeroStage'
import { motionAllowed, slowConnection } from './ambience'

const SVG: Partial<Record<Scene['kind'], string>> = { panorama: '/ilustracje/G2_panorama.svg?v=20261205b', map: '/ilustracje/G7_mapa_okolicy.svg' }

/**
 * Przypięta scena pod całą stroną główną. Rozdział albo krok na środku ekranu (atrybut data-scene) wybiera
 * scenę, a data-scene-focus wskazuje element ilustracji (szczyt w panoramie, atrakcję na mapie okolicy).
 * Sceny montują się dopiero, gdy są najwyżej o cztery przed aktywną, więc strona nie ładuje wszystkiego naraz.
 */
export function SceneStage({ scenes }: { scenes: Scene[] }) {
  const [active, setActive] = useState(scenes[0]?.id)
  const [focus, setFocus] = useState<Focus | undefined>()
  const [hover, setHover] = useState<string | undefined>()
  const [reach, setReach] = useState(1)
  // Ile scen naprzód montujemy (ich zdjęcia ładują się od razu). Serwer i słabe łącze: jedną; szybkie łącze: trzy,
  // żeby przy przewijaniu tło było gotowe. Na 3G każda scena to kolejne kilkaset KB przed resztą strony.
  const ahead = useSyncExternalStore(
    noSubscribe,
    () => (slowConnection() ? 1 : 3),
    () => 1,
  )

  const updateRef = useRef<() => void>(() => {})

  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      // Najgłębszy element z data-scene, który przecina środek ekranu (kroki są po swoich rozdziałach).
      const mid = innerHeight / 2
      let el: HTMLElement | undefined
      for (const n of document.querySelectorAll<HTMLElement>('[data-scene]')) {
        const r = n.getBoundingClientRect()
        if (r.top <= mid && r.bottom >= mid) el = n
      }
      // W przerwie między krokami rozdziału zostaje scena ostatniego minionego kroku, a nie scena rozdziału,
      // więc tło przechodzi z kroku w krok bez powrotu do zdjęcia domyślnego.
      // Rozdział może przesunąć tę linię niżej (data-scene-line, ułamek wysokości ekranu), żeby tło kolejnego
      // kroku zaczynało się zmieniać, zanim jego opis dojdzie do połowy ekranu.
      if (el?.tagName === 'SECTION') {
        const line = innerHeight * Number(el.dataset.sceneLine ?? 0.5)
        for (const n of el.querySelectorAll<HTMLElement>('[data-scene]')) if (n.getBoundingClientRect().top <= line) el = n
      }
      // Element z data-scene-next (mapa osady na końcu panoramy): gdy cały jest już na ekranie, tło od razu
      // przechodzi do sceny następnego rozdziału, zamiast po mapie wracać na chwilę do panoramy.
      const sec = el?.closest('section')
      const after = sec?.querySelector<HTMLElement>('[data-scene-next]')
      if (after && after.getBoundingClientRect().bottom <= innerHeight) {
        const next = sec!.nextElementSibling as HTMLElement | null
        const n = next?.dataset.scene ? next : next?.querySelector<HTMLElement>('[data-scene]')
        if (n) el = n
      }
      const id = el?.dataset.scene
      if (!id || !scenes.some((s) => s.id === id)) return
      setActive(id)
      // Panorama rusza do kolejnego szczytu wcześniej niż tło: kafel domku liczy się, gdy jest niżej niż środek ekranu.
      setFocus(focusAt(el!.closest('section') ?? el!, innerHeight * FOCUS_LINE))
      setReach((r) => Math.max(r, scenes.findIndex((s) => s.id === id) + 1))
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    updateRef.current = update
    update()
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', onScroll)
    return () => {
      removeEventListener('scroll', onScroll)
      removeEventListener('resize', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [scenes])

  // Zdjęcia w treści opowieści ładują się z dużym wyprzedzeniem (2,5 ekranu), a nie dopiero tuż przed wejściem
  // na ekran jak przy loading="lazy", żeby przy przewijaniu kart domków były już gotowe. Na słabym łączu
  // wyprzedzenie to jeden ekran, żeby zdjęcia z dołu strony nie blokowały tych, na które gość patrzy.
  useEffect(() => {
    const margin = slowConnection() ? '100%' : '250%'
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue
          ;(e.target as HTMLImageElement).loading = 'eager'
          io.unobserve(e.target)
        }
      },
      { rootMargin: `${margin} 0px` },
    )
    document.querySelectorAll('.mo-opowiesc img[loading="lazy"]').forEach((img) => io.observe(img))
    return () => io.disconnect()
  }, [])

  // Najechanie albo fokus na karcie z data-scene-focus (atrakcja, domek) wskazuje element ilustracji od razu.
  useEffect(() => {
    const on = (e: Event) => setHover((e.target as Element).closest<HTMLElement>('[data-scene-focus]')?.dataset.sceneFocus)
    for (const type of ['pointerover', 'focusin']) document.addEventListener(type, on)
    return () => {
      for (const type of ['pointerover', 'focusin']) document.removeEventListener(type, on)
    }
  }, [])
  // Przeciągnięcie panoramy przewija stronę do karty domku, którego szczyt jest pod palcem (i odwrotnie robi to
  // zwykłe przewijanie kart): karta staje tam, gdzie focusAt uznaje panoramę za ustawioną dokładnie na jej szczycie.
  const scrollToCard = (id: string) => {
    const card = [...document.querySelectorAll<HTMLElement>(`[data-scene-focus="${CSS.escape(id)}"]`)].find((n) => n.getClientRects().length)
    if (!card) return
    const r = card.getBoundingClientRect()
    scrollBy({ top: r.top + r.height / 2 - innerHeight * FOCUS_LINE, behavior: 'instant' })
  }
  const shown: Focus | undefined = hover ? { a: hover, b: hover, t: 0 } : focus

  const activeKind = scenes.find((s) => s.id === active)?.kind
  // Kolor i cień tekstów opowieści zależą od tła: zdjęcie albo ilustracja (effects.css, data-tlo).
  useEffect(() => {
    const story = document.querySelector<HTMLElement>('.mo-opowiesc')
    if (story && activeKind) story.dataset.tlo = activeKind
  }, [activeKind])
  return (
    <div className="mo-stage" aria-hidden="true" data-kind={activeKind}>
      {scenes.map((s, i) => {
        const on = s.id === active
        if (i > reach + ahead && !on) return null
        return (
          <div key={s.id} className="mo-stage__scene" data-kind={s.kind} data-active={on || undefined}>
            {s.kind === 'media' && s.slides ? <HeroStage slides={s.slides} active={on} eager={i === 0} /> : null}
            {SVG[s.kind] ? <InlineSvg
                src={SVG[s.kind]!}
                focus={on ? shown : undefined}
                pan={s.kind === 'panorama'}
                active={on}
                onDragPeak={scrollToCard}
                onDragEnd={(id) => {
                  scrollToCard(id)
                  updateRef.current()
                }}
              /> : null}
          </div>
        )
      })}
    </div>
  )
}

const noSubscribe = () => () => {}

/** Ułamek wysokości ekranu, na którym kafel domku „ustawia” panoramę na swoim szczycie. */
const FOCUS_LINE = 0.68

/** Dwa sąsiednie elementy ilustracji (szczyty, atrakcje) i postęp przewijania między ich kartami (0–1). */
type Focus = { a: string; b: string; t: number }

/**
 * Karty z data-scene-focus w rozdziale na środku ekranu → między którymi kartami jest środek ekranu.
 * Panorama przesuwa się płynnie od szczytu do szczytu, zamiast wracać do środka w przerwie między kartami.
 */
function focusAt(section: Element, mid: number): Focus | undefined {
  // karty schowane przez przełącznik pory roku nie mają układu i nie liczą się do kolejności
  const cards = [...section.querySelectorAll<HTMLElement>('[data-scene-focus]')].filter((n) => n.getClientRects().length).map((n) => {
    const r = n.getBoundingClientRect()
    return { id: n.dataset.sceneFocus!, y: r.top + r.height / 2 }
  })
  if (!cards.length) return undefined
  const next = cards.findIndex((c) => c.y > mid)
  if (next === 0) return { a: cards[0].id, b: cards[0].id, t: 0 }
  if (next === -1) return { a: cards.at(-1)!.id, b: cards.at(-1)!.id, t: 0 }
  const [a, b] = [cards[next - 1], cards[next]]
  return { a: a.id, b: b.id, t: (mid - a.y) / (b.y - a.y) }
}

/** Ilustracja wstawiona do strony (kolory z tokenów); panorama przesuwa się do wskazanego szczytu. */
function InlineSvg({ src, focus, pan, active, onDragPeak, onDragEnd }: { src: string; focus?: Focus; pan?: boolean; active?: boolean; onDragPeak?: (id: string) => void; onDragEnd?: (id: string) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const target = useRef(0)
  const shift = useRef(0)
  const raf = useRef(0)
  const dragging = useRef(false)
  const cb = useRef({ onDragPeak, onDragEnd })
  useEffect(() => {
    cb.current = { onDragPeak, onDragEnd }
  })
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  // Ręczne przesuwanie panoramy (mysz i dotyk): przeciągnięcie w poziomie w pasie panoramy przesuwa rysunek 1:1,
  // podświetla najbliższy szczyt i przewija listę kafli do jego domku. Pionowy ruch palca nadal przewija stronę.
  useEffect(() => {
    const svg = host.current?.querySelector('svg')
    if (!pan || !ready || !active || !svg) return
    let start: { x: number; y: number; shift: number; id: number } | null = null
    let near: string | undefined
    const peaks = () => [...document.querySelectorAll<HTMLElement>('[data-scene-focus]')].filter((n) => n.getClientRects().length).map((n) => n.dataset.sceneFocus!)
    const geometry = () => {
      const sr = svg.getBoundingClientRect()
      const scale = sr.width / (svg.viewBox.baseVal?.width || sr.width)
      const cards = document.querySelector('.mo-peak-cards > [data-step]')?.getBoundingClientRect()
      const beside = !!cards && cards.right < innerWidth * 0.7
      return { sr, scale, max: beside ? cards.right : 0, min: Math.min(0, innerWidth - sr.width), anchor: beside ? (cards.right + innerWidth) / 2 : innerWidth / 2 }
    }
    const nearest = (shiftNow: number) => {
      const { scale, anchor } = geometry()
      let best: string | undefined
      let d = Infinity
      for (const id of peaks()) {
        const m = svg.querySelector<SVGGraphicsElement>(`#${CSS.escape(id)}`)?.transform.baseVal.consolidate()?.matrix
        if (!m) continue
        const dist = Math.abs(m.e * scale + shiftNow - anchor)
        if (dist < d) [best, d] = [id, dist]
      }
      return best
    }
    const interactive = 'a, button, input, select, textarea, label, summary, dialog, [role="button"], [popover]'
    const down = (e: PointerEvent) => {
      if (e.button > 0 || !e.isPrimary || (e.target as Element).closest?.(interactive)) return
      if (e.clientY < svg.getBoundingClientRect().top) return
      start = { x: e.clientX, y: e.clientY, shift: shift.current, id: e.pointerId }
    }
    const move = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return
      const dx = e.clientX - start.x
      if (!dragging.current) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - start.y)) return
        dragging.current = true
        cancelAnimationFrame(raf.current)
        raf.current = 0
        document.body.classList.add('is-pan-drag')
      }
      const { min, max } = geometry()
      shift.current = target.current = Math.min(max, Math.max(min, start.shift + dx))
      svg.style.transform = `translate3d(${shift.current.toFixed(2)}px, 0, 0)`
      const id = nearest(shift.current)
      if (id && id !== near) {
        near = id
        svg.parentElement!.querySelectorAll('.is-lit').forEach((n) => n.classList.remove('is-lit'))
        svg.querySelector(`#${CSS.escape(id)}`)?.classList.add('is-lit')
        svg.parentElement!.classList.add('has-lit')
        cb.current.onDragPeak?.(id)
      }
    }
    const up = () => {
      const was = dragging.current
      start = null
      if (!was) return
      dragging.current = false
      document.body.classList.remove('is-pan-drag')
      // Klik, który kończy przeciągnięcie, nie ma otwierać karty pod kursorem.
      const swallow = (ev: Event) => ev.stopPropagation()
      addEventListener('click', swallow, true)
      setTimeout(() => removeEventListener('click', swallow, true), 0)
      const id = nearest(shift.current)
      near = undefined
      if (id) cb.current.onDragEnd?.(id)
    }
    const noSelect = (e: Event) => dragging.current && e.preventDefault()
    document.addEventListener('pointerdown', down)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', up)
    document.addEventListener('selectstart', noSelect)
    return () => {
      document.removeEventListener('pointerdown', down)
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', up)
      document.removeEventListener('selectstart', noSelect)
      document.body.classList.remove('is-pan-drag')
      dragging.current = false
    }
  }, [pan, ready, active])

  useEffect(() => {
    let cancelled = false
    fetch(src)
      .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
      .then((text) => {
        if (cancelled || !host.current) return
        host.current.innerHTML = text.replace(/<metadata>[\s\S]*?<\/metadata>/, '')
        host.current.querySelector('svg')?.setAttribute('preserveAspectRatio', pan ? 'xMidYMax meet' : 'xMidYMid meet')
        setReady(true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [src, pan])

  useEffect(() => {
    const el = host.current
    const svg = el?.querySelector('svg')
    if (!ready || !el || !svg || dragging.current) return
    const find = (id?: string) => (id ? svg.querySelector<SVGGraphicsElement>(`#${CSS.escape(id)}`) : null)
    const lit = find(focus && (focus.t < 0.5 ? focus.a : focus.b))
    if (!lit?.classList.contains('is-lit')) {
      el.querySelectorAll('.is-lit').forEach((n) => n.classList.remove('is-lit'))
      lit?.classList.add('is-lit')
      el.classList.toggle('has-lit', !!lit)
    }
    if (!pan) return
    // Środek szczytu to punkt zaczepienia jego grupy (translate) w jednostkach rysunku, a nie obrys na ekranie:
    // obrys zmienia się przy wyróżnieniu (powiększony znacznik, pogrubiony napis, poświata), co trzęsło panoramą.
    const sr = svg.getBoundingClientRect()
    const scale = sr.width / (svg.viewBox.baseVal?.width || sr.width)
    const cx = (n: SVGGraphicsElement | null) => {
      const m = n?.transform.baseVal.consolidate()?.matrix
      return m ? m.e * scale : sr.width / 2
    }
    const [xa, xb] = [cx(find(focus?.a)), cx(find(focus?.b))]
    const x = xa + (xb - xa) * (focus?.t ?? 0)
    // Szczyt staje na środku wolnej części ekranu, obok kart domków, żeby karta nie zasłaniała swojego szczytu.
    // Przy skrajnych szczytach panorama może odsunąć się od lewej krawędzi aż do prawego brzegu kart.
    const cards = document.querySelector('.mo-peak-cards > [data-step]')?.getBoundingClientRect()
    const beside = !!cards && cards.right < innerWidth * 0.7
    const anchor = beside ? (cards.right + innerWidth) / 2 : innerWidth / 2
    target.current = Math.min(beside ? cards.right : 0, Math.max(innerWidth - sr.width, anchor - x))
    if (!motionAllowed()) {
      shift.current = target.current
      svg.style.transform = `translate3d(${shift.current}px, 0, 0)`
      return
    }
    // Przesunięcie dochodzi do celu płynnie w rytmie klatek (wygładzanie wykładnicze), zamiast restartować
    // przejście CSS przy każdym zdarzeniu przewijania.
    if (raf.current) return
    let last = performance.now()
    const step = (now: number) => {
      const k = 1 - Math.exp(-(now - last) / 140)
      last = now
      shift.current += (target.current - shift.current) * k
      if (Math.abs(target.current - shift.current) < 0.3) shift.current = target.current
      svg.style.transform = `translate3d(${shift.current.toFixed(2)}px, 0, 0)`
      raf.current = shift.current === target.current ? 0 : requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
  }, [focus, ready, pan])

  return <div ref={host} className="mo-stage__svg" data-pan={pan || undefined} />
}
