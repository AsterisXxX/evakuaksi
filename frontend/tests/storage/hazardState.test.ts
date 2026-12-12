import {
  describe,
  expect,
  it,
} from 'vitest'

import {
  createHazardState,
  selectEngineHazards,
} from '../../src/services/storage/hazardState'

import {
  createHazardSnapshotStorage,
  type HazardSnapshot,
} from '../../src/services/storage/hazardSnapshot'

function setup() {
  const values = new Map<string, string>()

  const storage = createHazardSnapshotStorage(
    () => ({
      getItem: key => values.get(key) ?? null,

      setItem: (key, value) => {
        values.set(key, value)
      },

      removeItem: key => {
        values.delete(key)
      },
    }),
  )

  return {
    storage,
    store: createHazardState(storage),
    values,
  }
}

function sample(): HazardSnapshot {
  const source = {
    provider: 'MAGMA Indonesia, PVMBG' as const,
    endpoint: 'SYNTHETIC TEST FIXTURE - NOT LIVE',
    retrievedAt: new Date().toISOString(),
    publishedAt: null,
  }

  const expiresAt =
    new Date(Date.now() + 300000).toISOString()

  return {
    schemaVersion: 1,
    savedAt: new Date().toISOString(),

    context: {
      status: 'fresh',
      source,
      expiresAt,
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
      source,
      expiresAt,
      error: null,

      data: {
        volcanoCode: 'DEMO',
        noticeNumber: null,
        volcanoName: 'GUNUNG CONTOH',
        officialStatus: 'CONTOH',
        officialRecommendation: 'SYNTHETIC',
        publishedAt: null,
        revisionKey: 'synthetic-revision',
      },
    },
  }
}

describe('Shared hazard state', () => {
  it('starts without hazard context', () => {
    const { store } = setup()

    expect(store.getState().context).toBeNull()
    expect(store.getState().report).toBeNull()
  })

  it('does not persist automatically', () => {
    const { store, values } = setup()

    const input = sample()

    store.setContext(input.context)
    store.setReport(input.report)

    expect(values.size).toBe(0)
  })

  it('shares the current lookup with subscribers', () => {
    const { store } = setup()
    let notifications = 0

    const unsubscribe = store.subscribe(() => {
      notifications += 1
    })

    store.setContext(sample().context)

    expect(notifications).toBe(1)

    unsubscribe()

    store.setReport(sample().report)

    expect(notifications).toBe(1)
  })

  it('invalidates the previous report on context change', () => {
    const { store } = setup()
    const input = sample()

    store.setContext(input.context)
    store.setReport(input.report)

    store.setContext(sample().context)

    expect(store.getState().report).toBeNull()
  })

  it('persists only after explicit save', () => {
    const { store, storage } = setup()

    store.setContext(sample().context)

    expect(store.save()).toBe(true)
    expect(storage.get()).not.toBeNull()
  })

  it('restores saved information into a new store', () => {
    const { store, storage } = setup()
    const input = sample()

    store.setContext(input.context)
    store.setReport(input.report)

    store.save()

    const next = createHazardState(storage)

    expect(next.restore()).toBe(true)
    expect(next.getState().restored).toBe(true)
    expect(next.getState().context?.status)
      .toBe('stale')
    expect(next.getState().report?.status)
      .toBe('stale')
  })

  it('supplies matching live data to P03', () => {
    const { store } = setup()
    const input = sample()

    store.setContext(input.context)
    store.setReport(input.report)

    const selected =
      selectEngineHazards(store.getState(), true)

    expect(selected?.context.status).toBe('fresh')
    expect(selected?.report?.status).toBe('fresh')
  })

  it('marks online data stale when offline', () => {
    const { store } = setup()
    const input = sample()

    store.setContext(input.context)
    store.setReport(input.report)

    const selected =
      selectEngineHazards(store.getState(), false)

    expect(selected?.context.status).toBe('stale')
    expect(selected?.report?.status).toBe('stale')
  })

  it('does not upgrade restored data to fresh', () => {
    const { store } = setup()
    const input = sample()

    store.setContext(input.context)
    store.setReport(input.report)

    store.save()
    store.restore()

    const selected =
      selectEngineHazards(store.getState(), true)

    expect(selected?.context.status).toBe('stale')
    expect(selected?.report?.status).toBe('stale')
  })

  it('recognizes context expiration', () => {
    const { store } = setup()
    const input = sample()

    store.setContext(input.context)
    store.setReport(input.report)

    const selected = selectEngineHazards(
      store.getState(),
      true,
      Date.parse(input.context.expiresAt) + 1,
    )

    expect(selected?.context.status).toBe('stale')
    expect(selected?.report?.status).toBe('stale')
  })

  it('excludes unrelated reports from P03', () => {
    const { store } = setup()
    const input = sample()

    if (!input.report) {
      throw new Error('Missing fixture report')
    }

    input.report.data.volcanoCode = 'OTHER'

    store.setContext(input.context)
    store.setReport(input.report)

    const selected =
      selectEngineHazards(store.getState(), true)

    expect(selected?.report).toBeNull()
  })

  it('does not produce engine input without context', () => {
    const { store } = setup()

    expect(
      selectEngineHazards(store.getState(), true),
    ).toBeNull()
  })

  it('clears persisted and in-memory information', () => {
    const { store, storage } = setup()

    store.setContext(sample().context)
    store.save()

    expect(store.clearSaved()).toBe(true)

    expect(storage.get()).toBeNull()
    expect(store.getState().context).toBeNull()
    expect(store.getState().report).toBeNull()
    expect(store.getState().savedAt).toBeNull()
  })

  it('refuses save without available context', () => {
    const { store } = setup()

    expect(store.save()).toBe(false)
  })

  it('surfaces persistence write failures', () => {
    const store = createHazardState({
      get: () => null,

      save: () => {
        throw new Error('Storage failure')
      },

      clear: () => {},
    })

    store.setContext(sample().context)

    expect(store.save()).toBe(false)

    expect(store.getState().storageError)
      .not.toBeNull()
  })

  it('surfaces deletion failure without claiming success', () => {
    const store = createHazardState({
      get: () => sample(),
      save: () => {},

      clear: () => {
        throw new Error('Delete failure')
      },
    })

    store.restore()

    expect(store.clearSaved()).toBe(false)
    expect(store.getState().context).not.toBeNull()
    expect(store.getState().storageError)
      .not.toBeNull()
  })
})

describe('Shared state safety hardening', () => {
  it('does not restore freshness after disconnection', () => {
    const { store } = setup()
    const input = sample()

    store.setContext(input.context)
    store.setReport(input.report)

    store.markDisconnected()

    const selected =
      selectEngineHazards(store.getState(), true)

    expect(selected?.context.status).toBe('stale')
    expect(selected?.report?.status).toBe('stale')
  })

  it('invalidates consumers on global reset', () => {
    const { store } = setup()

    store.setContext(sample().context)

    let resets = 0

    const unsubscribe = store.subscribeReset(() => {
      resets += 1
    })

    store.resetAll()

    expect(resets).toBe(1)
    expect(store.getState().context).toBeNull()

    unsubscribe()
  })

  it('notifies consumers after successful deletion', () => {
    const { store } = setup()

    store.setContext(sample().context)
    store.save()

    let resets = 0

    store.subscribeReset(() => {
      resets += 1
    })

    expect(store.clearSaved()).toBe(true)
    expect(resets).toBe(1)
    expect(store.getState().context).toBeNull()
  })
})
