import type {
  ChecklistItem,
  EngineInput,
  EngineOutput,
  Envelope,
  FamilyProfile,
  HazardContext,
  HazardKind,
  ISODateTime,
  OfficialDisasterReport,
  PreparednessPlan,
} from '@evakuaksi/contracts'

import { getEffectiveFreshness } from '../../services/api/freshness'

import {
  BASELINE_RULES,
  FAMILY_RULES,
  HAZARD_RULES,
  toChecklistItem,
  type RuleTemplate,
} from './rulesCatalog'

const REVIEW_SENSITIVE_IDS = new Set([
  'base-meeting-point',
  'base-official-channel',
])

export function defaultFamilyProfile(): FamilyProfile {
  return {
    elderly: false,
    children: false,
    mobilityAssistance: false,
    pets: false,
  }
}

export function createEmptyPlan(
  nowIso: ISODateTime = new Date().toISOString(),
): PreparednessPlan {
  const family = defaultFamilyProfile()

  return {
    id:
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID()
        : `plan-${Date.now()}`,
    schemaVersion: 1,
    location: null,
    family,
    checklist: BASELINE_RULES.map(rule => toChecklistItem(rule, 'pending')),
    meetingPoint: '',
    contacts: [],
    observedRevisionKey: null,
    reviewedRevisionKey: null,
    reviewedAt: null,
    reviewRequired: false,
    updatedAt: nowIso,
  }
}

export function isReportEligibleForRevision(
  context: Envelope<HazardContext>,
  report: Envelope<OfficialDisasterReport> | null,
  now = Date.now(),
): report is Exclude<
  Envelope<OfficialDisasterReport>,
  { status: 'unavailable' }
> {
  if (
    context.status === 'unavailable' ||
    getEffectiveFreshness(context, now) !== 'fresh'
  ) {
    return false
  }

  if (
    !report ||
    report.status === 'unavailable' ||
    getEffectiveFreshness(report, now) !== 'fresh'
  ) {
    return false
  }

  const recommendation = report.data.officialRecommendation
  const revisionKey = report.data.revisionKey

  if (
    typeof recommendation !== 'string' ||
    recommendation.trim().length === 0 ||
    typeof revisionKey !== 'string' ||
    revisionKey.trim().length === 0
  ) {
    return false
  }

  return context.data.hazards.some(
    entry =>
      entry.kind === 'volcano' &&
      entry.coverage === 'identified' &&
      entry.volcanoCode === report.data.volcanoCode,
  )
}

function collectHazardTemplates(
  context: Envelope<HazardContext>,
  previousPlan: PreparednessPlan | null,
  now: number,
): RuleTemplate[] {
  const isContextFresh =
    context.status !== 'unavailable' &&
    getEffectiveFreshness(context, now) === 'fresh'

  if (isContextFresh) {
    const identifiedKinds = new Set<HazardKind>(
      context.data.hazards
        .filter(entry => entry.coverage === 'identified')
        .map(entry => entry.kind),
    )

    const templates: RuleTemplate[] = []

    for (const kind of identifiedKinds) {
      templates.push(...HAZARD_RULES[kind])
    }

    return templates
  }

  // Unavailable or stale context must never generate new hazard-specific
  // recommendations, while retaining previously persisted hazard items.
  if (!previousPlan) {
    return []
  }

  const previousIds = new Set(previousPlan.checklist.map(item => item.id))
  const retained: RuleTemplate[] = []

  for (const kind of Object.keys(HAZARD_RULES) as HazardKind[]) {
    for (const rule of HAZARD_RULES[kind]) {
      if (previousIds.has(rule.id)) {
        retained.push(rule)
      }
    }
  }

  return retained
}

export function evaluatePreparedness(
  input: EngineInput,
  now = Date.now(),
): EngineOutput {
  const previousPlan = input.previousPlan

  const locationChanged =
    input.context.status !== 'unavailable' &&
    getEffectiveFreshness(input.context, now) === 'fresh' &&
    previousPlan?.location != null &&
    (
      previousPlan.location.lat !== input.context.data.location.lat ||
      previousPlan.location.lng !== input.context.data.location.lng
    )

  const previousById = new Map(
    (previousPlan?.checklist ?? []).map(item => [item.id, item]),
  )

  const templates: RuleTemplate[] = [...BASELINE_RULES]

  for (const key of Object.keys(FAMILY_RULES) as (keyof FamilyProfile)[]) {
    if (input.family[key]) {
      templates.push(...FAMILY_RULES[key])
    }
  }

  templates.push(
    ...collectHazardTemplates(input.context, previousPlan, now),
  )

  const eligibleReport = isReportEligibleForRevision(
    input.context,
    input.report,
    now,
  )
    ? input.report
    : null

  const previousObserved = previousPlan?.observedRevisionKey ?? null
  const previousReviewed = previousPlan?.reviewedRevisionKey ?? null
  const previousReviewRequired = previousPlan?.reviewRequired ?? false

  let observedRevisionKey: string | null = previousObserved
  let reviewRequired = previousReviewRequired
  let newRevisionDetected = false

  if (eligibleReport) {
    const nextObserved = eligibleReport.data.revisionKey
    observedRevisionKey = nextObserved

    newRevisionDetected =
      previousObserved !== null &&
      previousObserved !== nextObserved

    if (newRevisionDetected) {
      reviewRequired = previousReviewed !== nextObserved
    } else if (previousReviewed === nextObserved) {
      reviewRequired = false
    }
  }

  const checklist: ChecklistItem[] = templates.map(template => {
    const existing = previousById.get(template.id)
    let state: ChecklistItem['state'] = existing?.state ?? 'pending'

    if (
      newRevisionDetected &&
      state === 'done' &&
      (template.hazard === 'volcano' ||
        REVIEW_SENSITIVE_IDS.has(template.id))
    ) {
      state = 'review'
    }

    if (
      locationChanged &&
      state === 'done' &&
      (
        template.hazard !== null ||
        REVIEW_SENSITIVE_IDS.has(template.id)
      )
    ) {
      state = 'review'
    }

    return toChecklistItem(template, state)
  })

  return {
    checklist,
    observedRevisionKey,
    reviewRequired,
  }
}

export function mergePreparednessPlan(
  previousPlan: PreparednessPlan | null,
  params: {
    family: FamilyProfile
    engineOutput: EngineOutput
    location?: PreparednessPlan['location']
    nowIso?: ISODateTime
  },
): PreparednessPlan {
  const nowIso = params.nowIso ?? new Date().toISOString()
  const base = previousPlan ?? createEmptyPlan(nowIso)

  return {
    id: base.id,
    schemaVersion: 1,
    location: params.location !== undefined
      ? params.location
      : base.location
        ? { lat: base.location.lat, lng: base.location.lng }
        : null,
    family: {
      elderly: params.family.elderly,
      children: params.family.children,
      mobilityAssistance: params.family.mobilityAssistance,
      pets: params.family.pets,
    },
    checklist: params.engineOutput.checklist,
    meetingPoint: base.meetingPoint,
    contacts: base.contacts.map(contact => ({ ...contact })),
    observedRevisionKey: params.engineOutput.observedRevisionKey,
    reviewedRevisionKey: base.reviewedRevisionKey,
    reviewedAt: base.reviewedAt,
    reviewRequired: params.engineOutput.reviewRequired,
    updatedAt: nowIso,
  }
}

export function toggleChecklistItem(
  plan: PreparednessPlan,
  itemId: string,
  nowIso: ISODateTime = new Date().toISOString(),
): PreparednessPlan {
  const checklist = plan.checklist.map(item => {
    if (item.id !== itemId) return item

    const nextState: ChecklistItem['state'] =
      item.state === 'done' ? 'pending' : 'done'

    return { ...item, state: nextState }
  })

  return {
    ...plan,
    checklist,
    updatedAt: nowIso,
  }
}

export function confirmPlanReview(
  plan: PreparednessPlan,
  nowIso: ISODateTime = new Date().toISOString(),
): PreparednessPlan {
  const checklist = plan.checklist.map(item =>
    item.state === 'review' ? { ...item, state: 'done' as const } : item,
  )

  return {
    ...plan,
    checklist,
    reviewedRevisionKey: plan.observedRevisionKey,
    reviewedAt: nowIso,
    reviewRequired: false,
    updatedAt: nowIso,
  }
}

export type ChecklistSummary = {
  total: number
  done: number
  review: number
  pending: number
  percent: number
}

export function summarizeChecklist(
  checklist: ChecklistItem[],
): ChecklistSummary {
  const total = checklist.length
  let done = 0
  let review = 0
  let pending = 0

  for (const item of checklist) {
    if (item.state === 'done') done += 1
    else if (item.state === 'review') review += 1
    else pending += 1
  }

  const percent = total > 0 ? Math.round((done / total) * 100) : 0

  return { total, done, review, pending, percent }
}

export function buildPreparednessSpeechText(
  plan: PreparednessPlan,
  summary: ChecklistSummary,
  report: OfficialDisasterReport | null,
): string {
  const lines: string[] = [
    `Ringkasan kesiapsiagaan keluarga. ${summary.done} dari ${summary.total} tugas persiapan telah selesai.`,
  ]

  if (plan.reviewRequired) {
    lines.push(
      'Perhatian: terdapat pembaruan rekomendasi resmi MAGMA Indonesia, PVMBG. Harap tinjau ulang rencana Anda.',
    )
  }

  if (report) {
    lines.push(
      `Informasi gunung api ${report.volcanoName}, status resmi ${report.officialStatus ?? 'tidak tersedia'}.`,
    )
    if (report.officialRecommendation) {
      lines.push(`Rekomendasi resmi: ${report.officialRecommendation}.`)
    }
  }

  const remaining = plan.checklist
    .filter(item => item.state !== 'done')
    .slice(0, 4)

  if (remaining.length > 0) {
    lines.push(
      `Prioritas persiapan yang belum selesai: ${remaining.map(item => item.title).join('. ')}.`,
    )
  }

  lines.push(
    'Sumber informasi: MAGMA Indonesia, PVMBG. Aplikasi bukan merupakan kanal peringatan resmi PVMBG.',
  )

  return lines.join(' ')
}
