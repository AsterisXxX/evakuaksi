import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  spawn,
  type ChildProcess,
} from 'node:child_process'

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import {
  magmaClient,
  normalizeFreshness,
} from '../../src/services/api'

import type {
  Envelope,
  HazardContext,
} from '../../src/services/api'

const root = fileURLToPath(
  new URL('../../../', import.meta.url),
)

const nativeFetch = globalThis.fetch.bind(globalThis)

const fixture = JSON.parse(
  readFileSync(
    `${root}/fixtures/location.json`,
    'utf8',
  ),
) as Envelope<HazardContext>

if (fixture.status === 'unavailable') {
  throw new Error('Location fixture unavailable')
}

const coords = fixture.data.location

const processes: ChildProcess[] = []

let origin = 'http://127.0.0.1:3201'

async function startFixture(
  revision: 'v1' | 'v2',
  port: number,
) {
  const url = `http://127.0.0.1:${port}`

  // Refuse to use an existing listener.
  let occupied = false

  try {
    await nativeFetch(`${url}/api/health`, {
      signal: AbortSignal.timeout(500),
      redirect: 'error',
    })

    occupied = true
  } catch {
    // Listener not confirmed.
  }

  if (occupied) {
    throw new Error(`Fixture port ${port} occupied`)
  }

  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'backend/src/server.ts'],
    {
      cwd: root,

      // Explicit environment allowlist.
      env: {
        PATH: process.env.PATH ?? '/usr/bin:/bin',
        HOME: process.env.HOME ?? '/tmp',
        NODE_ENV: 'test',
        MAGMA_MODE: 'fixture',
        FIXTURE_REVISION: revision,
        HOST: '127.0.0.1',
        PORT: String(port),
      },

      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )

  processes.push(child)

  await new Promise<void>((resolve, reject) => {
    let output = ''

    const timeout = setTimeout(() => {
      reject(new Error('Fixture startup timeout'))
    }, 10_000)

    child.once('error', (error) => {
      clearTimeout(timeout)
      reject(error)
    })

    child.once('exit', (code) => {
      clearTimeout(timeout)
      reject(new Error(`Fixture exited: ${code}`))
    })

    child.stdout?.on('data', (chunk) => {
      output += String(chunk)

      if (
        output.includes(`127.0.0.1:${port}`) &&
        output.includes('MAGMA mode: fixture')
      ) {
        clearTimeout(timeout)
        resolve()
      }
    })

    child.stderr?.on('data', (chunk) => {
      console.error(String(chunk))
    })
  })

  const health = await nativeFetch(
    `${url}/api/health`,
    { signal: AbortSignal.timeout(2000) },
  )

  expect(health.status).toBe(200)
  expect(await health.json()).toEqual({ ok: true })
}

describe('Real fixture HTTP integration', () => {
  beforeAll(async () => {
    await startFixture('v1', 3201)
    await startFixture('v2', 3202)
  }, 30_000)

  beforeEach(() => {
    origin = 'http://127.0.0.1:3201'

    vi.stubGlobal('fetch', (
      input: string,
      options?: RequestInit,
    ) => {
      if (!input.startsWith('/api/')) {
        throw new Error('Unexpected request path')
      }

      return nativeFetch(
        `${origin}${input}`,
        options,
      )
    })

    expect(globalThis.fetch).not.toBe(nativeFetch)
  })

  afterAll(async () => {
    vi.unstubAllGlobals()

    await Promise.all(
      processes.map(child => new Promise<void>(
        (resolve) => {
          if (
            child.exitCode !== null ||
            child.signalCode !== null ||
            !child.pid
          ) {
            resolve()
            return
          }

          const timeout = setTimeout(() => {
            child.kill('SIGKILL')
          }, 3000)

          child.once('exit', () => {
            clearTimeout(timeout)
            resolve()
          })

          child.kill('SIGTERM')
        },
      )),
    )
  }, 10_000)

  it('accepts actual volcano-list envelope', async () => {
    origin = 'http://127.0.0.1:3201'

    const result = await magmaClient.volcanoes()

    expect(result.status).not.toBe('unavailable')

    if (result.status !== 'unavailable') {
      expect(
        result.data.some(item => item.code === 'DEMO'),
      ).toBe(true)
    }
  })

  it('accepts exact fixture location', async () => {
    const result = await magmaClient.location(coords)

    expect(result.status).not.toBe('unavailable')

    if (result.status !== 'unavailable') {
      expect(result.data.location).toEqual(coords)
    }
  })

  it('preserves unknown coverage outside fixture location', async () => {
    const unknownCoords = {
      lat: coords.lat === 0 ? 1 : 0,
      lng: 0,
    }

    const result = await magmaClient.location(
      unknownCoords,
    )

    expect(result.status).not.toBe('unavailable')

    if (result.status !== 'unavailable') {
      expect(result.data.location).toEqual(unknownCoords)
      expect(result.data.hazards).toHaveLength(4)

      expect(
        result.data.hazards.every(
          hazard => hazard.coverage === 'unknown',
        ),
      ).toBe(true)
    }
  })

  it('accepts actual official-report fixture envelope', async () => {
    origin = 'http://127.0.0.1:3201'

    const result = await magmaClient.activity('DEMO')

    expect(result.status).not.toBe('unavailable')

    if (result.status !== 'unavailable') {
      expect(result.data.volcanoCode).toBe('DEMO')
    }
  })

  it('preserves unavailable for unknown volcano', async () => {
    const result = await magmaClient.activity(
      'UNKNOWNCODE',
    )

    expect(result.status).toBe('unavailable')
    expect(result.error?.code).toBe('NOT_FOUND')
    expect(result.data).toBeNull()
  })

  it('recognizes changed fixture revision keys', async () => {
    origin = 'http://127.0.0.1:3201'
    const v1 = await magmaClient.activity('DEMO')

    origin = 'http://127.0.0.1:3202'
    const v2 = await magmaClient.activity('DEMO')

    expect(v1.status).not.toBe('unavailable')
    expect(v2.status).not.toBe('unavailable')

    if (
      v1.status !== 'unavailable' &&
      v2.status !== 'unavailable'
    ) {
      expect(v1.data.revisionKey).not.toBe(
        v2.data.revisionKey,
      )
    }

    origin = 'http://127.0.0.1:3201'
  })

  it('normalizes expired fixture data to stale', async () => {
    const result = await magmaClient.volcanoes()

    expect(result.status).not.toBe('unavailable')

    if (result.status !== 'unavailable') {
      const normalized = normalizeFreshness(
        result,
        Date.parse(result.expiresAt) + 1,
      )

      expect(normalized.status).toBe('stale')
    }
  })

  it('receives no-store cache policy from fixture API', async () => {
    const response = await nativeFetch(
      'http://127.0.0.1:3201/api/volcanoes',
    )

    expect(
      response.headers.get('cache-control'),
    ).toBe('no-store')
  })
})
