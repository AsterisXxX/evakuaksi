import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import type {
  PreparednessPlan,
} from '@evakuaksi/contracts'

import {
  createLocalStorageAdapter,
  isPreparednessPlan,
  PLAN_STORAGE_KEY,
} from '../../src/services/storage'

function makePlan(): PreparednessPlan {
  return {
    id: 'synthetic-plan-01',
    schemaVersion: 1,
    location: null,

    family: {
      elderly: false,
      children: true,
      mobilityAssistance: false,
      pets: false,
    },

    checklist: [{
      id: 'item-01',
      title: 'Synthetic checklist',
      reason: 'Synthetic reason',
      sources: [{
        title: 'Test source',
        url: 'https://example.com/',
        version: '1',
      }],
      state: 'pending',
      hazard: null,
    }],

    meetingPoint: 'Synthetic meeting point',

    contacts: [{
      id: 'contact-01',
      label: 'Synthetic contact',
      phone: '000000',
    }],

    observedRevisionKey: null,
    reviewedRevisionKey: null,
    reviewedAt: null,
    reviewRequired: false,
    updatedAt: '2026-12-11T12:00:00.000Z',
  }
}

const records = new Map<string, string>()

const storage = {
  getItem: vi.fn(
    (key: string) => records.get(key) ?? null,
  ),

  setItem: vi.fn(
    (key: string, value: string) => {
      records.set(key, value)
    },
  ),

  removeItem: vi.fn(
    (key: string) => {
      records.delete(key)
    },
  ),
}

const adapter = createLocalStorageAdapter(
  () => storage,
)

beforeEach(() => {
  records.clear()
  vi.clearAllMocks()
})

describe('Local persistence', () => {
  it('returns null for an empty storage', async () => {
    expect(await adapter.getPlan()).toBeNull()
  })

  it('round-trips a valid preparedness plan', async () => {
    const plan = makePlan()

    await adapter.savePlan(plan)

    expect(await adapter.getPlan()).toEqual(plan)
  })

  it('preserves a saved plan across adapter instances', async () => {
    const plan = makePlan()

    await adapter.savePlan(plan)

    const anotherAdapter =
      createLocalStorageAdapter(() => storage)

    expect(
      await anotherAdapter.getPlan(),
    ).toEqual(plan)
  })

  it('updates an existing preparedness plan', async () => {
    const plan = makePlan()

    await adapter.savePlan(plan)

    const updated = {
      ...plan,
      meetingPoint: 'Updated meeting point',
    }

    await adapter.savePlan(updated)

    expect(
      await adapter.getPlan(),
    ).toEqual(updated)
  })

  it('removes personal data without clearing unrelated storage', async () => {
    records.set('unrelated-app', 'preserved')

    await adapter.savePlan(makePlan())
    await adapter.clearPersonalData()

    expect(await adapter.getPlan()).toBeNull()
    expect(records.get('unrelated-app')).toBe(
      'preserved',
    )
  })

  it('supports repeated personal-data deletion', async () => {
    await adapter.clearPersonalData()
    await adapter.clearPersonalData()

    expect(await adapter.getPlan()).toBeNull()
  })

  it('rejects malformed JSON without silently deleting it', async () => {
    records.set(PLAN_STORAGE_KEY, '{invalid')

    await expect(
      adapter.getPlan(),
    ).rejects.toMatchObject({
      kind: 'CORRUPTED_DATA',
    })

    expect(records.get(PLAN_STORAGE_KEY)).toBe(
      '{invalid',
    )
  })

  it('rejects unsupported schema versions', async () => {
    records.set(
      PLAN_STORAGE_KEY,
      JSON.stringify({
        ...makePlan(),
        schemaVersion: 2,
      }),
    )

    await expect(
      adapter.getPlan(),
    ).rejects.toMatchObject({
      kind: 'CORRUPTED_DATA',
    })
  })

  it('rejects invalid coordinates before saving', async () => {
    const plan = {
      ...makePlan(),
      location: {
        lat: 100,
        lng: 0,
      },
    }

    await expect(
      adapter.savePlan(plan),
    ).rejects.toMatchObject({
      kind: 'INVALID_PLAN',
    })

    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('rejects duplicate checklist identifiers', () => {
    const plan = makePlan()

    plan.checklist.push({
      ...plan.checklist[0],
    })

    expect(
      isPreparednessPlan(plan),
    ).toBe(false)
  })

  it('rejects duplicate emergency contact identifiers', () => {
    const plan = makePlan()

    plan.contacts.push({
      ...plan.contacts[0],
    })

    expect(
      isPreparednessPlan(plan),
    ).toBe(false)
  })

  it('rejects malformed review timestamps', () => {
    expect(isPreparednessPlan({
      ...makePlan(),
      reviewedAt: 'invalid-date',
    })).toBe(false)
  })

  it('does not store extra properties outside canonical schema', async () => {
    const plan = makePlan()

    const extended = {
      ...plan,
      rawMagmaResponse: {
        synthetic: true,
      },
      family: {
        ...plan.family,
        extraPrivateData: 'not allowed',
      },
    }

    await adapter.savePlan(extended)

    expect(await adapter.getPlan()).toEqual(plan)

    const raw = records.get(PLAN_STORAGE_KEY)

    expect(raw).not.toContain('rawMagmaResponse')
    expect(raw).not.toContain('extraPrivateData')
  })

  it('reports storage write failures', async () => {
    const failing = createLocalStorageAdapter(() => ({
      ...storage,
      setItem() {
        throw new Error('Quota exceeded')
      },
    }))

    await expect(
      failing.savePlan(makePlan()),
    ).rejects.toMatchObject({
      kind: 'WRITE_FAILED',
    })
  })

  it('reports storage read failures', async () => {
    const failing = createLocalStorageAdapter(() => ({
      ...storage,
      getItem() {
        throw new Error('Read denied')
      },
    }))

    await expect(
      failing.getPlan(),
    ).rejects.toMatchObject({
      kind: 'READ_FAILED',
    })
  })

  it('reports storage deletion failures', async () => {
    const failing = createLocalStorageAdapter(() => ({
      ...storage,
      removeItem() {
        throw new Error('Delete denied')
      },
    }))

    await expect(
      failing.clearPersonalData(),
    ).rejects.toMatchObject({
      kind: 'DELETE_FAILED',
    })
  })

  it('performs no network requests', async () => {
    const fetchMock = vi.fn()

    vi.stubGlobal('fetch', fetchMock)

    try {
      await adapter.savePlan(makePlan())
      await adapter.getPlan()
      await adapter.clearPersonalData()

      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
