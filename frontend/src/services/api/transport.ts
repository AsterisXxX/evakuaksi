import type { Envelope } from './contracts'
import {
  isEnvelope,
  type Validator,
} from './validators'

export type TransportErrorKind =
  | 'NETWORK'
  | 'TIMEOUT'
  | 'NON_JSON'
  | 'INVALID_RESPONSE'
  | 'HTTP_ERROR'

export class ApiTransportError extends Error {
  readonly kind: TransportErrorKind
  readonly httpStatus: number | null
  readonly retryAfterSeconds: number | null

  constructor(
    kind: TransportErrorKind,
    message: string,
    httpStatus: number | null = null,
    retryAfterSeconds: number | null = null,
  ) {
    super(message)

    this.name = 'ApiTransportError'
    this.kind = kind
    this.httpStatus = httpStatus
    this.retryAfterSeconds = retryAfterSeconds
  }
}

function parseRetryAfter(
  value: string | null,
): number | null {
  if (!value) return null

  if (/^\d+$/.test(value)) {
    const seconds = Number(value)

    return Number.isSafeInteger(seconds)
      ? seconds
      : null
  }

  const date = Date.parse(value)

  if (!Number.isFinite(date)) return null

  return Math.max(
    0,
    Math.ceil((date - Date.now()) / 1000),
  )
}

const expectedErrorStatus: Record<string, number> = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  UPSTREAM_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
}

export async function getEnvelope<T>(
  path: string,
  validateData: Validator<T>,
): Promise<Envelope<T>> {
  if (!path.startsWith('/api/')) {
    throw new TypeError('Invalid API path')
  }

  const controller = new AbortController()

  const timeout = globalThis.setTimeout(
    () => controller.abort(),
    12_000,
  )

  try {
    const response = await fetch(path, {
      method: 'GET',

      headers: {
        Accept: 'application/json',
      },

      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    })

    const retryAfter = parseRetryAfter(
      response.headers.get('Retry-After'),
    )

    const contentType = (
      response.headers.get('Content-Type') ?? ''
    ).split(';')[0].trim().toLowerCase()

    if (contentType !== 'application/json') {
      throw new ApiTransportError(
        'NON_JSON',
        'Server tidak mengembalikan respons JSON.',
        response.status,
        retryAfter,
      )
    }

    let body: unknown

    try {
      body = await response.json()
    } catch (error) {
      if (controller.signal.aborted) throw error

      throw new ApiTransportError(
        'INVALID_RESPONSE',
        'Respons JSON tidak dapat dibaca.',
        response.status,
        retryAfter,
      )
    }

    if (!isEnvelope(body, validateData)) {
      throw new ApiTransportError(
        response.ok
          ? 'INVALID_RESPONSE'
          : 'HTTP_ERROR',
        'Respons server tidak sesuai kontrak.',
        response.status,
        retryAfter,
      )
    }

    if (body.status === 'unavailable') {
      if (
        expectedErrorStatus[body.error.code] !==
        response.status
      ) {
        throw new ApiTransportError(
          'INVALID_RESPONSE',
          'Status HTTP tidak sesuai envelope.',
          response.status,
          retryAfter,
        )
      }

      if (retryAfter !== null) {
        return {
          ...body,
          error: {
            ...body.error,
            retryAfterSeconds: Math.max(
              retryAfter,
              body.error.retryAfterSeconds ?? 0,
            ),
          },
        }
      }

      return body
    }

    if (response.status !== 200) {
      throw new ApiTransportError(
        'INVALID_RESPONSE',
        'Status HTTP tidak sesuai envelope.',
        response.status,
        retryAfter,
      )
    }

    return body
  } catch (error) {
    if (error instanceof ApiTransportError) {
      throw error
    }

    if (controller.signal.aborted) {
      throw new ApiTransportError(
        'TIMEOUT',
        'Permintaan melebihi batas waktu.',
      )
    }

    throw new ApiTransportError(
      'NETWORK',
      'Tidak dapat terhubung ke server.',
    )
  } finally {
    globalThis.clearTimeout(timeout)
  }
}
