import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  readFileSync,
} from 'node:fs'

import {
  runInNewContext,
} from 'node:vm'

const source = readFileSync(
  new URL('../../dist/sw.js', import.meta.url),
  'utf8',
)

const origin = 'https://evakuaksi.test'

type WorkerEvent = {
  data?: unknown
  request?: {
    url: string
    method: string
    mode: string
  }

  respondWith: (value: Promise<unknown>) => void
  waitUntil: (value: Promise<unknown>) => void
}

type Handler = (event: WorkerEvent) => void

const handlers = new Map<string, Handler>()

const cachedShell = new Response('Synthetic shell')
const cachedAsset = new Response('Synthetic asset')
const networkResponse = new Response('Network response')

const match = vi.fn()

const cache = {
  match,
  addAll: vi.fn(async () => undefined),
}

const caches = {
  open: vi.fn(async () => cache),
  keys: vi.fn(async () => [
    'evakuaksi-shell-obsolete',
    'unrelated-cache',
  ]),
  delete: vi.fn(async () => true),
}

const network = vi.fn(async () => networkResponse)
const claim = vi.fn(async () => undefined)
const skipWaiting = vi.fn(async () => undefined)

beforeEach(() => {
  vi.clearAllMocks()
  handlers.clear()
  match.mockReset()

  runInNewContext(source, {
    URL,
    Request,
    Response,
    Set,
    caches,
    fetch: network,

    self: {
      location: { origin },
      clients: { claim },
      skipWaiting,

      addEventListener(
        name: string,
        handler: Handler,
      ) {
        handlers.set(name, handler)
      },
    },
  })
})

function dispatch(
  path: string,
  mode = 'cors',
  method = 'GET',
) {
  const respondWith = vi.fn()

  handlers.get('fetch')!({
    request: {
      url: new URL(path, origin).href,
      method,
      mode,
    },

    respondWith,
    waitUntil: vi.fn(),
  })

  return respondWith
}

describe('Service worker runtime boundaries', () => {
  it('routes API requests directly to network', async () => {
    const response = dispatch('/api/volcanoes')

    expect(response).toHaveBeenCalledTimes(1)

    expect(network).toHaveBeenCalledWith(
      expect.objectContaining({
        url: origin + '/api/volcanoes',
      }),
      { cache: 'no-store' },
    )

    expect(caches.open).not.toHaveBeenCalled()

    await response.mock.calls[0][0]
  })

  it('does not cache API root navigation', async () => {
    const response = dispatch('/api', 'navigate')

    expect(network).toHaveBeenCalledTimes(1)
    expect(caches.open).not.toHaveBeenCalled()

    await response.mock.calls[0][0]
  })

  it('does not intercept external resources', () => {
    const response = dispatch(
      'https://external.test/resource',
    )

    expect(response).not.toHaveBeenCalled()
    expect(caches.open).not.toHaveBeenCalled()
  })

  it('does not intercept arbitrary asset paths', () => {
    const response = dispatch('/private-data.json')

    expect(response).not.toHaveBeenCalled()
  })

  it('does not intercept unknown navigation routes', () => {
    const response = dispatch(
      '/unregistered-route',
      'navigate',
    )

    expect(response).not.toHaveBeenCalled()
  })

  it('does not intercept non-GET application requests', () => {
    const response = dispatch('/', 'navigate', 'POST')

    expect(response).not.toHaveBeenCalled()
  })

  it('serves a versioned shell for registered navigation', async () => {
    match.mockResolvedValueOnce(cachedShell)

    const response = dispatch(
      '/kartu-darurat',
      'navigate',
    )

    expect(response).toHaveBeenCalledTimes(1)

    expect(
      await response.mock.calls[0][0],
    ).toBe(cachedShell)

    expect(match).toHaveBeenCalledWith('/index.html')
    expect(network).not.toHaveBeenCalled()
  })

  it('serves precached application icons', async () => {
    match.mockResolvedValueOnce(cachedAsset)

    const response = dispatch('/icons/icon.svg')

    expect(
      await response.mock.calls[0][0],
    ).toBe(cachedAsset)

    expect(network).not.toHaveBeenCalled()
  })

  it('does not intercept query-modified assets', () => {
    const response = dispatch('/icons/icon.svg?v=2')

    expect(response).not.toHaveBeenCalled()
  })

  it('only deletes obsolete EvakuAksi caches', async () => {
    const waitUntil = vi.fn()

    handlers.get('activate')!({
      waitUntil,
      respondWith: vi.fn(),
    })

    await waitUntil.mock.calls[0][0]

    expect(caches.delete).toHaveBeenCalledTimes(1)

    expect(caches.delete).toHaveBeenCalledWith(
      'evakuaksi-shell-obsolete',
    )

    expect(caches.delete).not.toHaveBeenCalledWith(
      'unrelated-cache',
    )

    expect(claim).toHaveBeenCalledTimes(1)
  })
})


describe('Explicit PWA update lifecycle', () => {
  it('does not automatically skip waiting', () => {
    expect(skipWaiting).not.toHaveBeenCalled()
  })

  it('ignores unrelated worker messages', () => {
    const waitUntil = vi.fn()

    handlers.get('message')!({
      data: { type: 'UNRELATED' },
      waitUntil,
      respondWith: vi.fn(),
    })

    expect(skipWaiting).not.toHaveBeenCalled()
    expect(waitUntil).not.toHaveBeenCalled()
  })

  it('activates on the explicit update command', async () => {
    const waitUntil = vi.fn()

    handlers.get('message')!({
      data: {
        type: 'EVAKUAKSI_ACTIVATE_UPDATE',
      },
      waitUntil,
      respondWith: vi.fn(),
    })

    expect(skipWaiting).toHaveBeenCalledTimes(1)
    expect(waitUntil).toHaveBeenCalledTimes(1)

    await waitUntil.mock.calls[0][0]
  })
})
