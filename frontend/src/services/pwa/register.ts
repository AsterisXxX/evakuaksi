import { useSyncExternalStore } from 'react'

type UpdateState =
  | 'idle'
  | 'available'
  | 'applying'
  | 'error'

let state: UpdateState = 'idle'

let registration:
  ServiceWorkerRegistration | null = null

let requestedUpdate = false

let activationTimer:
  ReturnType<typeof setTimeout> | undefined

const listeners = new Set<() => void>()

function update(next: UpdateState) {
  state = next
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

function getState(): UpdateState {
  return state
}

export function usePwaUpdate(): UpdateState {
  return useSyncExternalStore(
    subscribe,
    getState,
    getState,
  )
}

function checkWaiting() {
  if (
    registration?.waiting &&
    navigator.serviceWorker.controller &&
    !requestedUpdate
  ) {
    update('available')
  }
}

export function requestPwaUpdate(): void {
  if (requestedUpdate) return

  if (!registration?.waiting) {
    update('error')
    return
  }

  requestedUpdate = true
  update('applying')

  try {
    activationTimer = setTimeout(() => {
      requestedUpdate = false
      update('error')
    }, 15000)

    registration.waiting.postMessage({
      type: 'EVAKUAKSI_ACTIVATE_UPDATE',
    })
  } catch {
    clearTimeout(activationTimer)
    requestedUpdate = false
    update('error')
  }
}

export async function registerServiceWorker():
  Promise<void> {
  if (
    !import.meta.env.PROD ||
    !globalThis.isSecureContext ||
    !('serviceWorker' in navigator)
  ) {
    return
  }

  try {
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      () => {
        if (!requestedUpdate) return

        requestedUpdate = false
        clearTimeout(activationTimer)

        window.location.reload()
      },
    )

    registration =
      await navigator.serviceWorker.register(
        '/sw.js',
        {
          scope: '/',
          updateViaCache: 'none',
        },
      )

    registration.addEventListener(
      'updatefound',
      () => {
        const worker = registration?.installing

        worker?.addEventListener(
          'statechange',
          checkWaiting,
        )
      },
    )

    registration.installing?.addEventListener(
      'statechange',
      checkWaiting,
    )

    checkWaiting()

    if (navigator.onLine) {
      void registration.update().catch(() => {})
    }

    window.addEventListener('online', () => {
      void registration?.update().catch(() => {})
    })
  } catch {
    console.warn(
      'EvakuAksi offline support could not be initialized.',
    )
  }
}
