import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  createHazardSnapshotStorage,
  asHistoricalSnapshot,
  getMatchingReport,
  isHazardSnapshot,
  HAZARD_SNAPSHOT_KEY,
  type HazardSnapshot,
} from '../../src/services/storage/hazardSnapshot'

import {
  createLocalStorageAdapter,
  PLAN_STORAGE_KEY,
} from '../../src/services/storage/localStorageAdapter'

function memoryStorage() {
  const values = new Map<string, string>()

  return {
    getItem(key: string) {
      return values.get(key) ?? null
    },

    setItem(key: string, value: string) {
      values.set(key, value)
    },

    removeItem(key: string) {
      values.delete(key)
    },
  }
}

function sample(): HazardSnapshot {
  const source = {
    provider: 'MAGMA Indonesia, PVMBG' as const,
    endpoint: 'SYNTHETIC TEST FIXTURE - NOT LIVE',
    retrievedAt: '2026-12-12T10:00:00Z',
    publishedAt: null,
  }

  return {
    schemaVersion: 1,
    savedAt: '2026-12-12T10:01:00Z',

    context: {
      status: 'fresh',
      source: { ...source },
      expiresAt: '2026-12-12T10:05:00Z',
      error: null,

      data: {
        location: {
          lat: -7.542,
          lng: 110.446,
        },

        province: 'CONTOH',
        city: 'CONTOH',

        hazards: [
          {
            kind: 'volcano',
            coverage: 'identified',
            officialClassification: null,
            officialObjectName: 'GUNUNG CONTOH',
            volcanoCode: 'DEMO',
          },
          ...(
            [
              'earthquake',
              'tsunami',
              'ground_movement',
            ] as const
          ).map(kind => ({
            kind,
            coverage: 'unknown' as const,
            officialClassification: null,
            officialObjectName: null,
            volcanoCode: null,
          })),
        ],
      },
    },

    report: {
      status: 'fresh',
      source: { ...source },
      expiresAt: '2026-12-12T10:05:00Z',
      error: null,

      data: {
        volcanoCode: 'DEMO',
        noticeNumber: null,
        volcanoName: 'GUNUNG CONTOH',
        officialStatus: 'CONTOH',
        officialRecommendation:
          'SYNTHETIC RECOMMENDATION',
        publishedAt: null,
        revisionKey: 'synthetic-revision-v1',
      },
    },
  }
}

describe('Hazard snapshot persistence', () => {
  it('returns null when no snapshot exists', () => {
    const storage = memoryStorage()
    const adapter =
      createHazardSnapshotStorage(() => storage)

    expect(adapter.get()).toBeNull()
  })

  it('accepts a valid snapshot', () => {
    expect(isHazardSnapshot(sample())).toBe(true)
  })

  it('restores context and report as stale', () => {
    const storage = memoryStorage()
    const adapter =
      createHazardSnapshotStorage(() => storage)

    adapter.save(sample())

    expect(adapter.get()?.context.status)
      .toBe('stale')

    expect(adapter.get()?.report?.status)
      .toBe('stale')
  })

  it('preserves original source and expiry', () => {
    const input = sample()
    const historical =
      asHistoricalSnapshot(input)

    expect(historical.context.source)
      .toEqual(input.context.source)

    expect(historical.context.expiresAt)
      .toBe(input.context.expiresAt)

    expect(historical.report?.source)
      .toEqual(input.report?.source)

    expect(historical.report?.expiresAt)
      .toBe(input.report?.expiresAt)

    expect(historical.savedAt)
      .toBe(input.savedAt)
  })

  it('does not mutate the online input', () => {
    const input = sample()

    asHistoricalSnapshot(input)

    expect(input.context.status).toBe('fresh')
    expect(input.report?.status).toBe('fresh')
  })

  it('retains exact coordinates', () => {
    const storage = memoryStorage()
    const adapter =
      createHazardSnapshotStorage(() => storage)

    const input = sample()

    adapter.save(input)

    expect(adapter.get()?.context.data.location)
      .toEqual(input.context.data.location)
  })

  it('supports a snapshot without a report', () => {
    const storage = memoryStorage()
    const adapter =
      createHazardSnapshotStorage(() => storage)

    adapter.save({
      ...sample(),
      report: null,
    })

    expect(adapter.get()?.report).toBeNull()
  })

  it('rejects incompatible schema versions', () => {
    expect(isHazardSnapshot({
      ...sample(),
      schemaVersion: 2,
    })).toBe(false)
  })

  it('rejects invalid saved timestamps', () => {
    expect(isHazardSnapshot({
      ...sample(),
      savedAt: 'invalid',
    })).toBe(false)
  })

  it('rejects incomplete hazard domains', () => {
    const input = sample()
    input.context.data.hazards.pop()

    expect(isHazardSnapshot(input)).toBe(false)
  })

  it('rejects duplicate hazard domains', () => {
    const input = sample()

    input.context.data.hazards[3] =
      input.context.data.hazards[0]

    expect(isHazardSnapshot(input)).toBe(false)
  })

  it('rejects unavailable context', () => {
    expect(isHazardSnapshot({
      ...sample(),
      context: {
        status: 'unavailable',
        data: null,
        source: null,
        expiresAt: null,
        error: {
          code: 'UPSTREAM_UNAVAILABLE',
          message: 'Offline',
        },
      },
    })).toBe(false)
  })

  it('accepts matching volcano report', () => {
    const input = sample()

    expect(getMatchingReport(input))
      .toEqual(input.report)
  })

  it('excludes unrelated reports from engine input', () => {
    const input = sample()

    if (!input.report) {
      throw new Error('Missing test report')
    }

    input.report.data.volcanoCode = 'OTHER'

    expect(getMatchingReport(input)).toBeNull()
  })

  it('excludes reports for unknown coverage', () => {
    const input = sample()

    input.context.data.hazards[0].coverage =
      'unknown'

    expect(getMatchingReport(input)).toBeNull()
  })

  it('returns null when no report exists', () => {
    expect(getMatchingReport({
      ...sample(),
      report: null,
    })).toBeNull()
  })

  it('replaces the previous snapshot', () => {
    const storage = memoryStorage()
    const adapter =
      createHazardSnapshotStorage(() => storage)

    adapter.save(sample())

    const next = sample()

    next.context.data.location = {
      lat: -6.4,
      lng: 106.8,
    }

    next.report = null

    adapter.save(next)

    expect(adapter.get()?.context.data.location)
      .toEqual(next.context.data.location)

    expect(adapter.get()?.report).toBeNull()
  })

  it('rejects corrupted stored JSON', () => {
    const storage = memoryStorage()

    storage.setItem(
      HAZARD_SNAPSHOT_KEY,
      '{broken',
    )

    const adapter =
      createHazardSnapshotStorage(() => storage)

    expect(() => adapter.get()).toThrow()
  })

  it('rejects corrupted stored schema', () => {
    const storage = memoryStorage()

    storage.setItem(
      HAZARD_SNAPSHOT_KEY,
      JSON.stringify({ schemaVersion: 9 }),
    )

    const adapter =
      createHazardSnapshotStorage(() => storage)

    expect(() => adapter.get()).toThrow()
  })

  it('does not replace valid storage with invalid input', () => {
    const storage = memoryStorage()
    const adapter =
      createHazardSnapshotStorage(() => storage)

    adapter.save(sample())

    const previous =
      storage.getItem(HAZARD_SNAPSHOT_KEY)

    const invalid = sample()
    invalid.context.data.hazards = []

    expect(() => adapter.save(invalid)).toThrow()

    expect(storage.getItem(HAZARD_SNAPSHOT_KEY))
      .toBe(previous)
  })

  it('projects only approved fields', () => {
    const storage = memoryStorage()
    const adapter =
      createHazardSnapshotStorage(() => storage)

    const input = {
      ...sample(),
      unexpectedField: 'not permitted',
    }

    adapter.save(input)

    const raw =
      storage.getItem(HAZARD_SNAPSHOT_KEY)

    expect(raw).not.toContain('unexpectedField')
    expect(raw).not.toContain('not permitted')
  })

  it('surfaces storage access failure', () => {
    const adapter =
      createHazardSnapshotStorage(() => {
        throw new Error('Storage unavailable')
      })

    expect(() => adapter.get()).toThrow()
  })

  it('surfaces write failure', () => {
    const storage = memoryStorage()

    const adapter =
      createHazardSnapshotStorage(() => ({
        ...storage,
        setItem() {
          throw new Error('Quota exceeded')
        },
      }))

    expect(() => adapter.save(sample())).toThrow()
  })

  it('surfaces delete failure', () => {
    const storage = memoryStorage()

    const adapter =
      createHazardSnapshotStorage(() => ({
        ...storage,
        removeItem() {
          throw new Error('Delete failed')
        },
      }))

    expect(() => adapter.clear()).toThrow()
  })

  it('clears snapshot without deleting the plan', () => {
    const storage = memoryStorage()
    const adapter =
      createHazardSnapshotStorage(() => storage)

    storage.setItem(
      PLAN_STORAGE_KEY,
      'existing-plan',
    )

    adapter.save(sample())
    adapter.clear()

    expect(adapter.get()).toBeNull()

    expect(storage.getItem(PLAN_STORAGE_KEY))
      .toBe('existing-plan')
  })

  it('globally deletes both personal records', async () => {
    const storage = memoryStorage()

    storage.setItem(
      PLAN_STORAGE_KEY,
      'existing-plan',
    )

    storage.setItem(
      'unrelated-storage',
      'preserve',
    )

    const snapshot =
      createHazardSnapshotStorage(() => storage)

    snapshot.save(sample())

    const plans =
      createLocalStorageAdapter(() => storage)

    await plans.clearPersonalData()

    expect(storage.getItem(PLAN_STORAGE_KEY))
      .toBeNull()

    expect(storage.getItem(HAZARD_SNAPSHOT_KEY))
      .toBeNull()

    expect(storage.getItem('unrelated-storage'))
      .toBe('preserve')
  })
})
