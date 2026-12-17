import { describe, expect, it } from 'vitest'
import { handleCamera, MAX_BYTES, STALE_AFTER_S } from '@/edge/camera'

const TOKEN = 'a'.repeat(40)

/** Minimalny R2 w pamięci: wystarczy put/get jednego klucza. */
function fakeEnv(token: string | undefined = TOKEN) {
  const store = new Map<string, { body: ArrayBuffer; customMetadata?: Record<string, string>; uploaded: Date }>()
  const R2 = {
    put: async (key: string, body: ArrayBuffer, opts?: { customMetadata?: Record<string, string> }) => {
      store.set(key, { body, customMetadata: opts?.customMetadata, uploaded: new Date() })
    },
    get: async (key: string) => {
      const o = store.get(key)
      return o ? { body: new Response(o.body).body, size: o.body.byteLength, customMetadata: o.customMetadata, uploaded: o.uploaded } : null
    },
  }
  return { env: { R2, UPLOAD_TOKEN: token } as unknown as Parameters<typeof handleCamera>[1], store }
}

const jpeg = (size = 5000) => {
  const b = new Uint8Array(size)
  b.set([0xff, 0xd8, 0xff, 0xe0])
  return b
}
const put = (body: BodyInit | null, headers: Record<string, string> = {}, query = '') =>
  new Request(`https://matygowa.audiowizard.pl/kamera/upload${query}`, { method: 'PUT', body, headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'image/jpeg', ...headers } })
const get = (method = 'GET', path = '/kamera.jpg') => new Request(`https://matygowa.audiowizard.pl${path}`, { method })

describe('kamera: wgrywanie klatki', () => {
  it('nie dotyka innych adresów', async () => {
    expect(await handleCamera(new Request('https://matygowa.audiowizard.pl/'), fakeEnv().env)).toBeNull()
  })
  it('zły albo brakujący token → 403', async () => {
    const { env } = fakeEnv()
    expect((await handleCamera(put(jpeg(), { authorization: 'Bearer zly' }), env))!.status).toBe(403)
    expect((await handleCamera(put(jpeg(), { authorization: '' }), env))!.status).toBe(403)
    expect((await handleCamera(put(jpeg(), { authorization: `Bearer ${TOKEN}x` }), env))!.status).toBe(403)
  })
  it('bez skonfigurowanego sekretu albo z za krótkim → 403 nawet z „pasującym” tokenem', async () => {
    expect((await handleCamera(put(jpeg(), { authorization: 'Bearer ' }), fakeEnv(undefined).env))!.status).toBe(403)
    expect((await handleCamera(put(jpeg(), { authorization: 'Bearer krotki' }), fakeEnv('krotki').env))!.status).toBe(403)
  })
  it('inny typ → 415', async () => {
    expect((await handleCamera(put(jpeg(), { 'content-type': 'image/png' }), fakeEnv().env))!.status).toBe(415)
    expect((await handleCamera(put(new Uint8Array(5000)), fakeEnv().env))!.status).toBe(415) // nie JPEG mimo nagłówka
  })
  it('zły rozmiar (<1 KB, >4 MB) → 400', async () => {
    const { env, store } = fakeEnv()
    expect((await handleCamera(put(jpeg(500)), env))!.status).toBe(400)
    expect((await handleCamera(put(jpeg(MAX_BYTES + 1)), env))!.status).toBe(400)
    expect(store.size).toBe(0)
  })
  it('poprawny PUT → 200 ok, GET oddaje klatkę z nagłówkami, następna klatka ją nadpisuje', async () => {
    const { env, store } = fakeEnv()
    const t0 = Date.now()
    const res = await handleCamera(put(jpeg(5000)), env)
    expect(res!.status).toBe(200)
    expect(await res!.text()).toBe('ok')
    const got = (await handleCamera(get(), env, t0 + 10_000))!
    expect(got.status).toBe(200)
    expect(got.headers.get('content-type')).toBe('image/jpeg')
    expect(got.headers.get('cache-control')).toBe('public, max-age=30')
    expect(got.headers.get('last-modified')).toMatch(/GMT$/)
    expect(Number(got.headers.get('x-image-age'))).toBeLessThan(30)
    expect(got.headers.get('x-image-stale')).toBeNull()
    expect(got.headers.get('access-control-expose-headers')).toMatch(/X-Image-Age.*X-Image-Stale/)
    expect((await got.arrayBuffer()).byteLength).toBe(5000)
    await handleCamera(put(jpeg(7000)), env)
    expect(store.size).toBe(1)
    expect((await (await handleCamera(get(), env))!.arrayBuffer()).byteLength).toBe(7000)
  })
})

describe('kamera: dwie wersje klatki (?size=)', () => {
  it('2560 i 1280 trafiają do osobnych miejsc, a /kamera.jpg i /kamera-1280.jpg oddają każda swoją', async () => {
    const { env, store } = fakeEnv()
    expect((await handleCamera(put(jpeg(9000), {}, '?size=2560'), env))!.status).toBe(200)
    expect((await handleCamera(get('GET', '/kamera-1280.jpg'), env))!.status).toBe(404) // małej wersji jeszcze nie ma
    expect((await handleCamera(put(jpeg(3000), {}, '?size=1280'), env))!.status).toBe(200)
    expect(store.size).toBe(2)
    expect((await (await handleCamera(get(), env))!.arrayBuffer()).byteLength).toBe(9000)
    const small = (await handleCamera(get('GET', '/kamera-1280.jpg'), env))!
    expect((await small.arrayBuffer()).byteLength).toBe(3000)
    expect(small.headers.get('content-type')).toBe('image/jpeg')
    expect(small.headers.get('x-image-age')).not.toBeNull()
  })
  it('bez size to wersja 2560; inna wartość size → 400', async () => {
    const { env } = fakeEnv()
    expect((await handleCamera(put(jpeg(), {}, ''), env))!.status).toBe(200)
    expect((await handleCamera(get(), env))!.status).toBe(200)
    expect((await handleCamera(get('GET', '/kamera-1280.jpg'), env))!.status).toBe(404)
    for (const q of ['?size=640', '?size=', '?size=abc', '?size=1280x']) expect((await handleCamera(put(jpeg(), {}, q), env))!.status).toBe(400)
  })
  it('limit 4 MB dla obu wersji, token sprawdzany przed size', async () => {
    const { env } = fakeEnv()
    expect((await handleCamera(put(jpeg(MAX_BYTES), {}, '?size=2560'), env))!.status).toBe(200)
    expect((await handleCamera(put(jpeg(MAX_BYTES + 1), {}, '?size=1280'), env))!.status).toBe(400)
    expect((await handleCamera(put(jpeg(), { authorization: 'Bearer zly' }, '?size=640'), env))!.status).toBe(403)
  })
  it('stale działa osobno dla wersji 1280', async () => {
    const { env } = fakeEnv()
    await handleCamera(put(jpeg(), {}, '?size=1280'), env)
    const stale = (await handleCamera(get('GET', '/kamera-1280.jpg'), env, Date.now() + (STALE_AFTER_S + 5) * 1000))!
    expect(stale.headers.get('x-image-stale')).toBe('1')
  })
})

describe('kamera: odczyt klatki', () => {
  it('404, gdy nie ma jeszcze obrazu', async () => {
    expect((await handleCamera(get(), fakeEnv().env))!.status).toBe(404)
  })
  it('HEAD bez ciała, z tymi samymi nagłówkami', async () => {
    const { env } = fakeEnv()
    await handleCamera(put(jpeg()), env)
    const res = (await handleCamera(get('HEAD'), env))!
    expect(res.status).toBe(200)
    expect(res.headers.get('x-image-age')).not.toBeNull()
    expect(await res.text()).toBe('')
  })
  it('po 15 minutach X-Image-Stale: 1', async () => {
    const { env } = fakeEnv()
    await handleCamera(put(jpeg()), env)
    const now = Date.now()
    const fresh = (await handleCamera(get(), env, now + (STALE_AFTER_S - 5) * 1000))!
    expect(fresh.headers.get('x-image-stale')).toBeNull()
    const stale = (await handleCamera(get(), env, now + (STALE_AFTER_S + 5) * 1000))!
    expect(stale.headers.get('x-image-stale')).toBe('1')
    expect(Number(stale.headers.get('x-image-age'))).toBeGreaterThan(STALE_AFTER_S)
  })
})
