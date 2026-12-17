// Worker strony: obsługa żądań z OpenNext plus zadania zaplanowane (crons w wrangler.jsonc).
import { handleCamera } from './src/edge/camera'
import { MEDIA_PREFIX, serveMedia } from './src/edge/media'
import { cacheablePage, servePage } from './src/edge/pages'
import { closedRobots, withRobotsHeader, wwwRedirect } from './src/edge/hosts'
import { CRON_TOKEN } from './src/lib/cron'

type OpenNext = { fetch: (req: Request, env: CloudflareEnv, ctx: ExecutionContext) => Promise<Response> }

// Next + Payload to ciężki pakiet: jego uruchomienie w świeżym izolacie trwa kilka sekund. Ładujemy go dopiero, gdy
// strony nie ma w buforze (src/edge/pages.ts), więc gość trafiający w bufor nie czeka na rozruch Next.
let opennext: Promise<OpenNext> | undefined
const handler: OpenNext = {
  fetch: async (req, env, ctx) => {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment -- przy typecheck przed budowaniem pliku nie ma, po budowaniu jest
    // @ts-ignore: plik powstaje dopiero przy budowaniu (opennextjs-cloudflare build)
    opennext ??= import('./.open-next/worker.js').then((m) => m.default as OpenNext)
    return (await opennext).fetch(req, env, ctx)
  },
}

async function route(request: Request, env: CloudflareEnv, ctx: ExecutionContext): Promise<Response> {
  const { pathname } = new URL(request.url)
  // podgląd z kamery: odbiór klatki z Home Assistanta i jej wydawanie (src/edge/camera.ts)
  if (pathname === '/kamera/upload' || pathname === '/kamera.jpg' || pathname === '/kamera-1280.jpg') {
    const res = await handleCamera(request, env)
    if (res) return res
  }
  if (pathname.startsWith(MEDIA_PREFIX)) {
    const res = await serveMedia(request, env, ctx)
    if (res) return res
  }
  if (cacheablePage(request)) return servePage(request, env, ctx, handler.fetch)
  return handler.fetch(request, env, ctx)
}

export default {
  // www → bez www, robots i noindex według adresu (src/edge/hosts.ts); zdjęcia prosto z R2 i strony z bufora (src/edge); reszta jak dotąd przez OpenNext
  async fetch(request: Request, env: CloudflareEnv, ctx: ExecutionContext) {
    const early = wwwRedirect(request) ?? closedRobots(request, env)
    if (early) return early
    return withRobotsHeader(request, env, await route(request, env, ctx))
  },

  async scheduled(_event: ScheduledController, env: CloudflareEnv, ctx: ExecutionContext) {
    // trasę wołamy w tym samym izolacie, więc token z globalThis zna tylko to wywołanie
    const token = crypto.randomUUID()
    ;(globalThis as Record<string, unknown>)[CRON_TOKEN] = token
    try {
      const res: Response = await handler.fetch(
        new Request(
          `${(env as unknown as Record<string, string>).NEXT_PUBLIC_SITE_URL}/api/cron/opinie`,
          { method: 'POST', headers: { 'x-cron-token': token } },
        ),
        env,
        ctx,
      )
      console.log('cron opinie', res.status, await res.text())
    } finally {
      delete (globalThis as Record<string, unknown>)[CRON_TOKEN]
    }
  },
} satisfies ExportedHandler<CloudflareEnv>
