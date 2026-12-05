/**
 * Import treści roboczych z content/ (format wątku treści: pola {pl, en}, długi tekst w Markdown)
 * do panelu. Uruchomienie: pnpm seed (lokalnie) albo z PAYLOAD_REMOTE_BINDINGS=true na środowisku testowym.
 *
 * Źródłem prawdy jest panel (Michał, 10.11.2026): import tylko ZAKŁADA brakujące wpisy i niczego, co już jest w bazie,
 * nie nadpisuje, więc ręczne edycje w panelu zostają. Zmiany w istniejących treściach (przeniesienie sekcji,
 * poprawka tekstu) idą migracją na żywych danych (src/migrations), a nie ponownym importem plików.
 * Świadome nadpisanie z plików (np. odtworzenie środowiska testowego): IMPORT_OVERWRITE=all albo lista kolekcji
 * (units, attractions, offers, news, pages, settings) albo wpisów (pages:home, pages:rituals).
 */
import fs from 'node:fs'
import path from 'node:path'
import config from '@payload-config'
import { syncOffers } from '../lib/offers-sync'
import { convertMarkdownToLexical, editorConfigFactory } from '@payloadcms/richtext-lexical'
import { getPayload, type CollectionSlug, type Payload } from 'payload'

type L = { pl?: string; en?: string } | null | undefined
type Any = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const DIR = process.env.CONTENT_DIR ?? path.resolve(process.cwd(), 'content')
const LOCALES = ['pl', 'en'] as const
type Loc = (typeof LOCALES)[number]

const read = (file: string) => JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'))

// Import partiami: IMPORT_ONLY=attractions (albo np. units,offers) wgrywa nowe pliki z manifestu i tylko te kolekcje.
// „pages” to strony, opinie, dokumenty, aktualności i ustawienia; „news” same aktualności, „testimonials” same opinie, „documents” same dokumenty (regulamin, polityki), „regulamin” sam regulamin. Bez zmiennej import obejmuje wszystko.
const only = new Set((process.env.IMPORT_ONLY ?? '').split(',').map((k) => k.trim()).filter(Boolean))
// Co wolno nadpisać z plików; domyślnie nic (import tylko dopisuje brakujące wpisy).
const overwrite = new Set((process.env.IMPORT_OVERWRITE ?? '').split(',').map((k) => k.trim()).filter(Boolean))
const mayOverwrite = (collection: string, slug?: string) => overwrite.has('all') || overwrite.has(collection) || (!!slug && overwrite.has(`${collection}:${slug}`))
const want = (key: 'units' | 'attractions' | 'offers' | 'pages' | 'news' | 'testimonials' | 'documents') =>
  !only.size || only.has(key) || ((key === 'news' || key === 'testimonials' || key === 'documents') && only.has('pages'))

async function main() {
  const payload = await getPayload({ config })
  const editorConfig = await editorConfigFactory.default({ config: payload.config })
  const md = (text?: string | null) => (text ? convertMarkdownToLexical({ editorConfig, markdown: text }) : null)

  // content/media/manifest.json: prawdziwe zdjęcia (*_foto, placeholder: false, alt PL/EN z manifestu)
  // stoją przed CGI, więc byPrefix wybiera je pierwsze. CGI zawsze isPlaceholder = true.
  // Plik o tej samej nazwie nie jest wgrywany drugi raz.
  const media = new Map<string, number | string>()
  const manifestPath = path.join(DIR, 'media', 'manifest.json')
  for (const item of fs.existsSync(manifestPath) ? (JSON.parse(fs.readFileSync(manifestPath, 'utf8')).items as Any[]) : []) {
    const filename: string = item.file
    const stem = filename.replace(/\.[^.]+$/, '')
    const describe = stem.replace(/^[A-Z]+\d+_/, '').replace(/_(\d+x\d+_)?cgi$/, '').replace(/[_-]+/g, ' ')
    const found = await payload.find({ collection: 'media', where: { filename: { equals: filename } }, limit: 1, depth: 0 })
    let id = found.docs[0]?.id
    // „series” w manifeście zastępuje reguły z nazwy pliku, np. taras i balkon z serii wnętrz idą do pory roku ze zdjęcia
    // (Michał, 26.10.2026); sauna i bania (także z serii wnętrz i zimy) trafiają do „Sauna i bania”
    const ritual = /^B\d/.test(stem) || (!/^A_/.test(stem) && /sauna|bani|balia/.test(stem))
    const series = (item.series as string[] | undefined) ?? [
      /_lato_/.test(stem) ? 'summer' : /^[KT]/.test(stem) ? 'winter' : null,
      /_noc_|gwiazdy/.test(stem) ? 'night' : null,
      /^[VW]\d/.test(stem) && !ritual ? 'interiors' : null,
      ritual ? 'rituals' : null,
      /^A_/.test(stem) ? 'surroundings' : null,
    ].filter(Boolean)
    if (!id) {
      const real = item.placeholder === false
      id = (
        await payload.create({
          collection: 'media',
          locale: 'pl',
          filePath: path.join(DIR, 'media', filename),
          data: real
            ? { alt: item.alt.pl, isPlaceholder: false, series, caption: item.credit?.pl, rights: item.rights }
            : { alt: `Wizualizacja tymczasowa: ${describe}`, isPlaceholder: true, series, caption: item.note },
        } as never) as Any
      ).id
      await payload.update({ collection: 'media', id, locale: 'en', data: { alt: real ? item.alt.en : `Temporary visualisation: ${describe}`, ...(real && item.credit ? { caption: item.credit.en } : {}) } })
    } else if (series.some((x) => !found.docs[0]?.series?.includes(x as never))) {
      // plik wgrany przed dodaniem serii (albo przed nową regułą): dopisujemy brakujące serie, nie usuwając tych z panelu.
      // Przy tej jednorazowej zmianie zdejmujemy „Wnętrza” ze zdjęć, które reguły z niej wyjęły; dodane później w panelu zostają.
      const existing = (found.docs[0]?.series ?? []) as string[]
      // Pora roku podana w manifeście też zdejmuje tę z nazwy pliku, np. letni zmierzch K4 i punkt widokowy K8 z Zimy (Michał, 28.10.2026).
      const season = (x: string) => x === 'winter' || x === 'summer'
      const kept = existing.filter(
        (x) => (x !== 'interiors' || !/^[VW]\d/.test(stem) || series.includes(x)) && (!item.series || !season(x) || series.includes(x)),
      )
      await payload.update({ collection: 'media', id, locale: 'pl', data: { series: [...new Set([...kept, ...series])] } as never })
    }
    if (id && found.docs[0] && item.rights && found.docs[0].rights !== item.rights) {
      // zgoda obiektu przyszła po wgraniu pliku: manifest zmienia prawa i podpis bez ponownego wgrywania
      await payload.update({ collection: 'media', id, locale: 'pl', data: { rights: item.rights, caption: item.credit?.pl } })
      if (item.credit?.en) await payload.update({ collection: 'media', id, locale: 'en', data: { caption: item.credit.en } })
    }
    media.set(filename, id)
  }
  /** Id zdjęcia (webp) albo filmu (mp4) po początku nazwy pliku, np. img('V1_'), video('K2_hero_osada_swit_16x9'). */
  const byPrefix = (prefix: string, ext: string) => {
    const key = [...media.keys()].find((k) => k.startsWith(prefix) && k.endsWith(ext))
    return key ? media.get(key) : undefined
  }
  const img = (prefix: string) => byPrefix(prefix, '.webp')
  const video = (prefix: string) => byPrefix(prefix, '.mp4')
  if (media.size) payload.logger.info(`media: ${media.size} plików`)

  /** Zapis wpisu w obu językach: najpierw PL (tworzy), potem EN (uzupełnia tłumaczenia). */
  async function upsert(collection: CollectionSlug, slug: string, build: (l: Loc) => Any, keep: string[] = []) {
    const existing = await payload.find({ collection, where: { slug: { equals: slug } }, limit: 1, depth: 0, draft: true })
    let id = existing.docs[0]?.id
    if (id && !mayOverwrite(collection, slug)) {
      payload.logger.info(`${collection}: ${slug} już jest w panelu, pomijam (nadpisanie: IMPORT_OVERWRITE=${collection}:${slug})`)
      return
    }
    for (const locale of LOCALES) {
      let data = { _status: 'published', ...build(locale), slug } as Any
      if (id) {
        // bloki i listy są wspólne dla języków: bez ich id zapis EN utworzyłby nowe wiersze i skasował teksty PL
        const current = await payload.findByID({ collection, id, locale: 'pl', depth: 0, draft: true } as never)
        data = withIds(data, current)
        // pola ustawiane w panelu (np. kolejność domów) import tylko zakłada, nie nadpisuje
        for (const key of keep) delete data[key]
        await payload.update({ collection, id, locale, data, draft: false } as never)
      } else id = ((await payload.create({ collection, locale, data, draft: false } as never)) as Any).id
    }
    payload.logger.info(`${collection}: ${slug}`)
  }

  const peaks: Any[] = read('peaks.json')
  const units: Any[] = read('units.json')
  // własne zdjęcia domków z sesji (Łomnica, Lodowy, Wołoszyn); pozostałe domy mają kadr domu i wspólne wnętrza
  const unitPhotos: Record<string, { hero: string; gallery: string[]; na_zywo?: string }> = fs.existsSync(path.join(DIR, 'unit-photos.json')) ? read('unit-photos.json') : {}
  for (const u of want('units') ? units : []) {
    const peak = peaks.find((p) => p.slug === u.peak) ?? {}
    const slug = u.icecoldres_code || u.peak
    const vShot = ['hawran', 'gerlach', 'swinica', 'woloszyn', 'lomnica', 'lodowy', 'czerwone-wierchy', 'kominiarski-wierch', 'giewont', 'ciemniak'].indexOf(slug) + 1
    await upsert('units', slug, (l) => ({
      hero: unitPhotos[slug] ? media.get(unitPhotos[slug].hero) : vShot ? img(`V${vShot}_`) : undefined,
      // seria zdjęć: własna sesja domku albo kadr domu i wspólne wnętrza (domy są urządzone podobnie)
      gallery: (unitPhotos[slug]
        ? [unitPhotos[slug].hero, ...unitPhotos[slug].gallery].map((f) => media.get(f))
        : [vShot ? img(`V${vShot}_`) : undefined, ...['W1_', 'W2_', 'W3_', 'W5_', 'W6_', 'W7_'].map(img)]
      ).filter(Boolean),
      name: u.name?.[l] ?? peak.name?.[l],
      kind: u.kind === 'apartment' ? 'apartment' : 'house',
      status: u.status === 'coming_soon' ? 'comingSoon' : 'bookable',
      order: u.sort ?? 0,
      icecoldresCode: u.icecoldres_code,
      tagline: u.lead?.[l],
      story: md(u.story?.[l]),
      peak: { name: peak.name?.[l], nameCases: peak.name_cases_pl, elevation: peak.elevation_m, range: peak.range?.[l], story: md(peak.story?.[l]) },
      area: u.facts?.area_m2,
      bedrooms: u.facts?.bedrooms,
      maxGuests: u.facts?.max_guests,
      bathrooms: u.facts?.bathrooms,
      separateWc: !!u.facts?.separate_wc,
      ensuiteUpstairs: !!u.facts?.ensuite_upstairs,
      beds: u.beds?.[l],
      livingRoom: u.facts?.living_room === 'upper' || u.facts?.living_room === 'first' ? 'upper' : u.facts?.living_room ? 'ground' : undefined,
      seo: { title: u.seo?.title?.[l], description: u.seo?.description?.[l] },
    }), ['order'])
  }

  // Zdjęcia domków na żywo: IMPORT_ONLY=unit-photos (tylko jawnie, nie w pełnym imporcie). Ustawia wyłącznie hero albo hero i galerię
  // wg pola „na_zywo” w unit-photos.json; teksty i pozostałe pola domków z panelu zostają bez zmian.
  if (only.has('unit-photos')) {
    for (const [slug, p] of Object.entries(unitPhotos) as [string, Any][]) {
      const found = await payload.find({ collection: 'units', where: { slug: { equals: slug } }, limit: 1, depth: 0, draft: true })
      const id = found.docs[0]?.id
      if (!id) {
        payload.logger.warn(`units: ${slug} nie ma w panelu, pomijam zdjęcia`)
        continue
      }
      const hero = media.get(p.hero)
      if (!hero) throw new Error(`units: brak zdjęcia głównego ${p.hero} w manifeście`)
      const data: Any = { hero }
      if (p.na_zywo === 'hero+gallery') {
        const gallery = [p.hero, ...p.gallery].map((f: string) => media.get(f))
        if (gallery.some((g) => !g)) throw new Error(`units: ${slug}: brak pliku z galerii w manifeście`)
        data.gallery = gallery
      }
      await payload.update({ collection: 'units', id, data, draft: false } as never)
      payload.logger.info(`units: ${slug}: ${p.na_zywo === 'hero+gallery' ? 'zdjęcie główne i galeria' : 'zdjęcie główne'}`)
    }
  }

  // Zdjęcia atrakcji na żywo: IMPORT_ONLY=attraction-photos (tylko jawnie, nie w pełnym imporcie). Dla atrakcji z polem
  // „zdjecia_na_zywo” w attractions.json ustawia wyłącznie zdjęcie główne i galerię; teksty i pozostałe pola z panelu zostają.
  // „attraction-photos:slug” (np. attraction-photos:jurgow-ski) ogranicza to do jednej atrakcji, żeby nie ruszać zdjęć zmienionych w panelu.
  const photoSlugs = [...only].filter((k) => k.startsWith('attraction-photos:')).map((k) => k.slice('attraction-photos:'.length))
  if (only.has('attraction-photos') || photoSlugs.length) {
    for (const a of read('attractions.json') as Any[]) {
      if (!a.zdjecia_na_zywo) continue
      if (photoSlugs.length && !photoSlugs.includes(a.slug)) continue
      const found = await payload.find({ collection: 'attractions', where: { slug: { equals: a.slug } }, limit: 1, depth: 0, draft: true })
      const id = found.docs[0]?.id
      if (!id) {
        payload.logger.warn(`attractions: ${a.slug} nie ma w panelu, pomijam zdjęcia`)
        continue
      }
      const files: string[] = [a.image, ...(a.gallery ?? [])]
      const ids = files.map((f) => media.get(f))
      if (ids.some((x) => !x)) throw new Error(`attractions: ${a.slug}: brak pliku ze zdjęć w manifeście`)
      await payload.update({ collection: 'attractions', id, data: { image: ids[0], gallery: ids.slice(1) }, draft: false } as never)
      payload.logger.info(`attractions: ${a.slug}: zdjęcie główne i galeria (${ids.length})`)
    }
  }

  // Atrakcje: ta sama lista dla sekcji na głównej (featured, krótki opis "summary") i strony Okolica
  // (opis rozszerzony "body", zdjęcia "image" i "gallery" jako nazwy plików z content/media, z podpisem licencji w manifeście).
  // "retired": true zdejmuje wpis ze strony (szkic), np. dawne zbiorcze „Termy”, zastąpione konkretnymi obiektami.
  for (const a of want('attractions') ? (read('attractions.json') as Any[]) : []) {
    await upsert('attractions', a.slug, (l) => ({
      name: a.name?.[l],
      seasons: a.season,
      category: a.category,
      description: md(a.body?.[l]),
      summary: a.summary?.[l],
      place: a.place?.[l],
      url: a.url,
      lat: a.lat,
      lng: a.lng,
      image: a.image ? media.get(a.image) : undefined,
      gallery: (a.gallery ?? []).map((f: string) => media.get(f)).filter(Boolean),
      distanceKm: a.distance_km,
      driveMinutes: a.drive_min,
      mapId: a.map_svg_id ?? null,
      featured: !!a.featured,
      ...(a.retired ? { _status: 'draft' } : {}),
    }))
  }

  // oferty to promocje z IceColdRes (Michał, 10.11.2026): lista w panelu pochodzi z synchronizacji, nie z pliku
  if (want('offers')) {
    const api = process.env.ICECOLDRES_API_URL ?? 'https://icecoldres.audiowizard.pl'
    let promotions: { id: string; name?: string; badge?: string }[] = []
    try {
      const r = await fetch(`${api}/api/public/${process.env.ICECOLDRES_SLUG ?? 'booking'}/promotions`)
      if (r.ok) promotions = ((await r.json()) as { promotions: typeof promotions }).promotions
    } catch {
      promotions = []
    }
    const res = await syncOffers(payload, promotions)
    console.log(res ? `oferty: dodano ${res.created}, usunięto ${res.removed}` : 'oferty: IceColdRes nie odpowiada, bez zmian')
  }

  // Aktualności: opublikowane. Wcześniej import zapisywał je jako szkice z publikacją 11.01.2027 i każdy import chował
  // wpisy opublikowane w panelu (Michał, 26.10.2026: mają być widoczne na stronie testowej). Data z news.json, ale nie
  // z przyszłości (lista i mapa strony pomijają przyszłe daty); datę z przeszłości ustawioną w panelu import zostawia.
  const today = new Date().toISOString().slice(0, 10)
  const covers: Record<string, string> = { 'apartamenty-wiosna-2027': 'V7_', 'ferie-2027': 'K9_', 'domek-na-narty-bialka-bukowina': 'K12_', 'ferie-w-tatrach-domek-z-sauna': 'W1_salon_kominek_3x2_foto', 'boze-narodzenie-i-sylwester-w-gorach': 'N2_', 'domki-gliczarow-gorny-kolo-zakopanego': 'S18_' }
  for (const n of want('news') && fs.existsSync(path.join(DIR, 'news.json')) ? (read('news.json') as Any[]) : []) {
    const found = await payload.find({ collection: 'news', where: { slug: { equals: n.slug } }, limit: 1, depth: 0, draft: true })
    const saved = found.docs[0]?.publishedAt
    const cover = img(covers[n.slug] ?? 'K2_hero_osada_swit_16x9')
    await upsert(
      'news',
      n.slug,
      (l) => ({ title: n.title?.[l], publishedAt: n.publish < today ? n.publish : today, cover, excerpt: n.body?.[l]?.split('\n')[0], content: md(n.body?.[l]) }),
      saved && saved.slice(0, 10) <= today ? ['publishedAt'] : [],
    )
  }

  // prawdziwe opinie z Google i Booking (bez slugów: rozpoznajemy po autorze)
  for (const t of want('testimonials') && fs.existsSync(path.join(DIR, 'testimonials.json')) ? (read('testimonials.json') as Any[]) : []) {
    const found = await payload.find({ collection: 'testimonials', where: { author: { equals: t.author } }, limit: 1, depth: 0 })
    // opinie pobrane automatycznie (z externalId) mają dosłowny tekst ze źródła, import ich nie nadpisuje
    if (found.docs[0]?.externalId) continue
    // opinia już w panelu: jej treść zostaje (zmiany tylko w panelu)
    if (found.docs[0] && !mayOverwrite('testimonials')) continue
    let id = found.docs[0]?.id
    for (const locale of LOCALES) {
      const data = { quote: t.quote?.[locale], author: t.author, source: t.source, rating: t.rating ?? undefined, date: t.date ? `${t.date}-01`.slice(0, 10) : undefined }
      if (id) await payload.update({ collection: 'testimonials', id, locale, data })
      else id = (await payload.create({ collection: 'testimonials', locale, data })).id
    }
    payload.logger.info(`testimonials: ${t.author}`)
  }

  // Regulamin, polityka prywatności i cookies (wspólne z silnikiem IceColdRes); SEO z seo-pages.json poniżej ma pierwszeństwo
  // IMPORT_ONLY=regulamin wgrywa tylko regulamin (bez polityki prywatności i cookies)
  const documents = (read('documents.json') as Any[]).filter((d) => want('documents') || (only.has('regulamin') && d.slug === 'regulamin'))
  for (const d of documents) {
    await upsert('pages', d.slug, (l) => ({
      title: d.title?.[l],
      kind: 'document',
      intro: d.intro?.[l],
      layout: [{ blockType: 'richText', body: md(d.body?.[l]) }],
      seo: { title: d.seo?.title?.[l], description: d.seo?.description?.[l] },
    }))
  }

  if (!want('pages')) {
    payload.logger.info(`Import częściowy zakończony (${[...only].join(', ')})`)
    process.exit(0)
  }

  // strona główna: bloki w kolejności szkieletu
  const home = read('pages/home.json')
  const homeBlock = (b: Any, l: Loc): Any | null => {
    const base = { eyebrow: b.eyebrow?.[l], heading: b.heading?.[l] }
    switch (b.type) {
      case 'hero':
        return { blockType: 'hero', headline: b.headline?.[l], subline: b.sub?.[l], showBookingBar: true, image: img('K12_'), video: video('K2_hero_osada_swit_16x9'), videoPortrait: video('K2_hero_osada_swit_9x16'), variants: [{ pora: 'noc', image: img('K2_hero_osada_noc_16x9'), video: video('K2_hero_osada_noc_16x9') }, { sezon: 'lato', image: img('K14_'), video: video('K14_') }] }
      case 'intro':
        return { blockType: 'intro', ...base, body: md(b.body?.[l]), stats: b.stats?.map((s: Any) => ({ value: s.value, label: s.label?.[l] })) }
      case 'peak_panorama':
        return { blockType: 'peaksPanorama', ...base, body: md(b.body?.[l]), showMap: true, image: null, map: null } // ilustracje G2 i G1 z interakcją; zdjęcie i mapa z panelu tylko jako nadpisanie
      case 'day_story':
        return { blockType: 'dayInSettlement', ...base, scenes: b.scenes?.map((s: Any, i: number) => ({ time: s.key, title: s.title?.[l], text: s.winter?.[l], summerText: s.summer?.[l], image: img(['T1_', 'K2_hero_osada_swit_16x9', 'K4_', 'T3_'][i]) })) }
      case 'house_inside':
        return { blockType: 'houseInside', ...base, body: md(b.body?.[l]), rooms: b.rooms?.map((r: Any, i: number) => ({ title: r.title?.[l], text: r.body?.[l], image: img(['W1_', 'W2_', 'W3_', 'W5_'][i] ?? 'W') })) }
      case 'rituals_teaser':
        // zapowiedź na stronie głównej: tekst ze zdjęciem bani (pełne kroki i ceny są na stronie Sauna i bania)
        return { blockType: 'story', ...base, body: md(b.body?.[l]), image: img('B1_bania_alpenglow'), imagePosition: 'start' }
      case 'seasons':
        return { blockType: 'seasons', ...base, winter: { text: b.winter?.[l], image: img('K2_hero_osada_swit_16x9') }, spring: { text: b.spring?.[l] }, summer: { text: b.summer?.[l], image: img('K2_hero_osada_lato') }, autumn: { text: b.autumn?.[l] } }
      case 'surroundings':
        return { blockType: 'surroundings', ...base, body: md(b.body?.[l]), limit: b.featured_attractions ?? 6 }
      case 'nature':
        return { blockType: 'story', ...base, body: md(b.body?.[l]), image: img('K3_'), imagePosition: 'end' }
      case 'testimonials':
        return { blockType: 'testimonials', ...base, eyebrow: b.rating_line?.[l] ?? null }
      case 'offers_news':
        return { blockType: 'offersNews', ...base }
      case 'booking_invite':
        return { blockType: 'bookingInvite', ...base, body: md(b.body?.[l]) }
      default:
        payload.logger.warn(`pominięty blok ${b.type}`)
        return null
    }
  }
  // scena w tle i warianty tekstu (koncepcja po M1): w home.json opcjonalnie
  // "scene": [{ "pora": "noc", "sezon": "zima", "image": "K2_…", "video": "K2_…" }] (prefiksy nazw plików) i
  // "variants": [{ "pora": "noc", "sezon": "lato", "heading": {pl,en}, "text": {pl,en} }]
  const withScene = (b: Any, block: Any | null, l: Loc): Any | null => {
    if (!block) return null
    const scene = (b.scene ?? []).map((r: Any) => ({ pora: r.pora, sezon: r.sezon, image: r.image ? img(r.image) : undefined, video: r.video ? video(r.video) : undefined, videoPortrait: r.videoPortrait ? video(r.videoPortrait) : undefined }))
    const textVariants = (b.variants ?? []).map((v: Any) => ({ pora: v.pora, sezon: v.sezon, heading: v.heading?.[l], text: v.text?.[l] }))
    return { ...block, ...(scene.length ? { scene } : {}), ...(textVariants.length ? { textVariants } : {}) }
  }
  await upsertPage(payload, upsert, 'home', () => ({ pl: 'Strona główna', en: 'Home' }), (l) => home.blocks.map((b: Any) => withScene(b, homeBlock(b, l), l)).filter(Boolean))

  // słowniczek gwary: słowo, znaczenie i gdzie się z nim spotkacie (na dole strony Osada)
  const slowniczekBlock = (s: Any, l: Loc): Any => ({
    blockType: 'story', anchor: 'goralszczyzna-slowniczek', heading: s.heading?.[l],
    body: md([s.lead?.[l], s.words?.map((w: Any) => `- **${w.word}** (${w.meaning?.[l]}). ${w.context?.[l]}`).join('\n')].filter(Boolean).join('\n\n')),
    image: s.image ? img(s.image) : undefined, imagePosition: 'start',
  })

  // „Góralszczyzna dziś” (strona Sauna i bania): wstęp, potem każdy temat osobno, na przemian zdjęcie i tekst; zdjęcie po id tematu (O_<id>_…)
  // ma podpis autora i licencji z manifestu (CC BY / BY-SA wymaga widocznego podpisu)
  const goralszczyznaBlocks = (s: Any, l: Loc): Any[] => [
    { blockType: 'story', anchor: s.id, heading: s.heading?.[l], body: md(s.lead?.[l]), image: s.image ? img(s.image) : undefined, imagePosition: 'end' },
    ...s.items.map((it: Any, j: number) => ({
      blockType: 'story', anchor: `${s.id}-${it.id}`, heading: it.heading?.[l],
      body: md([it.word ? `*${it.word}*: ${it.translation?.[l]}` : null, it.body?.[l]].filter(Boolean).join('\n\n')),
      image: it.id ? img(`O_${it.id}_`) : undefined, imagePosition: j % 2 ? 'end' : 'start',
    })),
  ]

  // Sauna i bania (Rytuały): narracja Ciepło, Mróz, Para, Cisza, potem Góralszczyzna dziś; ceny są w tekstach Sauny i Bani na Osadzie
  const rytualy = read('pages/rytualy.json')
  await upsertPage(payload, upsert, 'rituals', () => rytualy.title, (l) => [
    { blockType: 'rituals', anchor: 'opowiesc', heading: { pl: 'Jak kończy się dzień w osadzie', en: 'How a day here ends' }[l], steps: rytualy.stages?.map((st: Any, j: number) => ({ word: st.word?.[l], text: st.body?.[l], image: img(['W21_sauna_domek', 'K21_balia_zima', 'B1_bania_alpenglow', 'B5_'][j] ?? 'B') })), showPrices: false },
    ...goralszczyznaBlocks(rytualy.goralszczyzna, l),
  ], undefined, true) // tytuł „Sauna i bania” nie wisi nad narracją (Michał, 10.11.2026)

  const osada = read('pages/osada.json')
  await upsertPage(payload, upsert, 'settlement', () => osada.title, (l) =>
    osada.sections.flatMap((s: Any, i: number): Any => {
      // sekcje wyłączone ("enabled": false) zostają w pliku z treścią, ale nie trafiają na stronę; wyjątek: gospodarze (puste miejsce do uzupełnienia w panelu)
      if (s.enabled === false && s.id !== 'gospodarze') return []
      // blok Sauna i bania (wstęp, karty Sauna i Bania z cenami, zasady); same prawdziwe zdjęcia, bez wygenerowanych ludzi (wg Michała)
      if (s.id === 'sauna-i-bania') {
        return [
          { blockType: 'richText', anchor: s.id, heading: s.heading?.[l], body: md(s.lead?.[l]) },
          { blockType: 'story', heading: s.sauna?.title?.[l], body: md(s.sauna?.body?.[l]), image: img('W51_sauna_lawy'), imagePosition: 'end' },
          { blockType: 'story', heading: s.bania?.title?.[l], body: md(s.bania?.body?.[l]), image: img('B1_bania_lato'), imagePosition: 'start' },
          { blockType: 'richText', body: md(s.rules?.[l]) },
        ]
      }
      if (s.id === 'slowniczek') return slowniczekBlock(s, l)
      // miejsce na gospodarzy: redakcja dopisze osoby w panelu, do tego czasu sekcja jest ukryta
      if (s.id === 'gospodarze') {
        return { blockType: 'hosts', anchor: s.id, heading: s.heading?.[l], intro: s.personal_note?.[l] ?? undefined, people: (s.hosts ?? []).filter((h: Any) => h.name).map((h: Any) => ({ name: h.name, role: h.role?.[l], text: h.bio?.[l] })) }
      }
      const items = (s.items ?? []).map((it: Any) => `### ${it.heading?.[l]}\n\n*${it.word}*: ${it.translation?.[l]}\n\n${it.body?.[l]}`)
      const text = [s.lead?.[l], s.body?.[l], ...items, s.signature?.[l] ? `*${s.signature[l]}*` : null].filter(Boolean).join('\n\n')
      return { blockType: 'story', anchor: s.id, heading: s.heading?.[l], body: md(text), image: s.image ? img(s.image) : undefined, imagePosition: i % 2 ? 'start' : 'end' }
    }),
  )

  const guide = read('pages/przewodnik.json')
  await upsertPage(payload, upsert, 'guide', () => guide.title, (l) => [{ blockType: 'faq', items: guide.faq.map((f: Any) => ({ question: f.q?.[l], answer: md(f.a?.[l]) })) }])

  const kontakt = read('pages/kontakt.json')
  await upsertPage(payload, upsert, 'contact', () => kontakt.title, () => [], (l) => kontakt.lead?.[l])

  // SEO podstron (content/seo-pages.json: klucze wątku treści → adresy stron w panelu)
  const seoPages: Any = read('seo-pages.json')
  const seoKeys: Record<string, string> = { home: 'home', domy: 'houses', rytualy: 'rituals', osada: 'settlement', okolica: 'surroundings', oferty: 'offers', aktualnosci: 'news', galeria: 'gallery', kontakt: 'contact', przewodnik: 'guide', regulamin: 'regulamin', prywatnosc: 'prywatnosc' }
  const navTitles: Record<string, L> = { houses: { pl: 'Domki i apartamenty', en: 'Houses & Apartments' }, surroundings: { pl: 'Okolica', en: 'Surroundings' }, offers: { pl: 'Oferty', en: 'Offers' }, news: { pl: 'Aktualności', en: 'News' }, gallery: { pl: 'Galeria', en: 'Gallery' }, regulamin: { pl: 'Regulamin', en: 'Terms' }, prywatnosc: { pl: 'Polityka prywatności', en: 'Privacy policy' } }
  for (const [key, entry] of Object.entries(seoPages) as [string, Any][]) {
    const slug = seoKeys[key]
    if (!slug) continue
    const found = await payload.find({ collection: 'pages', where: { slug: { equals: slug } }, limit: 1, depth: 0, draft: true })
    let id = found.docs[0]?.id
    const created = !id
    if (!created && !mayOverwrite('pages', slug)) {
      payload.logger.info(`seo: ${slug} już jest w panelu, pomijam`)
      continue
    }
    const kind = slug === 'regulamin' || slug === 'prywatnosc' ? 'document' : 'section'
    for (const locale of LOCALES) {
      const seo = { title: entry.title?.[locale], description: entry.description?.[locale] }
      // nowa strona potrzebuje tytułu w każdym języku (pole wymagane i tłumaczone)
      const title = created ? { title: navTitles[slug]?.[locale] ?? slug } : {}
      if (id) await payload.update({ collection: 'pages', id, locale, data: { ...title, seo }, draft: false } as never)
      else id = ((await payload.create({ collection: 'pages', locale, data: { slug, kind, title: navTitles[slug]?.[locale] ?? slug, seo, _status: 'published' }, draft: false } as never)) as Any).id
    }
    payload.logger.info(`seo: ${slug}`)
  }

  const s = read('settings.json')
  // ustawienia: import wypełnia je tylko wtedy, gdy nikt jeszcze niczego w nich nie zapisał
  const current = (await payload.findGlobal({ slug: 'settings', depth: 0 }).catch(() => ({}))) as Any
  const settingsExist = !!(current.phone || current.email || current.address)
  for (const locale of settingsExist && !mayOverwrite('settings') ? [] : LOCALES) {
    await payload.updateGlobal({
      slug: 'settings',
      locale,
      data: {
        phone: s.contact?.phone,
        email: s.contact?.email,
        address: s.contact?.address,
        social: Object.entries(s.social ?? {}).map(([label, url]) => ({ label, url: String(url) })),
        priceSlogan: s.booking_bar?.best_rate?.[locale],
        // import służy środowisku testowemu: testujemy integrację z IceColdRes (produkcja: decyzja Michała w grudniu)
        bookingEngine: 'icecoldres',
        icecoldresUrl: 'https://booking.matygowaosada.pl',
        seoTitle: s.seo_default?.title?.[locale],
        seoDescription: s.seo_default?.description?.[locale],
      },
    })
  }
  payload.logger.info('Import treści zakończony')
  process.exit(0)
}

/** Przepisuje id wierszy list i bloków z zapisanego wpisu (po pozycji), żeby zapis drugiego języka ich nie podmienił. */
function withIds(data: unknown, current: unknown): Any {
  if (Array.isArray(data)) return data.map((item, i) => withIds(item, Array.isArray(current) ? current[i] : undefined))
  if (data && typeof data === 'object' && !('root' in data)) {
    const cur = (current && typeof current === 'object' ? current : {}) as Any
    const out: Any = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, withIds(v, cur[k])]))
    if (cur.id && !('id' in out) && 'blockType' in out === 'blockType' in cur) out.id = cur.id
    return out
  }
  return data as Any
}

async function upsertPage(
  _payload: Payload,
  upsert: (c: CollectionSlug, slug: string, build: (l: Loc) => Any) => Promise<void>,
  slug: string,
  title: () => L,
  layout: (l: Loc) => Any[],
  intro?: (l: Loc) => string | undefined,
  hideTitle = false,
) {
  await upsert('pages', slug, (l) => ({ title: title()?.[l] ?? slug, kind: 'section', hideTitle, intro: intro?.(l), layout: layout(l) }))
}

// `payload run` kończy proces po załadowaniu modułu, więc czekamy na import na najwyższym poziomie
await main().catch((err) => {
  console.error(err)
  process.exit(1)
})
