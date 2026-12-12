import type {
  Envelope,
  HazardContext,
  OfficialDisasterReport,
} from '@evakuaksi/contracts'

import {
  isEnvelope,
  isHazardContext,
  isOfficialReport,
  isRecord,
} from '../api/validators'

export const HAZARD_SNAPSHOT_KEY =
  'evakuaksi:hazard-snapshot:v1'

type Available<T> = Exclude<
  Envelope<T>,
  { status: 'unavailable' }
>

export type HazardSnapshot = {
  schemaVersion: 1
  savedAt: string
  context: Available<HazardContext>
  report: Available<OfficialDisasterReport> | null
}

type StorageBackend = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
>

function isAvailable<T>(
  value: unknown,
  validate: (value: unknown) => value is T,
): value is Available<T> {
  return (
    isEnvelope(value, validate) &&
    value.status !== 'unavailable'
  )
}

function isDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  )
}

export function isHazardSnapshot(
  value: unknown,
): value is HazardSnapshot {
  if (!isRecord(value)) return false

  if (
    value.schemaVersion !== 1 ||
    !isDate(value.savedAt) ||
    !isAvailable(value.context, isHazardContext)
  ) {
    return false
  }

  const hazards = value.context.data.hazards

  if (
    hazards.length !== 4 ||
    new Set(hazards.map(item => item.kind)).size !== 4
  ) {
    return false
  }

  if (value.report === null) return true

  return isAvailable(value.report, isOfficialReport)
}

function projectEnvelope<T, U>(
  envelope: Available<T>,
  project: (data: T) => U,
): Available<U> {
  return {
    status: envelope.status,
    data: project(envelope.data),
    source: {
      provider: envelope.source.provider,
      endpoint: envelope.source.endpoint,
      retrievedAt: envelope.source.retrievedAt,
      publishedAt: envelope.source.publishedAt,
    },
    expiresAt: envelope.expiresAt,
    error: null,
  }
}

function projectSnapshot(
  snapshot: HazardSnapshot,
): HazardSnapshot {
  return {
    schemaVersion: 1,
    savedAt: snapshot.savedAt,

    context: projectEnvelope(snapshot.context, data => ({
      location: {
        lat: data.location.lat,
        lng: data.location.lng,
      },
      province: data.province,
      city: data.city,
      hazards: data.hazards.map(item => ({
        kind: item.kind,
        coverage: item.coverage,
        officialClassification:
          item.officialClassification,
        officialObjectName:
          item.officialObjectName,
        volcanoCode: item.volcanoCode,
      })),
    })),

    report: snapshot.report
      ? projectEnvelope(snapshot.report, data => ({
          volcanoCode: data.volcanoCode,
          noticeNumber: data.noticeNumber,
          volcanoName: data.volcanoName,
          officialStatus: data.officialStatus,
          officialRecommendation:
            data.officialRecommendation,
          publishedAt: data.publishedAt,
          revisionKey: data.revisionKey,
        }))
      : null,
  }
}

export function asHistoricalSnapshot(
  snapshot: HazardSnapshot,
): HazardSnapshot {
  const projected = projectSnapshot(snapshot)

  return {
    ...projected,
    context: {
      ...projected.context,
      status: 'stale',
    },
    report: projected.report
      ? {
          ...projected.report,
          status: 'stale',
        }
      : null,
  }
}

export function getMatchingReport(
  snapshot: HazardSnapshot,
): Available<OfficialDisasterReport> | null {
  if (!snapshot.report) return null

  const code = snapshot.report.data.volcanoCode

  const matches = snapshot.context.data.hazards.some(
    item =>
      item.kind === 'volcano' &&
      item.coverage === 'identified' &&
      item.volcanoCode === code,
  )

  return matches ? snapshot.report : null
}

export function createHazardSnapshotStorage(
  resolveStorage: () => StorageBackend =
    () => globalThis.localStorage,
) {
  return {
    get(): HazardSnapshot | null {
      const raw = resolveStorage().getItem(
        HAZARD_SNAPSHOT_KEY,
      )

      if (raw === null) return null

      const parsed: unknown = JSON.parse(raw)

      if (!isHazardSnapshot(parsed)) {
        throw new Error(
          'Format informasi tersimpan tidak valid.',
        )
      }

      return asHistoricalSnapshot(parsed)
    },

    save(snapshot: HazardSnapshot): void {
      if (!isHazardSnapshot(snapshot)) {
        throw new Error(
          'Informasi tidak memenuhi format penyimpanan.',
        )
      }

      resolveStorage().setItem(
        HAZARD_SNAPSHOT_KEY,
        JSON.stringify(asHistoricalSnapshot(snapshot)),
      )
    },

    clear(): void {
      resolveStorage().removeItem(
        HAZARD_SNAPSHOT_KEY,
      )
    },
  }
}

export const hazardSnapshotStorage =
  createHazardSnapshotStorage()
