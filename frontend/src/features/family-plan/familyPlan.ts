import type {
  EmergencyContact,
  PreparednessPlan,
} from '@evakuaksi/contracts'

import { createEmptyPlan } from '../preparedness/ruleEngine'

export const MAX_CONTACTS = 10

export type FamilyPlanDraft = {
  meetingPoint: string
  contacts: EmergencyContact[]
}

export function extractFamilyPlan(
  plan: PreparednessPlan | null,
): FamilyPlanDraft {
  return {
    meetingPoint: plan?.meetingPoint ?? '',
    contacts: plan?.contacts.map(contact => ({ ...contact })) ?? [],
  }
}

export function createContact(): EmergencyContact {
  return {
    id: globalThis.crypto.randomUUID(),
    label: '',
    phone: '',
  }
}

export function normalizePhone(phone: string): string {
  return phone.trim().replace(/[\s().-]/g, '')
}

export function isValidPhone(phone: string): boolean {
  return /^\+?\d{3,15}$/.test(normalizePhone(phone))
}

export function validateFamilyPlan(
  draft: FamilyPlanDraft,
): string | null {
  if (draft.meetingPoint.trim().length > 300) {
    return 'Titik kumpul maksimal 300 karakter.'
  }

  if (draft.contacts.length > MAX_CONTACTS) {
    return `Maksimal ${MAX_CONTACTS} kontak darurat.`
  }

  const ids = new Set<string>()

  for (const contact of draft.contacts) {
    if (!contact.id || ids.has(contact.id)) {
      return 'Identitas kontak tidak valid.'
    }

    ids.add(contact.id)

    if (
      contact.label.trim().length === 0 ||
      contact.label.trim().length > 80
    ) {
      return 'Nama kontak wajib diisi, maksimal 80 karakter.'
    }

    if (!isValidPhone(contact.phone)) {
      return `Nomor telepon ${contact.label || 'kontak'} tidak valid.`
    }
  }

  return null
}

export function sameFamilyPlan(
  left: FamilyPlanDraft,
  right: FamilyPlanDraft,
): boolean {
  return (
    left.meetingPoint === right.meetingPoint &&
    left.contacts.length === right.contacts.length &&
    left.contacts.every((contact, index) => {
      const other = right.contacts[index]

      return (
        contact.id === other.id &&
        contact.label === other.label &&
        contact.phone === other.phone
      )
    })
  )
}

export function mergeFamilyPlan(
  latest: PreparednessPlan | null,
  draft: FamilyPlanDraft,
  nowIso = new Date().toISOString(),
): PreparednessPlan {
  const error = validateFamilyPlan(draft)

  if (error) {
    throw new Error(error)
  }

  const base = latest ?? createEmptyPlan(nowIso)

  return {
    ...base,
    meetingPoint: draft.meetingPoint.trim(),
    contacts: draft.contacts.map(contact => ({
      id: contact.id,
      label: contact.label.trim(),
      phone: normalizePhone(contact.phone),
    })),
    updatedAt: nowIso,
  }
}
