export async function registerServiceWorker(): Promise<void> {
  if (
    !import.meta.env.PROD ||
    !globalThis.isSecureContext ||
    !('serviceWorker' in navigator)
  ) {
    return
  }

  try {
    await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    })
  } catch {
    console.warn(
      'EvakuAksi offline support could not be initialized.',
    )
  }
}
