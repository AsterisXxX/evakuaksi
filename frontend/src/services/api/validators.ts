import type {
  ApiError,
  Coordinates,
  Envelope,
  HazardContext,
  HazardEntry,
  OfficialDisasterReport,
  Source,
  VolcanoSummary,
} from './contracts'

export type Validator<T> =
  (value: unknown) => value is T

export function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value)
  )
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function nullableString(
  value: unknown,
): value is string | null {
  return value === null || isString(value)
}

function isDate(value: unknown): value is string {
  return (
    isString(value) &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  )
}

export function isCoordinates(
  value: unknown,
): value is Coordinates {
  return (
    isRecord(value) &&
    typeof value.lat === 'number' &&
    typeof value.lng === 'number' &&
    Number.isFinite(value.lat) &&
    Number.isFinite(value.lng) &&
    Math.abs(value.lat) <= 90 &&
    Math.abs(value.lng) <= 180
  )
}

const errorCodes = new Set([
  'INVALID_INPUT',
  'NOT_FOUND',
  'UPSTREAM_UNAVAILABLE',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
])

function isApiError(value: unknown): value is ApiError {
  return (
    isRecord(value) &&
    isString(value.code) &&
    errorCodes.has(value.code) &&
    isString(value.message) &&
    (
      value.retryAfterSeconds === undefined ||
      (
        typeof value.retryAfterSeconds === 'number' &&
        Number.isFinite(value.retryAfterSeconds) &&
        value.retryAfterSeconds >= 0
      )
    )
  )
}

function isSource(value: unknown): value is Source {
  return (
    isRecord(value) &&
    value.provider === 'MAGMA Indonesia, PVMBG' &&
    isString(value.endpoint) &&
    isDate(value.retrievedAt) &&
    (
      value.publishedAt === null ||
      isDate(value.publishedAt)
    )
  )
}

export function isEnvelope<T>(
  value: unknown,
  validateData: Validator<T>,
): value is Envelope<T> {
  if (!isRecord(value)) return false

  if (value.status === 'unavailable') {
    return (
      value.data === null &&
      value.source === null &&
      value.expiresAt === null &&
      isApiError(value.error)
    )
  }

  if (
    value.status !== 'fresh' &&
    value.status !== 'stale'
  ) {
    return false
  }

  return (
    validateData(value.data) &&
    isSource(value.source) &&
    isDate(value.expiresAt) &&
    value.error === null
  )
}

const hazardKinds = new Set([
  'volcano',
  'earthquake',
  'tsunami',
  'ground_movement',
])

const coverageValues = new Set([
  'identified',
  'not_identified',
  'unknown',
])

function isHazardEntry(
  value: unknown,
): value is HazardEntry {
  return (
    isRecord(value) &&
    isString(value.kind) &&
    hazardKinds.has(value.kind) &&
    isString(value.coverage) &&
    coverageValues.has(value.coverage) &&
    nullableString(value.officialClassification) &&
    nullableString(value.officialObjectName) &&
    nullableString(value.volcanoCode)
  )
}

export function isHazardContext(
  value: unknown,
): value is HazardContext {
  return (
    isRecord(value) &&
    isCoordinates(value.location) &&
    nullableString(value.province) &&
    nullableString(value.city) &&
    Array.isArray(value.hazards) &&
    value.hazards.every(isHazardEntry)
  )
}

function isVolcanoSummary(
  value: unknown,
): value is VolcanoSummary {
  return (
    isRecord(value) &&
    isString(value.code) &&
    isString(value.name) &&
    nullableString(value.officialStatus)
  )
}

export function isVolcanoList(
  value: unknown,
): value is VolcanoSummary[] {
  return (
    Array.isArray(value) &&
    value.every(isVolcanoSummary)
  )
}

export function isOfficialReport(
  value: unknown,
): value is OfficialDisasterReport {
  return (
    isRecord(value) &&
    isString(value.volcanoCode) &&
    nullableString(value.noticeNumber) &&
    isString(value.volcanoName) &&
    nullableString(value.officialStatus) &&
    nullableString(value.officialRecommendation) &&
    (
      value.publishedAt === null ||
      isDate(value.publishedAt)
    ) &&
    isString(value.revisionKey)
  )
}
