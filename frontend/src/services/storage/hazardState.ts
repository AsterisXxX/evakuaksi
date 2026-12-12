import { useSyncExternalStore } from 'react'

import type {
  Envelope,
  HazardContext,
  OfficialDisasterReport,
} from '@evakuaksi/contracts'

import {
  getEffectiveFreshness,
  normalizeFreshness,
} from '../api/freshness'

import {
  hazardSnapshotStorage,
  HAZARD_SNAPSHOT_KEY,
  getMatchingReport,
  isHazardSnapshot,
  type HazardSnapshot,
} from './hazardSnapshot'

type StorageAdapter = Pick<
  typeof hazardSnapshotStorage,
  'get' | 'save' | 'clear'
>

export type HazardState = {
  context: Envelope<HazardContext> | null
  report: Envelope<OfficialDisasterReport> | null
  restored: boolean
  savedAt: string | null
  storageError: string | null
}

function emptyState(): HazardState {
  return {
    context: null,
    report: null,
    restored: false,
    savedAt: null,
    storageError: null,
  }
}

export function createHazardState(
  storage: StorageAdapter = hazardSnapshotStorage,
) {
  let state = emptyState()

  const listeners = new Set<() => void>()
  const resetListeners = new Set<() => void>()

  function resetAll() {
    resetListeners.forEach(listener => listener())
    update(emptyState())
  }

  function update(next: HazardState) {
    state = next

    listeners.forEach(listener => listener())
  }

  return {
    getState(): HazardState {
      return state
    },

    subscribe(listener: () => void) {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },

    setContext(
      context: Envelope<HazardContext> | null,
    ) {
      update({
        ...state,

        context: context
          ? normalizeFreshness(context)
          : null,

        report: null,
        restored: false,
      })
    },

    setReport(
      report: Envelope<OfficialDisasterReport> | null,
    ) {
      update({
        ...state,

        report: report
          ? normalizeFreshness(report)
          : null,
      })
    },

    reset() {
      update({
        ...emptyState(),
        savedAt: state.savedAt,
      })
    },

    resetAll,

    subscribeReset(listener: () => void) {
      resetListeners.add(listener)

      return () => {
        resetListeners.delete(listener)
      }
    },

    markDisconnected() {
      update({
        ...state,

        context:
          state.context?.status === 'fresh'
            ? { ...state.context, status: 'stale' }
            : state.context,

        report:
          state.report?.status === 'fresh'
            ? { ...state.report, status: 'stale' }
            : state.report,
      })
    },

    restore(): boolean {
      try {
        const snapshot = storage.get()

        if (!snapshot) {
          update(emptyState())
          return false
        }

        update({
          context: {
            ...snapshot.context,
            status: 'stale',
          },

          report: snapshot.report
            ? {
                ...snapshot.report,
                status: 'stale',
              }
            : null,

          restored: true,
          savedAt: snapshot.savedAt,
          storageError: null,
        })

        return true
      } catch {
        update({
          ...emptyState(),
          storageError:
            'Informasi tersimpan tidak dapat dibaca.',
        })

        return false
      }
    },

    save(): boolean {
      if (
        !state.context ||
        state.context.status === 'unavailable'
      ) {
        return false
      }

      const snapshot: HazardSnapshot = {
        schemaVersion: 1,
        savedAt: new Date().toISOString(),
        context: state.context,

        report:
          state.report &&
          state.report.status !== 'unavailable'
            ? state.report
            : null,
      }

      if (!isHazardSnapshot(snapshot)) {
        update({
          ...state,
          storageError:
            'Informasi belum memenuhi format penyimpanan.',
        })

        return false
      }

      try {
        storage.save(snapshot)

        update({
          ...state,
          savedAt: snapshot.savedAt,
          storageError: null,
        })

        return true
      } catch {
        update({
          ...state,
          storageError:
            'Informasi gagal disimpan pada perangkat.',
        })

        return false
      }
    },

    clearSaved(): boolean {
      try {
        storage.clear()

        resetAll()

        return true
      } catch {
        update({
          ...state,
          storageError:
            'Informasi tersimpan gagal dihapus.',
        })

        return false
      }
    },
  }
}

export function selectEngineHazards(
  state: HazardState,
  online: boolean,
  now = Date.now(),
) {
  if (
    !state.context ||
    state.context.status === 'unavailable'
  ) {
    return null
  }

  const context = state.context

  const report =
    state.report &&
    state.report.status !== 'unavailable'
      ? state.report
      : null

  const snapshot: HazardSnapshot = {
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    context,
    report,
  }

  if (!isHazardSnapshot(snapshot)) {
    return null
  }

  const matchingReport =
    getMatchingReport(snapshot)

  const contextFresh =
    online &&
    !state.restored &&
    getEffectiveFreshness(context, now) === 'fresh'

  const reportFresh =
    contextFresh &&
    matchingReport !== null &&
    getEffectiveFreshness(matchingReport, now) ===
      'fresh'

  return {
    context: contextFresh
      ? context
      : {
          ...context,
          status: 'stale' as const,
        },

    report: matchingReport
      ? reportFresh
        ? matchingReport
        : {
            ...matchingReport,
            status: 'stale' as const,
          }
      : null,
  }
}

export const hazardState = createHazardState()

if (typeof window !== 'undefined') {
  hazardState.restore()

  window.addEventListener('offline', () => {
    hazardState.markDisconnected()
  })

  window.addEventListener('storage', event => {
    if (
      event.storageArea === window.localStorage &&
      (
        event.key === null ||
        (
          event.key === HAZARD_SNAPSHOT_KEY &&
          event.newValue === null
        )
      )
    ) {
      hazardState.resetAll()
    }
  })
}

export function useHazardState(): HazardState {
  return useSyncExternalStore(
    hazardState.subscribe,
    hazardState.getState,
    hazardState.getState,
  )
}
