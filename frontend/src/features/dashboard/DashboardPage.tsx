import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { PreparednessPlan } from '@evakuaksi/contracts'

import {
  hazardState,
  useHazardState,
  selectEngineHazards,
  localStorageAdapter,
  PLAN_STORAGE_KEY,
} from '../../services/storage'

import {
  summarizeChecklist,
} from '../preparedness/ruleEngine'

import {
  hasEmergencyDetails,
  getContactHref,
} from '../emergency-card/emergencyCard'

import { scenarios } from '../simulation/scenarios'
import {
  ArrowRight,
  MapPin,
  ClipboardCheck,
  Users,
  Route,
  CreditCard,
  ShieldCheck,
} from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Notice } from '../../components/ui/Notice'

const features = [
  {
    path: '/persiapan',
    title: 'Checklist Kesiapsiagaan',
    description: 'Persiapkan kebutuhan personal menghadapi bencana.',
    icon: ClipboardCheck,
  },
  {
    path: '/keluarga',
    title: 'Rencana Keluarga',
    description: 'Susun rencana keselamatan bersama keluarga.',
    icon: Users,
  },
  {
    path: '/simulasi',
    title: 'Simulasi Keputusan',
    description: 'Latih pengambilan keputusan dalam situasi darurat.',
    icon: Route,
  },
  {
    path: '/kartu-darurat',
    title: 'Kartu Darurat',
    description: 'Siapkan informasi penting untuk keadaan darurat.',
    icon: CreditCard,
  },
]

export function DashboardPage() {
  const hazards = useHazardState()

  const [plan, setPlan] =
    useState<PreparednessPlan | null>(null)

  const [loading, setLoading] = useState(true)
  const [storageError, setStorageError] = useState(false)

  const [online, setOnline] = useState(
    () => navigator.onLine,
  )

  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    let active = true
    let requestId = 0

    async function loadPlan() {
      const current = ++requestId

      try {
        const saved = await localStorageAdapter.getPlan()

        if (!active || current !== requestId) return

        setPlan(saved)
        setStorageError(false)
      } catch {
        if (!active || current !== requestId) return

        setPlan(null)
        setStorageError(true)
      } finally {
        if (active && current === requestId) {
          setLoading(false)
        }
      }
    }

    function handleStorage(event: StorageEvent) {
      if (
        event.key === null ||
        event.key === PLAN_STORAGE_KEY
      ) {
        void loadPlan()
      }
    }

    function handleFocus() {
      setNow(Date.now())
      void loadPlan()
    }

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        handleFocus()
      }
    }

    function handleConnectivity() {
      setOnline(navigator.onLine)
      setNow(Date.now())
    }

    const unsubscribeReset = hazardState.subscribeReset(
      () => {
        ++requestId
        setPlan(null)

        queueMicrotask(() => {
          if (active) void loadPlan()
        })
      },
    )

    void loadPlan()

    const timer = window.setInterval(
      () => setNow(Date.now()),
      15000,
    )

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
      unsubscribeReset()
      window.clearInterval(timer)

      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('online', handleConnectivity)
      window.removeEventListener('offline', handleConnectivity)

      document.removeEventListener(
        'visibilitychange',
        handleVisibility,
      )
    }
  }, [])

  const selectedHazards = selectEngineHazards(
    hazards,
    online,
    now,
  )

  const context = selectedHazards?.context ?? null

  const savedLocation = plan?.location ?? null

  const locationLabel = context
    ? [context.data.city, context.data.province]
        .filter(Boolean)
        .join(', ') ||
      `${context.data.location.lat.toFixed(3)}, ${context.data.location.lng.toFixed(3)}`
    : savedLocation
      ? `${savedLocation.lat.toFixed(3)}, ${savedLocation.lng.toFixed(3)} (rencana tersimpan)`
      : 'Lokasi belum ditentukan.'

  const summary = summarizeChecklist(
    plan?.checklist ?? [],
  )

  const hasMeetingPoint = Boolean(
    plan?.meetingPoint.trim(),
  )

  const validContacts = plan?.contacts.filter(
    contact =>
      contact.label.trim() &&
      getContactHref(contact.phone) !== null,
  ).length ?? 0

  const cardAvailable =
    plan !== null && hasEmergencyDetails(plan)

  const hazardLabels = {
    volcano: 'Gunung Api',
    earthquake: 'Gempa Bumi',
    tsunami: 'Tsunami',
    ground_movement: 'Gerakan Tanah',
  }

  return (
    <div className="space-y-7">
      <section className="relative overflow-hidden rounded-3xl bg-brand-700 p-6 text-white sm:p-10">
        <ShieldCheck
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-14 -right-10 size-72 opacity-10"
        />

        <div className="relative max-w-xl space-y-5">
          <p className="text-xs font-semibold tracking-widest text-emerald-100">
            BERSAMA LEBIH SIAP
          </p>

          <h1 className="text-3xl font-bold leading-tight sm:text-5xl">
            Siap sebelum terjadi.
          </h1>

          <p className="max-w-lg text-sm leading-relaxed text-emerald-50 sm:text-base">
            Pahami informasi bencana geologi dan persiapkan langkah
            keselamatan untuk diri sendiri dan keluarga.
          </p>

          <Link
            to="/persiapan"
            className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-brand-700"
          >
            {plan ? 'Lanjutkan Persiapan' : 'Mulai Persiapan'}
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <Card className="space-y-4">
        <div className="flex items-start gap-4">
          <div className="rounded-xl bg-brand-50 p-3 text-brand-700">
            <MapPin size={24} aria-hidden="true" />
          </div>

          <div>
            <h2 className="text-lg font-semibold">
              Informasi di sekitarmu
            </h2>
            <p className="mt-1 text-sm text-app-muted">
              {locationLabel}
            </p>
          </div>
        </div>

        {hazards.storageError && (
          <Notice tone="warning">
            {hazards.storageError}
          </Notice>
        )}

        {context ? (
          <div className="space-y-3">
            <Notice tone={context.status === 'stale' ? 'warning' : 'info'}>
              {context.status === 'fresh'
                ? 'Data lokasi masih dalam masa berlaku cache. Bukan jaminan kondisi aman.'
                : 'Informasi lokasi sebelumnya. Data ini tidak boleh dianggap sebagai informasi terkini.'}
            </Notice>

            <div className="grid gap-2 sm:grid-cols-2">
              {context.data.hazards.map(entry => (
                <div
                  key={entry.kind}
                  className="rounded-xl border border-app-border p-3"
                >
                  <p className="text-sm font-semibold">
                    {hazardLabels[entry.kind]}
                  </p>

                  <p className="mt-1 break-words text-sm text-app-muted">
                    {entry.coverage === 'identified'
                      ? entry.officialClassification ||
                        'Teridentifikasi, klasifikasi tidak tersedia'
                      : entry.coverage === 'not_identified'
                        ? 'Tidak teridentifikasi oleh sumber'
                        : 'Informasi belum diketahui'}
                  </p>

                  {entry.officialObjectName && (
                    <p className="mt-1 text-xs text-app-muted">
                      {entry.officialObjectName}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-1 text-xs text-app-muted">
              <p>Sumber: MAGMA Indonesia, PVMBG</p>
              <p>
                Data diambil: {new Date(
                  context.source.retrievedAt,
                ).toLocaleString('id-ID')}
              </p>
              <p>
                Waktu publikasi: {context.source.publishedAt
                  ? new Date(
                      context.source.publishedAt,
                    ).toLocaleString('id-ID')
                  : 'Tidak tersedia'}
              </p>
              <p>
                Tidak teridentifikasi bukan berarti bebas bahaya.
              </p>
            </div>
          </div>
        ) : (
          <Notice>
            Informasi bencana untuk lokasi Anda belum tersedia.
            Kondisi ini bukan indikasi bahwa lokasi Anda aman.
          </Notice>
        )}

        <Link
          to="/informasi"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-app-border px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
        >
          {context || savedLocation
            ? 'Lihat Informasi / Perbarui Lokasi'
            : 'Tentukan Lokasi'}
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </Card>

      <section aria-labelledby="feature-heading">
        <h2 id="feature-heading" className="mb-4 text-xl font-bold">
          Persiapkan dirimu
        </h2>

        {storageError && (
          <div className="mb-4">
            <Notice tone="warning">
              Rencana tersimpan tidak dapat dibaca.
              Buka kembali halaman terkait untuk memeriksa data.
            </Notice>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {features.map(({ path, title, description, icon: Icon }) => (
            <Link key={path} to={path} className="group block rounded-2xl">
              <Card className="h-full space-y-3 transition-colors group-hover:border-brand-500">
                <div className="flex items-center justify-between">
                  <div className="rounded-xl bg-brand-50 p-3 text-brand-700">
                    <Icon size={24} aria-hidden="true" />
                  </div>
                  <ArrowRight
                    size={18}
                    className="text-app-muted"
                    aria-hidden="true"
                  />
                </div>

                <h3 className="font-semibold">{title}</h3>
                <p className="text-sm leading-relaxed text-app-muted">
                  {description}
                </p>

                {path === '/persiapan' && (
                  <div className="space-y-2 border-t border-app-border pt-3">
                    {loading ? (
                      <p className="text-xs text-app-muted">
                        Memuat progres...
                      </p>
                    ) : storageError ? (
                      <p className="text-sm text-app-muted">
                        Progres tidak tersedia.
                      </p>
                    ) : plan ? (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">
                            Progres tugas tersimpan
                          </span>
                          <span className="text-xl font-bold text-brand-700">
                            {summary.percent}%
                          </span>
                        </div>
                        <progress
                          className="h-2 w-full accent-brand-700"
                          value={summary.done}
                          max={Math.max(1, summary.total)}
                          aria-label="Progres checklist tersimpan"
                        />
                        <p className="text-xs text-app-muted">
                          {summary.done} dari {summary.total} tugas selesai
                        </p>
                        {(summary.review > 0 || plan.reviewRequired) && (
                          <p className="text-xs font-medium text-app-foreground">
                            {summary.review > 0
                              ? `${summary.review} tugas perlu ditinjau kembali.`
                              : 'Rencana perlu ditinjau kembali.'}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-app-muted">
                        Belum ada checklist tersimpan.
                      </p>
                    )}
                  </div>
                )}

                {path === '/keluarga' && (
                  <div className="space-y-1 border-t border-app-border pt-3">
                    {loading ? (
                      <p className="text-xs text-app-muted">
                        Memuat rencana...
                      </p>
                    ) : storageError ? (
                      <p className="text-sm text-app-muted">
                        Rencana tidak tersedia.
                      </p>
                    ) : (
                      <>
                        <p className="text-sm font-medium">
                          {hasMeetingPoint
                            ? 'Titik kumpul tersimpan'
                            : 'Titik kumpul belum diisi'}
                        </p>
                        <p className="text-xs text-app-muted">
                          {validContacts} kontak darurat tersimpan
                        </p>
                      </>
                    )}
                  </div>
                )}

                {path === '/simulasi' && (
                  <div className="border-t border-app-border pt-3">
                    <p className="text-sm font-medium">
                      {scenarios.length} skenario edukasi
                    </p>
                    <p className="text-xs text-app-muted">
                      Tersedia offline setelah aplikasi siap.
                    </p>
                  </div>
                )}

                {path === '/kartu-darurat' && (
                  <div className="space-y-1 border-t border-app-border pt-3">
                    <p className="text-sm font-medium">
                      {loading
                        ? 'Memuat kartu...'
                        : storageError
                          ? 'Status kartu tidak tersedia'
                          : cardAvailable
                            ? 'Data kartu tersedia'
                            : 'Kartu belum dilengkapi'}
                    </p>
                    {!loading && !storageError && (
                      <p className="text-xs text-app-muted">
                        {cardAvailable
                          ? hasMeetingPoint && validContacts > 0
                            ? 'Titik kumpul dan kontak tersimpan.'
                            : 'Sebagian informasi masih perlu dilengkapi.'
                          : 'Tambahkan informasi melalui Rencana Keluarga.'}
                      </p>
                    )}
                  </div>
                )}
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <Notice>
        EvakuAksi adalah alat bantu kesiapsiagaan, bukan sistem
        peringatan dini atau prediksi bencana. Selalu ikuti informasi
        dan instruksi resmi pihak berwenang.
      </Notice>
    </div>
  )
}
