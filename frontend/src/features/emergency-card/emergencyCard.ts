import type {
  FamilyProfile,
  PreparednessPlan,
} from '@evakuaksi/contracts'

import { isValidPhone, normalizePhone } from '../family-plan/familyPlan'

const familyNeeds: Record<keyof FamilyProfile, string> = {
  elderly: 'Anggota keluarga lansia',
  children: 'Anak-anak',
  mobilityAssistance: 'Memerlukan bantuan mobilitas',
  pets: 'Hewan peliharaan',
}

export function getFamilyNeeds(family: FamilyProfile): string[] {
  return (Object.keys(familyNeeds) as (keyof FamilyProfile)[])
    .filter(key => family[key])
    .map(key => familyNeeds[key])
}

export function getContactHref(phone: string): string | null {
  if (!isValidPhone(phone)) return null

  return `tel:${normalizePhone(phone)}`
}

export function hasEmergencyDetails(
  plan: PreparednessPlan,
): boolean {
  return (
    plan.meetingPoint.trim().length > 0 ||
    plan.contacts.some(contact =>
      contact.label.trim().length > 0 &&
      isValidPhone(contact.phone),
    )
  )
}

export function formatSavedAt(value: string): string {
  const date = new Date(value)

  if (!Number.isFinite(date.getTime())) {
    return 'Waktu tidak tersedia'
  }

  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}
