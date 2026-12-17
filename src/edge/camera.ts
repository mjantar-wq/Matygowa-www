// Podgląd z kamery Osady: odbiór ostatniej klatki z Home Assistanta i jej wydawanie stronie.
// W sieci Osady nie ma otwartych portów: Home Assistant co minutę WYSYŁA klatkę (PUT /kamera/upload), strona tylko ją pokazuje.
// Przechowujemy wyłącznie ostatnią klatkę każdej wersji (nadpisywana, bez archiwum): to widok na stronę, nie monitoring.
// Obsługa jest w Workerze przed OpenNext (worker.ts), więc nie budzi Next ani Payloada.

export const CAMERA_UPLOAD_PATH = '/kamera/upload'
/** Dwie wersje ostatniej klatki: 2560 px (najwyższa jakość) i 1280 px (telefony). Wgrywanie bez ?size= to wersja 2560. */
export const CAMERA_SIZES = ['2560', '1280'] as const
export type CameraSize = (typeof CAMERA_SIZES)[number]
export const CAMERA_IMAGE_PATHS: Record<string, CameraSize> = { '/kamera.jpg': '2560', '/kamera-1280.jpg': '1280' }
export const cameraKey = (size: CameraSize) => (size === '2560' ? 'kamera/ostatni.jpg' : 'kamera/ostatni-1280.jpg')
/** Klatka starsza niż tyle sekund jest „nieaktualna” (X-Image-Stale: 1), strona pokazuje wtedy zastępcze zdjęcie. */
export const STALE_AFTER_S = 15 * 60
export const MIN_BYTES = 1024
export const MAX_BYTES = 4 * 1024 * 1024

type Env = CloudflareEnv & { UPLOAD_TOKEN?: string }

const text = (body: string, status: number, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...extra } })

/** Porównanie w stałym czasie (skróty SHA-256 mają stałą długość, więc długość tokenu nie wycieka). */
export async function tokenMatches(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(given)), crypto.subtle.digest('SHA-256', enc.encode(expected))])
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

async function upload(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'PUT') return text('method not allowed', 405, { allow: 'PUT' })
  const expected = env.UPLOAD_TOKEN
  // bez skonfigurowanego sekretu nikt nie wgra klatki (token musi mieć min. 32 znaki)
  if (!expected || expected.length < 32) return text('forbidden', 403)
  const bearer = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''
  if (!bearer || !(await tokenMatches(bearer, expected))) return text('forbidden', 403)
  if ((request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() !== 'image/jpeg') return text('unsupported media type', 415)
  const declared = Number(request.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > MAX_BYTES) return text('bad size', 400)
  // inne wartości size niż 2560 i 1280 → 400; brak parametru to 2560 (zgodność z pierwszą wersją wysyłki)
  const size = new URL(request.url).searchParams.get('size') ?? '2560'
  if (!(CAMERA_SIZES as readonly string[]).includes(size)) return text('bad size', 400)
  const body = await request.arrayBuffer()
  if (body.byteLength < MIN_BYTES || body.byteLength > MAX_BYTES) return text('bad size', 400)
  // JPEG zaczyna się od FF D8 FF: odrzucamy cokolwiek innego pod nagłówkiem image/jpeg
  const head = new Uint8Array(body, 0, 3)
  if (head[0] !== 0xff || head[1] !== 0xd8 || head[2] !== 0xff) return text('unsupported media type', 415)
  await env.R2.put(cameraKey(size as CameraSize), body, { httpMetadata: { contentType: 'image/jpeg' }, customMetadata: { receivedAt: String(Date.now()) } })
  return text('ok', 200)
}

async function image(request: Request, env: Env, now: number, size: CameraSize): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return text('method not allowed', 405, { allow: 'GET, HEAD' })
  const obj = await env.R2.get(cameraKey(size))
  if (!obj) return text('not found', 404, { 'access-control-allow-origin': '*' })
  const receivedAt = Number(obj.customMetadata?.receivedAt) || obj.uploaded.getTime()
  const age = Math.max(0, Math.round((now - receivedAt) / 1000))
  const headers = new Headers({
    'content-type': 'image/jpeg',
    'cache-control': 'public, max-age=30',
    'last-modified': new Date(receivedAt).toUTCString(),
    'x-image-age': String(age),
    'access-control-allow-origin': '*',
    'access-control-expose-headers': 'X-Image-Age, X-Image-Stale, Last-Modified',
    'x-content-type-options': 'nosniff',
  })
  if (age > STALE_AFTER_S) headers.set('x-image-stale', '1')
  headers.set('content-length', String(obj.size))
  return new Response(request.method === 'HEAD' ? null : obj.body, { headers })
}

/** null: to nie jest adres kamery. `now` do podmiany w testach (klatka starsza niż 15 min). */
export async function handleCamera(request: Request, env: Env, now = Date.now()): Promise<Response | null> {
  const { pathname } = new URL(request.url)
  if (pathname === CAMERA_UPLOAD_PATH) return upload(request, env)
  if (pathname in CAMERA_IMAGE_PATHS) return image(request, env, now, CAMERA_IMAGE_PATHS[pathname])
  return null
}
