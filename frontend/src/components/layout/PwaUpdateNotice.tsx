import { RefreshCw } from 'lucide-react'

import {
  usePwaUpdate,
  requestPwaUpdate,
} from '../../services/pwa/register'

export function PwaUpdateNotice() {
  const state = usePwaUpdate()

  if (state === 'idle') return null

  const applying = state === 'applying'

  return (
    <section
      role="status"
      className="mb-4 space-y-3 rounded-xl border border-app-border bg-white p-4"
    >
      <div className="flex items-center gap-2">
        <RefreshCw
          size={20}
          aria-hidden="true"
          className={
            applying
              ? 'animate-spin text-brand-700'
              : 'text-brand-700'
          }
        />

        <h2 className="font-semibold">
          Pembaruan EvakuAksi
        </h2>
      </div>

      <p className="text-sm text-app-muted">
        {applying
          ? 'Sedang menerapkan pembaruan.'
          : state === 'error'
            ? 'Pembaruan belum berhasil diterapkan. Simpan pekerjaan Anda, lalu coba kembali atau tutup semua tab aplikasi dan buka kembali.'
            : 'Versi terbaru tersedia. Simpan pekerjaan Anda, termasuk pada tab EvakuAksi lain, sebelum memperbarui aplikasi.'}
      </p>

      <button
        type="button"
        disabled={applying}
        onClick={() => {
          if (!window.confirm(
            'Pastikan semua pekerjaan pada tab EvakuAksi sudah disimpan. Perbarui sekarang?'
          )) return

          requestPwaUpdate()
        }}
        className="rounded-xl bg-brand-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
      >
        {applying
          ? 'Memperbarui...'
          : 'Perbarui sekarang'}
      </button>
    </section>
  )
}
