import {
  FlaskConical,
  WifiOff,
} from 'lucide-react'

import {
  useOnlineStatus,
} from '../../hooks/useOnlineStatus'

const fixtureMode =
  import.meta.env.DEV &&
  import.meta.env.MODE !== 'local-live' &&
  import.meta.env.MODE !== 'remote-live'

export function RuntimeNotice() {
  const online = useOnlineStatus()

  if (!fixtureMode && online) return null

  return (
    <div className="mb-5 space-y-3">
      {fixtureMode && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900"
        >
          <FlaskConical
            size={20}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

          <div className="space-y-1">
            <p className="text-sm font-semibold">
              Mode pengujian — Data sintetis
            </p>
            <p className="text-xs leading-relaxed">
              Informasi pengujian bukan informasi bencana
              aktual dan tidak boleh digunakan untuk
              mengambil keputusan keselamatan.
            </p>
          </div>
        </div>
      )}

      {!online && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-100 p-4 text-slate-700"
        >
          <WifiOff
            size={20}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />

          <div className="space-y-1">
            <p className="text-sm font-semibold">
              Anda sedang offline
            </p>
            <p className="text-xs leading-relaxed">
              Informasi resmi terbaru tidak dapat diambil.
              Rencana yang telah tersimpan dapat diakses
              melalui fitur penyimpanan lokal yang tersedia.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
