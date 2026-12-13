import { useEffect, useState } from 'react'
import type { PreparednessPlan } from '@evakuaksi/contracts'
import { Link } from 'react-router'
import {
  CreditCard,
  MapPin,
  Phone,
  Users,
  ShieldCheck,
  Wifi,
  WifiOff,
  RefreshCw,
  ArrowRight,
} from 'lucide-react'

import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Notice } from '../../components/ui/Notice'

import {
  localStorageAdapter,
  LocalPersistenceError,
} from '../../services/storage'

import {
  formatSavedAt,
  getContactHref,
  getFamilyNeeds,
  hasEmergencyDetails,
} from './emergencyCard'

type CardState =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'ready'; plan: PreparednessPlan }
  | { kind: 'error'; message: string }

const linkClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-3 text-sm font-semibold text-white hover:bg-brand-500'

export function EmergencyCardPage() {
  const [state, setState] = useState<CardState>({
    kind: 'loading',
  })

  const [online, setOnline] = useState(
    () => navigator.onLine,
  )

  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    let requestId = 0

    async function readSavedPlan() {
      const currentRequest = ++requestId

      try {
        const plan = await localStorageAdapter.getPlan()

        if (!active || currentRequest !== requestId) return

        setState(
          plan
            ? { kind: 'ready', plan }
            : { kind: 'empty' },
        )
      } catch (cause) {
        if (!active || currentRequest !== requestId) return

        setState({
          kind: 'error',
          message:
            cause instanceof LocalPersistenceError
              ? cause.message
              : 'Kartu darurat tidak dapat dibaca.',
        })
      }
    }

    function handleStorage(event: StorageEvent) {
      if (
        event.key === null ||
        event.key === 'evakuaksi:preparedness-plan:v1'
      ) {
        void readSavedPlan()
      }
    }

    function handleFocus() {
      void readSavedPlan()
    }

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        void readSavedPlan()
      }
    }

    function handleConnectivity() {
      setOnline(navigator.onLine)
    }

    void readSavedPlan()

    window.addEventListener('storage', handleStorage)
    window.addEventListener('focus', handleFocus)
    window.addEventListener('online', handleConnectivity)
    window.addEventListener('offline', handleConnectivity)
    document.addEventListener(
      'visibilitychange',
      handleVisibility,
    )

    return () => {
      active = false

      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('online', handleConnectivity)
      window.removeEventListener('offline', handleConnectivity)
      document.removeEventListener(
        'visibilitychange',
        handleVisibility,
      )
    }
  }, [refreshKey])

  const plan = state.kind === 'ready' ? state.plan : null

  const familyNeeds = plan ? getFamilyNeeds(plan.family) : []

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="rounded-2xl bg-brand-700 p-6 text-white">
        <div className="mb-5 flex items-center justify-between gap-3">
          <CreditCard className="size-9" aria-hidden="true" />

          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-2 text-xs font-semibold">
            {online
              ? <Wifi className="size-4" aria-hidden="true" />
              : <WifiOff className="size-4" aria-hidden="true" />}
            {online ? 'Online' : 'Offline'}
          </span>
        </div>

        <p className="text-sm text-white/80">
          Informasi penting keluarga
        </p>

        <h1 className="mt-1 text-2xl font-bold">
          Kartu Darurat
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-white/90">
          Akses rencana keselamatan dan kontak yang telah
          disimpan pada perangkat ini.
        </p>
      </header>

      {!online && (
        <Notice tone="warning">
          Anda sedang offline. Informasi pada kartu ini
          berasal dari rencana lokal yang telah disimpan,
          bukan informasi bencana terkini.
        </Notice>
      )}

      <Notice>
        <div className="flex items-start gap-3">
          <ShieldCheck
            className="mt-0.5 size-5 shrink-0"
            aria-hidden="true"
          />

          <p>
            Kartu ini membantu kesiapsiagaan pribadi.
            Selalu ikuti arahan resmi petugas dan otoritas
            penanggulangan bencana.
          </p>
        </div>
      </Notice>

      {state.kind === 'loading' && (
        <Notice>Memuat kartu darurat...</Notice>
      )}

      {state.kind === 'error' && (
        <Card className="space-y-4">
          <Notice tone="error">{state.message}</Notice>

          <Button
            variant="secondary"
            onClick={() => setRefreshKey(value => value + 1)}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Coba Lagi
          </Button>
        </Card>
      )}

      {state.kind === 'empty' && (
        <Card className="space-y-4 text-center">
          <CreditCard
            className="mx-auto size-10 text-app-muted"
            aria-hidden="true"
          />

          <h2 className="text-lg font-bold">
            Belum ada rencana tersimpan
          </h2>

          <p className="text-sm leading-relaxed text-app-muted">
            Tambahkan titik kumpul dan kontak darurat melalui
            Rencana Keluarga agar informasi penting tersedia
            pada kartu ini.
          </p>

          <Link to="/keluarga" className={linkClass}>
            Buat Rencana Keluarga
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Card>
      )}

      {plan && (
        <>
          {!hasEmergencyDetails(plan) && (
            <Notice tone="warning">
              Rencana sudah tersimpan, tetapi titik kumpul
              dan kontak darurat belum tersedia.
              Lengkapi melalui Rencana Keluarga.
            </Notice>
          )}

          <Card className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-brand-50 p-3">
                <MapPin
                  className="size-6 text-brand-700"
                  aria-hidden="true"
                />
              </div>

              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-app-muted">
                  Rencana keselamatan
                </p>
                <h2 className="text-lg font-bold">
                  Titik Kumpul
                </h2>
              </div>
            </div>

            {plan.meetingPoint.trim() ? (
              <div className="rounded-xl bg-brand-50 p-4">
                <p className="whitespace-pre-wrap break-words text-lg font-semibold text-brand-700">
                  {plan.meetingPoint}
                </p>
              </div>
            ) : (
              <p className="text-sm text-app-muted">
                Belum ditentukan.
              </p>
            )}

            <p className="text-xs leading-relaxed text-app-muted">
              Titik kumpul merupakan pilihan keluarga,
              bukan lokasi aman yang telah diverifikasi.
              Sesuaikan dengan instruksi resmi saat darurat.
            </p>
          </Card>

          <Card className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-brand-50 p-3">
                <Phone
                  className="size-6 text-brand-700"
                  aria-hidden="true"
                />
              </div>

              <div>
                <h2 className="text-lg font-bold">
                  Kontak Darurat
                </h2>

                <p className="text-sm text-app-muted">
                  {plan.contacts.length} kontak tersimpan
                </p>
              </div>
            </div>

            {plan.contacts.length === 0 && (
              <p className="text-sm text-app-muted">
                Belum ada kontak tersimpan.
              </p>
            )}

            {plan.contacts.map(contact => {
              const href = getContactHref(contact.phone)

              return (
                <div
                  key={contact.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-app-border p-4"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold">
                      {contact.label.trim() || 'Kontak tanpa nama'}
                    </p>

                    <p className="mt-1 break-words text-sm text-app-muted">
                      {contact.phone || 'Nomor belum tersedia'}
                    </p>
                  </div>

                  {href ? (
                    <a
                      href={href}
                      aria-label={`Telepon ${contact.label}`}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white"
                    >
                      <Phone className="size-4" aria-hidden="true" />
                      Telepon
                    </a>
                  ) : (
                    <span className="text-xs text-critical">
                      Nomor tidak valid
                    </span>
                  )}
                </div>
              )
            })}

            <p className="text-xs leading-relaxed text-app-muted">
              Panggilan menggunakan aplikasi telepon
              perangkat dan memerlukan layanan jaringan
              yang mendukung panggilan.
            </p>
          </Card>

          <Card className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-brand-50 p-3">
                <Users
                  className="size-6 text-brand-700"
                  aria-hidden="true"
                />
              </div>

              <h2 className="text-lg font-bold">
                Kebutuhan Keluarga
              </h2>
            </div>

            {familyNeeds.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {familyNeeds.map(need => (
                  <li
                    key={need}
                    className="rounded-full bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700"
                  >
                    {need}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-app-muted">
                Tidak ada kebutuhan khusus yang ditandai
                pada profil kesiapsiagaan.
              </p>
            )}

            <Link
              to="/persiapan"
              className="text-sm font-semibold text-brand-700 underline"
            >
              Kelola profil kesiapsiagaan
            </Link>
          </Card>

          <Card className="space-y-3">
            <p className="text-sm text-app-muted">
              Rencana terakhir disimpan
            </p>

            <p className="font-semibold">
              {formatSavedAt(plan.updatedAt)}
            </p>

            <p className="text-xs leading-relaxed text-app-muted">
              Data berasal dari penyimpanan lokal perangkat.
              Waktu ini bukan waktu pembaruan laporan MAGMA.
            </p>

            <Button
              variant="secondary"
              onClick={() => setRefreshKey(value => value + 1)}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Muat Ulang Data
            </Button>
          </Card>

          <Link
            to="/keluarga"
            className={`${linkClass} w-full sm:w-auto`}
          >
            Edit Rencana Keluarga
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </>
      )}

      <p className="pb-4 text-center text-xs leading-relaxed text-app-muted">
        EvakuAksi · Kartu kesiapsiagaan pribadi.
        Bukan kartu identitas atau dokumen resmi.
        Data lokal tidak terenkripsi.
      </p>
    </div>
  )
}
