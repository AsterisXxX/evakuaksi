import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from 'vitest'

import {
  magmaClient,
  getEffectiveFreshness,
  normalizeFreshness,
} from '../../src/services/api'

import {
  isCoordinates,
  isEnvelope,
  isVolcanoList,
  isHazardContext,
} from '../../src/services/api/validators'

const retrievedAt = '2026-12-11T12:00:00.000Z'
const expiresAt = '2026-12-11T12:05:00.000Z'

const volcano = {
  code: 'TEST01',
  name: 'Synthetic Volcano',
  officialStatus: null,
}

const coords = {
  lat: -6.2,
  lng: 106.8,
}

const source = {
  provider: 'MAGMA Indonesia, PVMBG' as const,
  endpoint: '/synthetic-test',
  retrievedAt,
  publishedAt: null,
}

function fresh<T>(data: T) {
  return {
    status: 'fresh' as const,
    data,
    source,
    expiresAt,
    error: null,
  }
}

function unavailable(code: string) {
  return {
    status: 'unavailable',
    data: null,
    source: null,
    expiresAt: null,
    error: {
      code,
      message: 'Synthetic test error',
    },
  }
}

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  })
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()

  // Unconfigured requests fail closed.
  fetchMock.mockRejectedValue(
    new Error('Unexpected network request'),
  )

  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Coordinate validation', () => {
  it('accepts valid coordinates', () => {
    expect(isCoordinates(coords)).toBe(true)
  })

  it('accepts geographic boundaries', () => {
    expect(isCoordinates({
      lat: -90,
      lng: 180,
    })).toBe(true)
  })

  it.each([
    { lat: NaN, lng: 106 },
    { lat: Infinity, lng: 106 },
    { lat: 91, lng: 106 },
    { lat: -91, lng: 106 },
    { lat: 0, lng: 181 },
    { lat: 0, lng: -181 },
    { lat: '6', lng: 106 },
    null,
  ])('rejects invalid coordinate input %#', (value) => {
    expect(isCoordinates(value)).toBe(false)
  })

  it('rejects invalid coordinates before fetch', async () => {
    await expect(
      magmaClient.location({
        lat: 100,
        lng: 106,
      }),
    ).rejects.toBeInstanceOf(RangeError)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Volcano code validation', () => {
  it.each([
    '',
    ' ',
    ' TEST01',
    'TEST01 ',
    '.',
    '..',
    '../test',
    'test/path',
    'test\\path',
    'test\ncode',
    String.fromCharCode(0),
    String.fromCharCode(127),
  ])('rejects invalid code %# before fetch', async (code) => {
    await expect(
      magmaClient.activity(code),
    ).rejects.toBeInstanceOf(TypeError)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Envelope validation', () => {
  it('accepts valid fresh data', () => {
    expect(
      isEnvelope(fresh([volcano]), isVolcanoList),
    ).toBe(true)
  })

  it('accepts valid stale data', () => {
    expect(
      isEnvelope({
        ...fresh([volcano]),
        status: 'stale',
      }, isVolcanoList),
    ).toBe(true)
  })

  it('accepts unavailable error envelope', () => {
    expect(
      isEnvelope(
        unavailable('UPSTREAM_UNAVAILABLE'),
        isVolcanoList,
      ),
    ).toBe(true)
  })

  it('rejects unknown envelope status', () => {
    expect(
      isEnvelope({
        ...fresh([volcano]),
        status: 'safe',
      }, isVolcanoList),
    ).toBe(false)
  })

  it('rejects invalid provider', () => {
    expect(
      isEnvelope({
        ...fresh([volcano]),
        source: {
          ...source,
          provider: 'Unknown',
        },
      }, isVolcanoList),
    ).toBe(false)
  })

  it('rejects invalid timestamp', () => {
    expect(
      isEnvelope({
        ...fresh([volcano]),
        expiresAt: 'invalid',
      }, isVolcanoList),
    ).toBe(false)
  })

  it('rejects malformed volcano payload', () => {
    expect(
      isEnvelope(
        fresh([{ code: 'TEST01' }]),
        isVolcanoList,
      ),
    ).toBe(false)
  })

  it('rejects data inside unavailable response', () => {
    expect(
      isEnvelope({
        ...unavailable('NOT_FOUND'),
        data: [volcano],
      }, isVolcanoList),
    ).toBe(false)
  })

  it('rejects an unknown hazard coverage classification', () => {
    expect(isHazardContext({
      location: coords,
      province: null,
      city: null,
      hazards: [{
        kind: 'volcano',
        coverage: 'safe',
        officialClassification: null,
        officialObjectName: null,
        volcanoCode: null,
      }],
    })).toBe(false)
  })
})

describe('HTTP transport', () => {
  it('returns a valid successful envelope', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(fresh([volcano])),
    )

    const result = await magmaClient.volcanoes()

    expect(result).toEqual(fresh([volcano]))
  })

  it('uses relative URL and privacy controls', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(fresh([volcano])),
    )

    await magmaClient.volcanoes()

    expect(fetchMock).toHaveBeenCalledTimes(1)

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/volcanoes',
      expect.objectContaining({
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: expect.any(AbortSignal),
      }),
    )
  })

  it.each([
    [400, 'INVALID_INPUT'],
    [404, 'NOT_FOUND'],
    [429, 'RATE_LIMITED'],
    [503, 'UPSTREAM_UNAVAILABLE'],
    [500, 'INTERNAL_ERROR'],
  ] as const)(
    'preserves canonical HTTP %i envelope',
    async (status, code) => {
      fetchMock.mockResolvedValueOnce(
        jsonResponse(unavailable(code), status),
      )

      expect(
        await magmaClient.volcanoes(),
      ).toEqual(unavailable(code))
    },
  )

  it('preserves Retry-After header', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        unavailable('RATE_LIMITED'),
        429,
        { 'Retry-After': '60' },
      ),
    )

    const result = await magmaClient.volcanoes()

    expect(result.status).toBe('unavailable')
    expect(result.error?.retryAfterSeconds).toBe(60)

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects an HTTP and envelope mismatch', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        unavailable('NOT_FOUND'),
        200,
      ),
    )

    await expect(
      magmaClient.volcanoes(),
    ).rejects.toMatchObject({
      kind: 'INVALID_RESPONSE',
    })
  })

  it('rejects successful data delivered with HTTP 503', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(fresh([volcano]), 503),
    )

    await expect(
      magmaClient.volcanoes(),
    ).rejects.toMatchObject({
      kind: 'INVALID_RESPONSE',
      httpStatus: 503,
    })
  })

  it('rejects non-JSON gateway errors', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<html>Bad gateway</html>', {
        status: 502,
        headers: {
          'Content-Type': 'text/html',
        },
      }),
    )

    await expect(
      magmaClient.volcanoes(),
    ).rejects.toMatchObject({
      kind: 'NON_JSON',
      httpStatus: 502,
    })
  })

  it('rejects malformed JSON', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{invalid', {
        headers: {
          'Content-Type': 'application/json',
        },
      }),
    )

    await expect(
      magmaClient.volcanoes(),
    ).rejects.toMatchObject({
      kind: 'INVALID_RESPONSE',
    })
  })

  it('rejects unexpected payloads', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ ok: true }),
    )

    await expect(
      magmaClient.volcanoes(),
    ).rejects.toMatchObject({
      kind: 'INVALID_RESPONSE',
    })
  })

  it('handles network failures without automatic retry', async () => {
    fetchMock.mockRejectedValueOnce(
      new TypeError('Network failure'),
    )

    await expect(
      magmaClient.volcanoes(),
    ).rejects.toMatchObject({
      kind: 'NETWORK',
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('aborts requests after the timeout', async () => {
    vi.useFakeTimers()

    fetchMock.mockImplementationOnce(
      (_input, options) =>
        new Promise<Response>((_resolve, reject) => {
          options?.signal?.addEventListener(
            'abort',
            () => reject(new Error('Aborted')),
            { once: true },
          )
        }),
    )

    const pending = magmaClient.volcanoes()

    const assertion = expect(
      pending,
    ).rejects.toMatchObject({
      kind: 'TIMEOUT',
    })

    await vi.advanceTimersByTimeAsync(12_000)
    await assertion

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('Identity integrity', () => {
  it('preserves exact requested coordinates', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(fresh({
        location: coords,
        province: null,
        city: null,
        hazards: [],
      })),
    )

    const result = await magmaClient.location(coords)

    expect(result.status).toBe('fresh')

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/hazards/location?lat=-6.2&lng=106.8',
      expect.any(Object),
    )
  })

  it('rejects mismatched response coordinates', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(fresh({
        location: {
          lat: 0,
          lng: 0,
        },
        province: null,
        city: null,
        hazards: [],
      })),
    )

    await expect(
      magmaClient.location(coords),
    ).rejects.toMatchObject({
      kind: 'INVALID_RESPONSE',
    })
  })

  const report = {
    volcanoCode: 'TEST01',
    noticeNumber: null,
    volcanoName: 'Synthetic Volcano',
    officialStatus: null,
    officialRecommendation: null,
    publishedAt: null,
    revisionKey: 'synthetic-revision',
  }

  it('accepts a matching volcano report', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(fresh(report)),
    )

    expect(
      await magmaClient.activity('TEST01'),
    ).toEqual(fresh(report))
  })

  it('rejects mismatched volcano report identity', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(fresh({
        ...report,
        volcanoCode: 'OTHER',
      })),
    )

    await expect(
      magmaClient.activity('TEST01'),
    ).rejects.toMatchObject({
      kind: 'INVALID_RESPONSE',
    })
  })
})

describe('Effective freshness', () => {
  const envelope = fresh([volcano])

  it('preserves fresh before expiration', () => {
    expect(getEffectiveFreshness(
      envelope,
      Date.parse(retrievedAt),
    )).toBe('fresh')
  })

  it('marks data stale exactly at expiration', () => {
    expect(getEffectiveFreshness(
      envelope,
      Date.parse(expiresAt),
    )).toBe('stale')
  })

  it('does not promote stale data to fresh', () => {
    expect(getEffectiveFreshness(
      {
        ...envelope,
        status: 'stale',
      },
      Date.parse(retrievedAt),
    )).toBe('stale')
  })

  it('fails closed for invalid expiration', () => {
    expect(getEffectiveFreshness(
      {
        ...envelope,
        expiresAt: 'invalid',
      },
    )).toBe('stale')
  })

  it('fails closed for invalid clock', () => {
    expect(
      getEffectiveFreshness(envelope, NaN),
    ).toBe('stale')
  })

  it('normalizes without mutating original data', () => {
    const normalized = normalizeFreshness(
      envelope,
      Date.parse(expiresAt),
    )

    expect(normalized.status).toBe('stale')
    expect(envelope.status).toBe('fresh')
    expect(normalized.source).toEqual(source)
  })

  it('preserves unavailable status', () => {
    expect(getEffectiveFreshness({
      status: 'unavailable',
      data: null,
      source: null,
      expiresAt: null,
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Synthetic error',
      },
    })).toBe('unavailable')
  })
})
