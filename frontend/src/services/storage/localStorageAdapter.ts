import type {
  LocalStorageAdapter,
  PreparednessPlan,
} from '@evakuaksi/contracts'

import { isPreparednessPlan } from './validators'
import { HAZARD_SNAPSHOT_KEY } from './hazardSnapshot'
import { hazardState } from './hazardState'

export const PLAN_STORAGE_KEY =
  'evakuaksi:preparedness-plan:v1'

type StorageErrorKind =
  | 'UNAVAILABLE'
  | 'CORRUPTED_DATA'
  | 'INVALID_PLAN'
  | 'READ_FAILED'
  | 'WRITE_FAILED'
  | 'DELETE_FAILED'

type StorageBackend = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem'
>

export class LocalPersistenceError extends Error {
  readonly kind: StorageErrorKind

  constructor(
    kind: StorageErrorKind,
    message: string,
  ) {
    super(message)
    this.name = 'LocalPersistenceError'
    this.kind = kind
  }
}

function getBrowserStorage(): StorageBackend {
  try {
    const storage = globalThis.localStorage

    if (!storage) {
      throw new Error('Storage unavailable')
    }

    return storage
  } catch {
    throw new LocalPersistenceError(
      'UNAVAILABLE',
      'Penyimpanan perangkat tidak tersedia.',
    )
  }
}

function projectPlan(
  plan: PreparednessPlan,
): PreparednessPlan {
  return {
    id: plan.id,
    schemaVersion: 1,

    location: plan.location
      ? {
          lat: plan.location.lat,
          lng: plan.location.lng,
        }
      : null,

    family: {
      elderly: plan.family.elderly,
      children: plan.family.children,
      mobilityAssistance:
        plan.family.mobilityAssistance,
      pets: plan.family.pets,
    },

    checklist: plan.checklist.map(item => ({
      id: item.id,
      title: item.title,
      reason: item.reason,
      state: item.state,
      hazard: item.hazard,

      sources: item.sources.map(source => ({
        title: source.title,
        url: source.url,
        version: source.version,
      })),
    })),

    meetingPoint: plan.meetingPoint,

    contacts: plan.contacts.map(contact => ({
      id: contact.id,
      label: contact.label,
      phone: contact.phone,
    })),

    observedRevisionKey: plan.observedRevisionKey,
    reviewedRevisionKey: plan.reviewedRevisionKey,
    reviewedAt: plan.reviewedAt,
    reviewRequired: plan.reviewRequired,
    updatedAt: plan.updatedAt,
  }
}

export function createLocalStorageAdapter(
  resolveStorage: () => StorageBackend =
    getBrowserStorage,
): LocalStorageAdapter {
  return {
    async getPlan() {
      const storage = resolveStorage()
      let raw: string | null

      try {
        raw = storage.getItem(PLAN_STORAGE_KEY)
      } catch {
        throw new LocalPersistenceError(
          'READ_FAILED',
          'Rencana tersimpan tidak dapat dibaca.',
        )
      }

      if (raw === null) return null

      let parsed: unknown

      try {
        parsed = JSON.parse(raw)
      } catch {
        throw new LocalPersistenceError(
          'CORRUPTED_DATA',
          'Data rencana tersimpan rusak.',
        )
      }

      if (!isPreparednessPlan(parsed)) {
        throw new LocalPersistenceError(
          'CORRUPTED_DATA',
          'Format rencana tersimpan tidak kompatibel.',
        )
      }

      return projectPlan(parsed)
    },

    async savePlan(plan: PreparednessPlan) {
      if (!isPreparednessPlan(plan)) {
        throw new LocalPersistenceError(
          'INVALID_PLAN',
          'Rencana tidak memenuhi format penyimpanan.',
        )
      }

      const storage = resolveStorage()

      try {
        storage.setItem(
          PLAN_STORAGE_KEY,
          JSON.stringify(projectPlan(plan)),
        )
      } catch {
        throw new LocalPersistenceError(
          'WRITE_FAILED',
          'Rencana gagal disimpan pada perangkat.',
        )
      }
    },

    async clearPersonalData() {
      const storage = resolveStorage()

      try {
        storage.removeItem(HAZARD_SNAPSHOT_KEY)
        hazardState.resetAll()
        storage.removeItem(PLAN_STORAGE_KEY)
      } catch {
        throw new LocalPersistenceError(
          'DELETE_FAILED',
          'Data pribadi gagal dihapus.',
        )
      }
    },
  }
}

export const localStorageAdapter =
  createLocalStorageAdapter()
