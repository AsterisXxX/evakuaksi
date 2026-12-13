import {
  describe,
  expect,
  it,
} from 'vitest'

import type {
  Envelope,
  HazardContext,
  OfficialDisasterReport,
  PreparednessPlan,
} from '@evakuaksi/contracts'

import {
  createLocalStorageAdapter,
  isPreparednessPlan,
} from '../../src/services/storage'

import {
  buildPreparednessSpeechText,
  confirmPlanReview,
  createEmptyPlan,
  defaultFamilyProfile,
  evaluatePreparedness,
  isReportEligibleForRevision,
  mergePreparednessPlan,
  summarizeChecklist,
  toggleChecklistItem,
} from '../../src/features/preparedness/ruleEngine'

const NOW = Date.parse('2026-12-13T05:00:00.000Z')
const FUTURE = '2026-12-13T05:10:00.000Z'
const PAST = '2026-12-13T04:50:00.000Z'

function makeContext(overrides?: {
  status?: 'fresh' | 'stale' | 'unavailable'
  expiresAt?: string
  volcanoCoverage?: 'identified' | 'not_identified' | 'unknown'
  earthquakeCoverage?: 'identified' | 'not_identified' | 'unknown'
}): Envelope<HazardContext> {
  const status = overrides?.status ?? 'fresh'

  if (status === 'unavailable') {
    return {
      status: 'unavailable',
      data: null,
      source: null,
      expiresAt: null,
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Unavailable in test',
      },
    }
  }

  return {
    status,
    expiresAt: overrides?.expiresAt ?? FUTURE,
    error: null,
    source: {
      provider: 'MAGMA Indonesia, PVMBG',
      endpoint: 'SYNTHETIC TEST FIXTURE - NOT LIVE',
      retrievedAt: '2026-12-13T05:00:00.000Z',
      publishedAt: null,
    },
    data: {
      location: { lat: -7.542, lng: 110.446 },
      province: 'CONTOH',
      city: 'CONTOH',
      hazards: [
        {
          kind: 'volcano',
          coverage: overrides?.volcanoCoverage ?? 'identified',
          officialClassification: null,
          officialObjectName: 'GUNUNG CONTOH',
          volcanoCode: 'DEMO',
        },
        {
          kind: 'earthquake',
          coverage: overrides?.earthquakeCoverage ?? 'unknown',
          officialClassification: null,
          officialObjectName: null,
          volcanoCode: null,
        },
        {
          kind: 'tsunami',
          coverage: 'not_identified',
          officialClassification: null,
          officialObjectName: null,
          volcanoCode: null,
        },
        {
          kind: 'ground_movement',
          coverage: 'unknown',
          officialClassification: null,
          officialObjectName: null,
          volcanoCode: null,
        },
      ],
    },
  }
}

function makeReport(overrides?: {
  status?: 'fresh' | 'stale' | 'unavailable'
  expiresAt?: string
  volcanoCode?: string
  revisionKey?: string
  officialRecommendation?: string | null
  publishedAt?: string | null
}): Envelope<OfficialDisasterReport> {
  const status = overrides?.status ?? 'fresh'

  if (status === 'unavailable') {
    return {
      status: 'unavailable',
      data: null,
      source: null,
      expiresAt: null,
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'Unavailable in test',
      },
    }
  }

  return {
    status,
    expiresAt: overrides?.expiresAt ?? FUTURE,
    error: null,
    source: {
      provider: 'MAGMA Indonesia, PVMBG',
      endpoint: 'SYNTHETIC TEST FIXTURE - NOT LIVE',
      retrievedAt: '2026-12-13T05:00:00.000Z',
      publishedAt: overrides?.publishedAt ?? '2026-12-13T04:55:00.000Z',
    },
    data: {
      volcanoCode: overrides?.volcanoCode ?? 'DEMO',
      noticeNumber: '1',
      volcanoName: 'GUNUNG CONTOH',
      officialStatus: 'Level II - Waspada (Ilustrasi)',
      officialRecommendation:
        overrides && 'officialRecommendation' in overrides
          ? overrides.officialRecommendation ?? null
          : 'FIXTURE SINTETIS — ikuti arahan petugas berwenang.',
      publishedAt: overrides?.publishedAt ?? '2026-12-13T04:55:00.000Z',
      revisionKey: overrides?.revisionKey ?? 'demo-1',
    },
  }
}

describe('P03 deterministic preparedness rule engine', () => {
  it('generates baseline items when MAGMA context is unavailable', () => {
    const output = evaluatePreparedness(
      {
        context: makeContext({ status: 'unavailable' }),
        report: null,
        family: defaultFamilyProfile(),
        previousPlan: null,
      },
      NOW,
    )

    expect(output.checklist.length).toBeGreaterThanOrEqual(4)
    expect(output.checklist.every(item => item.hazard === null)).toBe(true)
    expect(output.observedRevisionKey).toBeNull()
    expect(output.reviewRequired).toBe(false)
  })

  it('adds deterministic items for selected family profile flags and preserves done states', () => {
    const initial = createEmptyPlan('2026-12-13T05:00:00.000Z')
    const checked = toggleChecklistItem(initial, 'base-go-bag')

    const family = {
      elderly: true,
      children: true,
      mobilityAssistance: true,
      pets: true,
    }

    const output = evaluatePreparedness(
      {
        context: makeContext({ status: 'unavailable' }),
        report: null,
        family,
        previousPlan: checked,
      },
      NOW,
    )

    const ids = new Set(output.checklist.map(item => item.id))
    expect(ids.has('family-elderly-medicine')).toBe(true)
    expect(ids.has('family-children-supplies')).toBe(true)
    expect(ids.has('family-mobility-gear')).toBe(true)
    expect(ids.has('family-pets-kit')).toBe(true)

    const goBag = output.checklist.find(item => item.id === 'base-go-bag')
    expect(goBag?.state).toBe('done')
  })

  it('adds hazard-specific items only for fresh identified hazards', () => {
    const output = evaluatePreparedness(
      {
        context: makeContext({
          status: 'fresh',
          volcanoCoverage: 'identified',
          earthquakeCoverage: 'identified',
        }),
        report: makeReport({ revisionKey: 'demo-1' }),
        family: defaultFamilyProfile(),
        previousPlan: null,
      },
      NOW,
    )

    const volcanoItems = output.checklist.filter(
      item => item.hazard === 'volcano',
    )
    const earthquakeItems = output.checklist.filter(
      item => item.hazard === 'earthquake',
    )
    const tsunamiItems = output.checklist.filter(
      item => item.hazard === 'tsunami',
    )

    expect(volcanoItems.length).toBeGreaterThan(0)
    expect(earthquakeItems.length).toBeGreaterThan(0)
    expect(tsunamiItems.length).toBe(0)
    expect(output.observedRevisionKey).toBe('demo-1')
    expect(output.reviewRequired).toBe(false)
  })

  it('does not generate new hazard-specific items from stale or expired context', () => {
    const staleByStatus = evaluatePreparedness(
      {
        context: makeContext({ status: 'stale' }),
        report: null,
        family: defaultFamilyProfile(),
        previousPlan: null,
      },
      NOW,
    )

    const staleByExpiry = evaluatePreparedness(
      {
        context: makeContext({ status: 'fresh', expiresAt: PAST }),
        report: null,
        family: defaultFamilyProfile(),
        previousPlan: null,
      },
      NOW,
    )

    expect(staleByStatus.checklist.some(item => item.hazard !== null)).toBe(
      false,
    )
    expect(staleByExpiry.checklist.some(item => item.hazard !== null)).toBe(
      false,
    )
  })
})

describe('P03 Adaptive Readiness Tracker revision rules', () => {
  it('flags reviewRequired and marks relevant done items as review when revisionKey changes', () => {
    const context = makeContext({ status: 'fresh' })
    const reportV1 = makeReport({ revisionKey: 'demo-1' })

    const out1 = evaluatePreparedness(
      {
        context,
        report: reportV1,
        family: defaultFamilyProfile(),
        previousPlan: null,
      },
      NOW,
    )

    let plan = mergePreparednessPlan(null, {
      family: defaultFamilyProfile(),
      engineOutput: out1,
      nowIso: '2026-12-13T05:00:00.000Z',
    })
    plan = confirmPlanReview(plan, '2026-12-13T05:00:00.000Z')
    plan = toggleChecklistItem(plan, 'hazard-volcano-mask')
    plan = toggleChecklistItem(plan, 'base-meeting-point')

    const reportV2 = makeReport({ revisionKey: 'demo-2' })
    const out2 = evaluatePreparedness(
      {
        context,
        report: reportV2,
        family: defaultFamilyProfile(),
        previousPlan: plan,
      },
      NOW,
    )

    expect(out2.observedRevisionKey).toBe('demo-2')
    expect(out2.reviewRequired).toBe(true)

    const maskItem = out2.checklist.find(i => i.id === 'hazard-volcano-mask')
    const meetingItem = out2.checklist.find(i => i.id === 'base-meeting-point')
    expect(maskItem?.state).toBe('review')
    expect(meetingItem?.state).toBe('review')

    const updatedPlan = mergePreparednessPlan(plan, {
      family: plan.family,
      engineOutput: out2,
      nowIso: '2026-12-13T05:05:00.000Z',
    })
    const confirmed = confirmPlanReview(
      updatedPlan,
      '2026-12-13T05:06:00.000Z',
    )

    expect(confirmed.reviewRequired).toBe(false)
    expect(confirmed.reviewedRevisionKey).toBe('demo-2')
    expect(
      confirmed.checklist.every(item => item.state !== 'review'),
    ).toBe(true)
  })

  it('does not trigger revision from timestamp changes alone when revisionKey is unchanged', () => {
    const context = makeContext({ status: 'fresh' })
    const report1 = makeReport({
      revisionKey: 'demo-1',
      publishedAt: '2026-12-13T04:00:00.000Z',
    })

    const out1 = evaluatePreparedness(
      {
        context,
        report: report1,
        family: defaultFamilyProfile(),
        previousPlan: null,
      },
      NOW,
    )

    const plan = confirmPlanReview(
      mergePreparednessPlan(null, {
        family: defaultFamilyProfile(),
        engineOutput: out1,
      }),
    )

    const report1LaterTimestamp = makeReport({
      revisionKey: 'demo-1',
      publishedAt: '2026-12-13T04:59:00.000Z',
    })

    const out2 = evaluatePreparedness(
      {
        context,
        report: report1LaterTimestamp,
        family: plan.family,
        previousPlan: plan,
      },
      NOW,
    )

    expect(out2.reviewRequired).toBe(false)
  })

  it('rejects revision eligibility when recommendation is null, report is stale, or volcano mismatches', () => {
    const context = makeContext({ status: 'fresh' })

    expect(
      isReportEligibleForRevision(
        context,
        makeReport({ officialRecommendation: null }),
        NOW,
      ),
    ).toBe(false)

    expect(
      isReportEligibleForRevision(
        context,
        makeReport({ status: 'stale' }),
        NOW,
      ),
    ).toBe(false)

    expect(
      isReportEligibleForRevision(
        context,
        makeReport({ volcanoCode: 'OTHER' }),
        NOW,
      ),
    ).toBe(false)
  })
})

describe('P03 storage coordination and accessibility summary', () => {
  it('preserves P04 meetingPoint, location, and contacts when saving P03 updates', async () => {
    const storeMap = new Map<string, string>()
    const adapter = createLocalStorageAdapter(() => ({
      getItem: k => storeMap.get(k) ?? null,
      setItem: (k, v) => {
        storeMap.set(k, v)
      },
      removeItem: k => {
        storeMap.delete(k)
      },
    }))

    const p04Plan: PreparednessPlan = {
      ...createEmptyPlan('2026-12-13T05:00:00.000Z'),
      id: 'shared-plan-id',
      location: { lat: -7.542, lng: 110.446 },
      meetingPoint: 'Balai Desa Aman',
      contacts: [
        { id: 'c1', label: 'BPBD Sleman', phone: '0274-0000' },
      ],
    }

    const out = evaluatePreparedness(
      {
        context: makeContext({ status: 'fresh' }),
        report: makeReport({ revisionKey: 'demo-1' }),
        family: { ...p04Plan.family, elderly: true },
        previousPlan: p04Plan,
      },
      NOW,
    )

    const merged = mergePreparednessPlan(p04Plan, {
      family: { ...p04Plan.family, elderly: true },
      engineOutput: out,
      nowIso: '2026-12-13T05:01:00.000Z',
    })

    expect(isPreparednessPlan(merged)).toBe(true)
    await adapter.savePlan(merged)

    const reloaded = await adapter.getPlan()
    expect(reloaded?.id).toBe('shared-plan-id')
    expect(reloaded?.meetingPoint).toBe('Balai Desa Aman')
    expect(reloaded?.location).toEqual({ lat: -7.542, lng: 110.446 })
    expect(reloaded?.contacts).toHaveLength(1)

    const summary = summarizeChecklist(merged.checklist)
    expect(summary.total).toBe(merged.checklist.length)

    const speech = buildPreparednessSpeechText(
      merged,
      summary,
      makeReport().data,
    )
    expect(speech).toContain('MAGMA Indonesia, PVMBG')
    expect(speech).toContain('bukan merupakan kanal peringatan resmi PVMBG')
  })
})

describe('P03 integration safety regression', () => {
  it('does not repeatedly invalidate completed items for the same revision', () => {
    const context = makeContext()
    const family = defaultFamilyProfile()

    const first = evaluatePreparedness(
      {
        context,
        report: makeReport({ revisionKey: 'revision-a' }),
        family,
        previousPlan: null,
      },
      NOW,
    )

    let plan = mergePreparednessPlan(null, {
      family,
      engineOutput: first,
    })

    plan = confirmPlanReview(plan)
    plan = toggleChecklistItem(plan, 'hazard-volcano-mask')

    const secondReport = makeReport({
      revisionKey: 'revision-b',
    })

    const second = evaluatePreparedness(
      {
        context,
        report: secondReport,
        family,
        previousPlan: plan,
      },
      NOW,
    )

    plan = mergePreparednessPlan(plan, {
      family,
      engineOutput: second,
    })

    expect(plan.reviewRequired).toBe(true)

    plan = toggleChecklistItem(
      plan,
      'hazard-volcano-mask',
    )

    const repeated = evaluatePreparedness(
      {
        context,
        report: secondReport,
        family,
        previousPlan: plan,
      },
      NOW,
    )

    expect(repeated.reviewRequired).toBe(true)

    expect(
      repeated.checklist.find(
        item => item.id === 'hazard-volcano-mask',
      )?.state,
    ).toBe('done')
  })

  it('requires location-sensitive items to be reviewed for a different fresh location', () => {
    const context = makeContext()
    const family = defaultFamilyProfile()

    if (context.status === 'unavailable') {
      throw new Error('Missing fixture context')
    }

    const initial = evaluatePreparedness(
      {
        context,
        report: null,
        family,
        previousPlan: null,
      },
      NOW,
    )

    let plan = mergePreparednessPlan(null, {
      family,
      engineOutput: initial,
      location: context.data.location,
    })

    plan = toggleChecklistItem(
      plan,
      'hazard-volcano-mask',
    )

    plan = toggleChecklistItem(
      plan,
      'base-meeting-point',
    )

    plan = toggleChecklistItem(
      plan,
      'base-go-bag',
    )

    const differentLocation = {
      ...context,
      data: {
        ...context.data,
        location: { lat: -6.4, lng: 106.8 },
      },
    }

    const output = evaluatePreparedness(
      {
        context: differentLocation,
        report: null,
        family,
        previousPlan: plan,
      },
      NOW,
    )

    const state = (id: string) =>
      output.checklist.find(item => item.id === id)?.state

    expect(state('hazard-volcano-mask')).toBe('review')
    expect(state('base-meeting-point')).toBe('review')
    expect(state('base-go-bag')).toBe('done')
  })

  it('binds the saved plan to the selected location without removing family fields', () => {
    const initial = {
      ...createEmptyPlan(),
      meetingPoint: 'SYNTHETIC MEETING POINT',
      contacts: [
        {
          id: 'fixture-contact',
          label: 'SYNTHETIC',
          phone: '0000',
        },
      ],
    }

    const location = {
      lat: -7.542,
      lng: 110.446,
    }

    const next = mergePreparednessPlan(initial, {
      family: initial.family,
      location,
      engineOutput: {
        checklist: initial.checklist,
        observedRevisionKey: null,
        reviewRequired: false,
      },
    })

    expect(next.location).toEqual(location)
    expect(next.meetingPoint).toBe(initial.meetingPoint)
    expect(next.contacts).toEqual(initial.contacts)
    expect(isPreparednessPlan(next)).toBe(true)
  })

  it('rejects blank official recommendations for revision tracking', () => {
    expect(
      isReportEligibleForRevision(
        makeContext(),
        makeReport({
          officialRecommendation: '   ',
        }),
        NOW,
      ),
    ).toBe(false)
  })

  it('rejects stale context even with a fresh matching report', () => {
    expect(
      isReportEligibleForRevision(
        makeContext({ status: 'stale' }),
        makeReport(),
        NOW,
      ),
    ).toBe(false)
  })
})

describe('P03 browser persistence reproduction', () => {
  it('preserves selective invalidation across explicit save and reload', async () => {
    const storage = new Map<string, string>()

    const adapter = createLocalStorageAdapter(() => ({
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => {
        storage.set(key, value)
      },
      removeItem: key => {
        storage.delete(key)
      },
    }))

    const context = makeContext()

    if (context.status === 'unavailable') {
      throw new Error('Fixture context unavailable')
    }

    const derive = (
      base: PreparednessPlan,
      revision: string,
    ) => {
      const output = evaluatePreparedness(
        {
          context,
          report: makeReport({
            revisionKey: revision,
          }),
          family: base.family,
          previousPlan: base,
        },
        NOW,
      )

      return mergePreparednessPlan(base, {
        family: base.family,
        engineOutput: output,
        location: context.data.location,
        nowIso: base.updatedAt,
      })
    }

    let v1 = derive(createEmptyPlan(), 'demo-1')

    v1 = confirmPlanReview(v1)

    for (const id of [
      'base-go-bag',
      'base-meeting-point',
      'base-emergency-contacts',
    ]) {
      v1 = toggleChecklistItem(v1, id)
    }

    await adapter.savePlan(v1)

    const persistedV1 = await adapter.getPlan()

    if (!persistedV1) {
      throw new Error('V1 persistence failed')
    }

    expect(persistedV1.observedRevisionKey)
      .toBe('demo-1')

    expect(persistedV1.reviewedRevisionKey)
      .toBe('demo-1')

    const v2 = derive(persistedV1, 'demo-2')

    expect(v2.observedRevisionKey).toBe('demo-2')
    expect(v2.reviewedRevisionKey).toBe('demo-1')
    expect(v2.reviewRequired).toBe(true)

    const state = (
      plan: PreparednessPlan,
      id: string,
    ) => plan.checklist.find(
      item => item.id === id,
    )?.state

    expect(state(v2, 'base-meeting-point'))
      .toBe('review')

    expect(state(v2, 'base-go-bag'))
      .toBe('done')

    expect(state(v2, 'base-emergency-contacts'))
      .toBe('done')

    expect(state(v2, 'hazard-volcano-mask'))
      .toBe('pending')

    await adapter.savePlan(v2)

    const persistedV2 = await adapter.getPlan()

    if (!persistedV2) {
      throw new Error('V2 persistence failed')
    }

    expect(state(persistedV2, 'base-meeting-point'))
      .toBe('review')

    const repeated = derive(persistedV2, 'demo-2')

    expect(state(repeated, 'base-meeting-point'))
      .toBe('review')

    expect(repeated.reviewRequired).toBe(true)

    const reviewedItem = toggleChecklistItem(
      repeated,
      'base-meeting-point',
    )

    const sameRevision = derive(
      reviewedItem,
      'demo-2',
    )

    expect(
      state(sameRevision, 'base-meeting-point'),
    ).toBe('done')

    expect(sameRevision.reviewRequired).toBe(true)

    const confirmed = confirmPlanReview(
      sameRevision,
    )

    await adapter.savePlan(confirmed)

    const final = await adapter.getPlan()

    expect(final?.observedRevisionKey)
      .toBe('demo-2')

    expect(final?.reviewedRevisionKey)
      .toBe('demo-2')

    expect(final?.reviewRequired).toBe(false)
  })
})
