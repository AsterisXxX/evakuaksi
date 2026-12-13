import { useEffect, useState } from 'react'
import { Download, Smartphone, X } from 'lucide-react'

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{
    outcome: 'accepted' | 'dismissed'
    platform: string
  }>
}

const DISMISS_KEY = 'evakuaksi:install-dismissed'

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean })
      .standalone === true
  )
}

function wasDismissed() {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

export function PwaInstallNotice() {
  const [promptEvent, setPromptEvent] =
    useState<InstallPromptEvent | null>(null)

  const [dismissed, setDismissed] = useState(wasDismissed)
  const [installed, setInstalled] = useState(isStandalone)
  const [showGuide, setShowGuide] = useState(false)
  const [busy, setBusy] = useState(false)

  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1)

  useEffect(() => {
    const media = window.matchMedia(
      '(display-mode: standalone)',
    )

    const onPrompt = (event: Event) => {
      event.preventDefault()
      setPromptEvent(event as InstallPromptEvent)
    }

    const onInstalled = () => {
      setInstalled(true)
      setPromptEvent(null)
    }

    const onDisplayChange = () => {
      setInstalled(isStandalone())
    }

    window.addEventListener(
      'beforeinstallprompt',
      onPrompt,
    )
    window.addEventListener(
      'appinstalled',
      onInstalled,
    )
    media.addEventListener('change', onDisplayChange)

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        onPrompt,
      )
      window.removeEventListener(
        'appinstalled',
        onInstalled,
      )
      media.removeEventListener(
        'change',
        onDisplayChange,
      )
    }
  }, [])

  function dismiss() {
    setDismissed(true)

    try {
      sessionStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // In-memory dismissal remains available.
    }
  }

  async function install() {
    if (!promptEvent) {
      setShowGuide(true)
      return
    }

    setBusy(true)

    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice

      if (choice.outcome === 'accepted') {
        dismiss()
      } else {
        setShowGuide(true)
      }
    } catch {
      setShowGuide(true)
    } finally {
      setPromptEvent(null)
      setBusy(false)
    }
  }

  if (installed || dismissed) return null

  return (
    <section
      aria-label="Pasang EvakuAksi"
      className="mb-4 min-w-0 rounded-2xl border border-app-border bg-white p-4"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <Smartphone size={23} aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-brand-700">
            Pasang EvakuAksi di perangkatmu
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-app-muted">
            Akses lebih praktis dan buka kartu darurat
            yang sudah tersimpan meski tanpa internet.
          </p>
        </div>

        <button
          type="button"
          aria-label="Tutup saran pemasangan"
          onClick={dismiss}
          className="flex size-10 shrink-0 items-center justify-center rounded-lg text-app-muted hover:bg-brand-50"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void install()}
          disabled={busy}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          <Download size={17} aria-hidden="true" />
          {busy
            ? 'Memproses...'
            : promptEvent
              ? 'Pasang Aplikasi'
              : 'Cara Memasang'}
        </button>

        <button
          type="button"
          onClick={dismiss}
          className="min-h-11 rounded-xl border border-app-border px-4 py-2 text-sm font-medium text-app-muted"
        >
          Nanti Saja
        </button>
      </div>

      {showGuide && (
        <div
          role="status"
          className="mt-3 rounded-xl bg-brand-50 p-3 text-sm leading-relaxed text-brand-700"
        >
          {isIOS
            ? 'Buka EvakuAksi melalui Safari, tekan Bagikan (Share), lalu pilih Tambahkan ke Layar Utama (Add to Home Screen).'
            : 'Jika didukung, buka menu browser dan pilih Instal aplikasi atau Tambahkan ke layar utama. Jika opsi tidak tersedia, tetap gunakan EvakuAksi melalui browser.'}
        </div>
      )}
    </section>
  )
}
