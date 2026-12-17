import { act, cleanup, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CameraLive } from '@/components/CameraLive'

const labels = { alt: 'Widok z kamery', caption: 'Ostatnia klatka', unavailable: 'Podgląd chwilowo niedostępny', privacy: 'Nie zapisujemy.' }
const fallback = createElement('div', { 'data-testid': 'zastepcze' })

let visibility = 'visible'
let fetchMock: ReturnType<typeof vi.fn>
const loaders: Array<() => void> = []

function frame(headers: Record<string, string> = {}, status = 200) {
  return new Response(status === 200 ? new Blob([new Uint8Array(2000)], { type: 'image/jpeg' }) : 'nie', {
    status,
    headers: { 'last-modified': 'Thu, 17 Dec 2026 14:00:00 GMT', ...headers },
  })
}
const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve()
    // „wczytanie” obrazu: jsdom nie ładuje blobów, więc wołamy onload sami
    while (loaders.length) loaders.shift()!()
    for (let i = 0; i < 10; i++) await Promise.resolve()
  })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date('2026-12-17T14:00:30Z'))
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  loaders.length = 0
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  vi.stubGlobal(
    'Image',
    class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_v: string) {
        loaders.push(() => this.onload?.())
      }
    },
  )
  fetchMock = vi.fn(async () => frame())
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const mount = () => render(createElement(CameraLive, { labels, fallback, intl: 'pl-PL' }))

describe('CameraLive', () => {
  it('podmienia obraz dopiero po onload, z godziną w czasie Europe/Warsaw', async () => {
    mount()
    expect(screen.queryByRole('img')).toBeNull() // przed onload nadal brak obrazu
    await act(async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })
    expect(screen.queryByRole('img')).toBeNull()
    await flush()
    expect(screen.getByRole('img').getAttribute('alt')).toBe('Widok z kamery')
    expect(screen.getByText(/Ostatnia klatka: 15:00/)).toBeTruthy() // 14:00 UTC = 15:00 w zimie
    expect(screen.getByRole('img').getAttribute('loading')).toBe('lazy')
  })
  it('odświeża co minutę, z parametrem zaokrąglonym do minuty', async () => {
    mount()
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const first = String(fetchMock.mock.calls[0][0])
    expect(first).toMatch(/^\/kamera\.jpg\?t=\d+$/)
    vi.setSystemTime(new Date('2026-12-17T14:01:30Z'))
    await act(async () => vi.advanceTimersByTime(60_000))
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(String(fetchMock.mock.calls[1][0])).not.toBe(first)
  })
  it('nie odświeża w ukrytej karcie, a po powrocie odświeża od razu', async () => {
    mount()
    await flush()
    visibility = 'hidden'
    await act(async () => vi.advanceTimersByTime(180_000))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    visibility = 'visible'
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await flush()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('klatka nieaktualna (X-Image-Stale) → zdjęcie zastępcze i tekst', async () => {
    fetchMock.mockImplementation(async () => frame({ 'x-image-stale': '1' }))
    mount()
    await flush()
    expect(screen.getByTestId('zastepcze')).toBeTruthy()
    expect(screen.getByText('Podgląd chwilowo niedostępny')).toBeTruthy()
    expect(screen.queryByRole('img')).toBeNull()
  })
  it('brak obrazu (404) albo błąd sieci → tryb zastępczy; powrót klatki przywraca podgląd', async () => {
    fetchMock.mockImplementationOnce(async () => frame({}, 404))
    mount()
    await flush()
    expect(screen.getByText('Podgląd chwilowo niedostępny')).toBeTruthy()
    fetchMock.mockImplementationOnce(async () => {
      throw new Error('offline')
    })
    await act(async () => vi.advanceTimersByTime(60_000))
    await flush()
    expect(screen.getByText('Podgląd chwilowo niedostępny')).toBeTruthy()
    await act(async () => vi.advanceTimersByTime(60_000))
    await flush()
    expect(screen.getByRole('img')).toBeTruthy()
    expect(screen.queryByText('Podgląd chwilowo niedostępny')).toBeNull()
  })
})
