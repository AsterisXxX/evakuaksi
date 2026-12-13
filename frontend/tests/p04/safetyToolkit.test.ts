import { describe, expect, it } from 'vitest'

import type {
  PreparednessPlan,
  Scenario,
} from '@evakuaksi/contracts'

import {
  createEmptyPlan,
  toggleChecklistItem,
} from '../../src/features/preparedness/ruleEngine'

import {
  createLocalStorageAdapter,
} from '../../src/services/storage/localStorageAdapter'

import {
  isPreparednessPlan,
} from '../../src/services/storage/validators'

import {
  extractFamilyPlan,
  mergeFamilyPlan,
  validateFamilyPlan,
  normalizePhone,
  isValidPhone,
  sameFamilyPlan,
  type FamilyPlanDraft,
} from '../../src/features/family-plan/familyPlan'

import {
  getFamilyNeeds,
  getContactHref,
  hasEmergencyDetails,
  formatSavedAt,
} from '../../src/features/emergency-card/emergencyCard'

import {
  scenarios,
} from '../../src/features/simulation/scenarios'

import {
  startSimulation,
  getCurrentNode,
  resolveChoice,
  getSimulationSummary,
  type SimulationState,
} from '../../src/features/simulation/simulationEngine'

const now = '2026-12-13T08:00:00.000Z'

const draft: FamilyPlanDraft = {
  meetingPoint: '  Titik kumpul pengujian  ',
  contacts: [
    {
      id: 'contact-test-1',
      label: '  Kontak Uji  ',
      phone: '0812-0000-0000',
    },
  ],
}

function memoryAdapter() {
  const data = new Map<string, string>()

  return createLocalStorageAdapter(() => ({
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: key => {
      data.delete(key)
    },
  }))
}

describe('P04 Family Plan', () => {
  it('creates a canonical plan without existing data', () => {
    const plan = mergeFamilyPlan(null, draft, now)

    expect(isPreparednessPlan(plan)).toBe(true)
    expect(plan.schemaVersion).toBe(1)
    expect(plan.meetingPoint).toBe('Titik kumpul pengujian')
    expect(plan.contacts[0].label).toBe('Kontak Uji')
    expect(plan.contacts[0].phone).toBe('081200000000')
  })

  it('preserves P03 fields when saving family data', () => {
    const previous: PreparednessPlan = {
      ...createEmptyPlan(now),
      location: {
        lat: -6.4,
        lng: 106.8,
      },
      family: {
        elderly: true,
        children: true,
        mobilityAssistance: false,
        pets: false,
      },
      observedRevisionKey: 'revision-test-2',
      reviewedRevisionKey: 'revision-test-1',
      reviewedAt: now,
      reviewRequired: true,
    }

    const next = mergeFamilyPlan(previous, draft, now)

    expect(next.id).toBe(previous.id)
    expect(next.location).toEqual(previous.location)
    expect(next.family).toEqual(previous.family)
    expect(next.checklist).toEqual(previous.checklist)
    expect(next.observedRevisionKey)
      .toBe(previous.observedRevisionKey)
    expect(next.reviewedRevisionKey)
      .toBe(previous.reviewedRevisionKey)
    expect(next.reviewedAt).toBe(previous.reviewedAt)
    expect(next.reviewRequired).toBe(true)
  })

  it('preserves family fields when toggling P03 checklist', () => {
    const plan = mergeFamilyPlan(null, draft, now)

    expect(plan.checklist.length).toBeGreaterThan(0)

    const next = toggleChecklistItem(
      plan,
      plan.checklist[0].id,
      now,
    )

    expect(next.meetingPoint).toBe(plan.meetingPoint)
    expect(next.contacts).toEqual(plan.contacts)
  })

  it('round-trips through existing local storage adapter', async () => {
    const adapter = memoryAdapter()

    expect(await adapter.getPlan()).toBeNull()

    const plan = mergeFamilyPlan(null, draft, now)

    await adapter.savePlan(plan)

    expect(await adapter.getPlan()).toEqual(plan)
  })

  it('supports contact editing and removal', async () => {
    const adapter = memoryAdapter()

    const original = mergeFamilyPlan(null, draft, now)

    await adapter.savePlan(original)

    const edited = mergeFamilyPlan(original, {
      meetingPoint: 'Titik kumpul baru',
      contacts: [
        {
          ...original.contacts[0],
          label: 'Kontak baru',
        },
      ],
    }, now)

    await adapter.savePlan(edited)

    expect((await adapter.getPlan())?.contacts[0].label)
      .toBe('Kontak baru')

    const removed = mergeFamilyPlan(edited, {
      meetingPoint: edited.meetingPoint,
      contacts: [],
    }, now)

    await adapter.savePlan(removed)

    expect((await adapter.getPlan())?.contacts)
      .toEqual([])
  })

  it('rejects invalid contact numbers', () => {
    expect(isValidPhone('abc')).toBe(false)
    expect(isValidPhone('')).toBe(false)
    expect(isValidPhone('tel:081234')).toBe(false)
    expect(isValidPhone('+62 812-0000-0000')).toBe(true)

    expect(normalizePhone('+62 812-0000'))
      .toBe('+628120000')
  })

  it('rejects empty labels and duplicate identifiers', () => {
    expect(validateFamilyPlan({
      meetingPoint: '',
      contacts: [{
        ...draft.contacts[0],
        label: ' ',
      }],
    })).not.toBeNull()

    expect(validateFamilyPlan({
      meetingPoint: '',
      contacts: [
        draft.contacts[0],
        draft.contacts[0],
      ],
    })).not.toBeNull()
  })

  it('enforces bounded family fields', () => {
    expect(validateFamilyPlan({
      meetingPoint: 'a'.repeat(301),
      contacts: [],
    })).not.toBeNull()

    expect(validateFamilyPlan({
      meetingPoint: '',
      contacts: Array.from(
        { length: 11 },
        (_, index) => ({
          ...draft.contacts[0],
          id: `contact-${index}`,
        }),
      ),
    })).not.toBeNull()
  })

  it('detects changes to family-owned fields', () => {
    const saved = extractFamilyPlan(
      mergeFamilyPlan(null, draft, now),
    )

    expect(sameFamilyPlan(saved, {
      ...saved,
      meetingPoint: 'Changed',
    })).toBe(false)

    expect(sameFamilyPlan(saved, saved)).toBe(true)
  })

  it('rejects failed storage writes', async () => {
    const adapter = createLocalStorageAdapter(() => ({
      getItem: () => null,
      setItem: () => {
        throw new Error('Storage write failure')
      },
      removeItem: () => undefined,
    }))

    const plan = mergeFamilyPlan(null, draft, now)

    await expect(adapter.savePlan(plan))
      .rejects.toMatchObject({
        kind: 'WRITE_FAILED',
      })
  })
})

describe('P04 Emergency Card', () => {
  it('handles empty and populated plans', () => {
    expect(hasEmergencyDetails(createEmptyPlan(now)))
      .toBe(false)

    expect(hasEmergencyDetails(
      mergeFamilyPlan(null, draft, now),
    )).toBe(true)
  })

  it('generates safe telephone links', () => {
    expect(getContactHref('0812-0000-0000'))
      .toBe('tel:081200000000')

    expect(getContactHref('+62 812 0000'))
      .toBe('tel:+628120000')

    expect(getContactHref('javascript:alert(1)'))
      .toBeNull()

    expect(getContactHref('')).toBeNull()
  })

  it('reads saved P03 family needs', () => {
    expect(getFamilyNeeds({
      elderly: true,
      children: false,
      mobilityAssistance: true,
      pets: false,
    })).toEqual([
      'Anggota keluarga lansia',
      'Memerlukan bantuan mobilitas',
    ])
  })

  it('handles malformed timestamp input', () => {
    expect(formatSavedAt('not-a-date'))
      .toBe('Waktu tidak tersedia')

    expect(formatSavedAt(now))
      .not.toBe('Waktu tidak tersedia')
  })
})

describe('P04 Decision Simulator', () => {
  it('contains all four required hazard scenarios', () => {
    expect(scenarios).toHaveLength(4)

    expect(new Set(
      scenarios.map(item => item.kind),
    )).toEqual(new Set([
      'earthquake',
      'tsunami',
      'volcano',
      'ground_movement',
    ]))
  })

  for (const scenario of scenarios) {
    describe(scenario.id, () => {
      it('has a valid bounded scenario graph', () => {
        expect(scenario.fictional).toBe(true)
        expect(scenario.sources.length).toBeGreaterThan(0)

        const ids = new Set(
          scenario.nodes.map(node => node.id),
        )

        expect(ids.size).toBe(scenario.nodes.length)
        expect(ids.has(scenario.entryNodeId)).toBe(true)

        for (const node of scenario.nodes) {
          expect(node.choices).toHaveLength(2)

          expect(node.choices.filter(
            choice => choice.correct,
          )).toHaveLength(1)

          expect(new Set(
            node.choices.map(choice => choice.id),
          ).size).toBe(2)

          for (const choice of node.choices) {
            if (choice.nextNodeId !== null) {
              expect(ids.has(choice.nextNodeId))
                .toBe(true)
            }
          }
        }
      })

      it('terminates every possible decision path', () => {
        let terminalPaths = 0

        function visit(
          source: Scenario,
          state: SimulationState,
          visited: Set<string>,
        ) {
          const node = getCurrentNode(source, state)

          if (!node) {
            terminalPaths++

            const summary = getSimulationSummary(state)

            expect(summary.completed).toBe(true)
            expect(summary.total).toBe(3)
            expect(summary.score).toBeGreaterThanOrEqual(0)
            expect(summary.score).toBeLessThanOrEqual(100)
            expect(state.history.length)
              .toBeLessThanOrEqual(6)

            return
          }

          expect(visited.has(node.id)).toBe(false)

          const nextVisited = new Set(visited)
          nextVisited.add(node.id)

          for (const choice of node.choices) {
            const result = resolveChoice(
              source,
              state,
              choice.id,
            )

            visit(source, result.next, nextVisited)
          }
        }

        visit(
          scenario,
          startSimulation(scenario),
          new Set(),
        )

        expect(terminalPaths).toBe(27)
      })

      it('returns 100 for all correct primary choices', () => {
        let state = startSimulation(scenario)

        for (let index = 0; index < 3; index++) {
          const node = getCurrentNode(scenario, state)!
          const choice = node.choices.find(
            item => item.correct,
          )!

          state = resolveChoice(
            scenario,
            state,
            choice.id,
          ).next
        }

        expect(getSimulationSummary(state))
          .toMatchObject({
            completed: true,
            correct: 3,
            total: 3,
            score: 100,
            recoverySteps: 0,
          })
      })

      it('enters recovery after an incorrect choice', () => {
        const initial = startSimulation(scenario)
        const node = getCurrentNode(scenario, initial)!

        const wrong = node.choices.find(
          choice => !choice.correct,
        )!

        const result = resolveChoice(
          scenario,
          initial,
          wrong.id,
        )

        expect(result.next.nodeId)
          .toMatch(/-recovery$/)
      })

      it('rejects unknown choice identifiers', () => {
        expect(() => resolveChoice(
          scenario,
          startSimulation(scenario),
          'invalid-choice',
        )).toThrow()
      })
    })
  }
})
