import type {
  PreparednessPlan,
  FamilyProfile,
  EmergencyContact,
  ChecklistItem,
  RuleSource,
} from '@evakuaksi/contracts'

import {
  isRecord,
  isCoordinates,
} from '../api/validators'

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

function isFamilyProfile(
  value: unknown,
): value is FamilyProfile {
  return (
    isRecord(value) &&
    typeof value.elderly === 'boolean' &&
    typeof value.children === 'boolean' &&
    typeof value.mobilityAssistance === 'boolean' &&
    typeof value.pets === 'boolean'
  )
}

function isEmergencyContact(
  value: unknown,
): value is EmergencyContact {
  return (
    isRecord(value) &&
    isString(value.id) &&
    value.id.length > 0 &&
    isString(value.label) &&
    isString(value.phone)
  )
}

function isRuleSource(
  value: unknown,
): value is RuleSource {
  return (
    isRecord(value) &&
    isString(value.title) &&
    isString(value.url) &&
    isString(value.version)
  )
}

const checklistStates = new Set([
  'pending',
  'done',
  'review',
])

const hazardKinds = new Set([
  'volcano',
  'earthquake',
  'tsunami',
  'ground_movement',
])

function isChecklistItem(
  value: unknown,
): value is ChecklistItem {
  return (
    isRecord(value) &&
    isString(value.id) &&
    value.id.length > 0 &&
    isString(value.title) &&
    isString(value.reason) &&
    isString(value.state) &&
    checklistStates.has(value.state) &&
    Array.isArray(value.sources) &&
    value.sources.every(isRuleSource) &&
    (
      value.hazard === null ||
      (
        isString(value.hazard) &&
        hazardKinds.has(value.hazard)
      )
    )
  )
}

function hasUniqueIds(
  values: { id: string }[],
): boolean {
  return (
    new Set(values.map(value => value.id)).size ===
    values.length
  )
}

export function isPreparednessPlan(
  value: unknown,
): value is PreparednessPlan {
  if (!isRecord(value)) return false

  return (
    isString(value.id) &&
    value.id.length > 0 &&
    value.schemaVersion === 1 &&

    (
      value.location === null ||
      isCoordinates(value.location)
    ) &&

    isFamilyProfile(value.family) &&

    Array.isArray(value.checklist) &&
    value.checklist.every(isChecklistItem) &&
    hasUniqueIds(value.checklist) &&

    isString(value.meetingPoint) &&

    Array.isArray(value.contacts) &&
    value.contacts.every(isEmergencyContact) &&
    hasUniqueIds(value.contacts) &&

    nullableString(value.observedRevisionKey) &&
    nullableString(value.reviewedRevisionKey) &&

    (
      value.reviewedAt === null ||
      isDate(value.reviewedAt)
    ) &&

    typeof value.reviewRequired === 'boolean' &&
    isDate(value.updatedAt)
  )
}
