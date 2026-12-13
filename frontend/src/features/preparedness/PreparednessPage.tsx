import {
  useEffect,
  useMemo,
  useState,
} from 'react'
import { Link } from 'react-router'
import type {
  ChecklistItem,
  Envelope,
  FamilyProfile,
  HazardContext,
  HazardKind,
  PreparednessPlan,
} from '@evakuaksi/contracts'
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  Eye,
  Info,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react'

import { Card } from '../../components/ui/Card'
import { Notice } from '../../components/ui/Notice'
import { Button } from '../../components/ui/Button'
import { useOnlineStatus } from '../../hooks/useOnlineStatus'
import {
  hazardState,
  localStorageAdapter,
  LocalPersistenceError,
  selectEngineHazards,
  useHazardState,
} from '../../services/storage'

import { GEOLOGY_GLOSSARY } from './rulesCatalog'
import {
  buildPreparednessSpeechText,
  confirmPlanReview,
  createEmptyPlan,
  evaluatePreparedness,
  isReportEligibleForRevision,
  mergePreparednessPlan,
  summarizeChecklist,
  toggleChecklistItem,
} from './ruleEngine'

type FilterMode = 'all' | 'review' | 'pending' | 'done'

const UNAVAILABLE_CONTEXT: Envelope<HazardContext> = {
  status: 'unavailable',
  data: null,
  source: null,
  expiresAt: null,
  error: {
    code: 'UPSTREAM_UNAVAILABLE',
    message: 'Profil bahaya lokasi belum diperiksa.',
  },
}

const FAMILY_OPTIONS: {
  key: keyof FamilyProfile
  label: string
  hint: string
}[] = [
  {
    key: 'elderly',
    label: 'Lansia',
    hint: 'Menambahkan obat rutin, catatan medis, dan pembagian pendamping khusus.',
  },
  {
    key: 'children',
    label: 'Bayi atau anak kecil',
    hint: 'Menambahkan perlengkapan anak/bayi dan kartu identitas darurat anak.',
  },
  {
    key: 'mobilityAssistance',
    label: 'Bantuan mobilitas',
    hint: 'Menambahkan kesiapan alat bantu gerak serta rencana transportasi & pendamping.',
  },
  {
    key: 'pets',
    label: 'Hewan peliharaan / ternak',
    hint: 'Menambahkan kandang, pakan darurat, dan pengecekan titik penampungan.',
  },
]

const HAZARD_LABELS: Record<HazardKind, string> = {
  volcano: 'Gunung Api',
  earthquake: 'Gempa Bumi',
  tsunami: 'Tsunami',
  ground_movement: 'Gerakan Tanah',
}

function formatDate(value: string | null) {
  if (!value) return 'Tidak tersedia'

  const parsed = new Date(value)

  if (Number.isNaN(parsed.getTime())) {
    return 'Tidak tersedia'
  }

  return (
    parsed.toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Jakarta',
    }) + ' WIB'
  )
}

function StateBadge({ state }: { state: ChecklistItem['state'] }) {
  if (state === 'done') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
        <CheckCircle2 size={13} aria-hidden="true" />
        Selesai
      </span>
    )
  }

  if (state === 'review') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
        <AlertTriangle size={13} aria-hidden="true" />
        Perlu Ditinjau
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
      <Circle size={13} aria-hidden="true" />
      Belum Selesai
    </span>
  )
}

export function PreparednessPage() {
  const online = useOnlineStatus()
  const shared = useHazardState()

  const [storedPlan, setStoredPlan] = useState<PreparednessPlan | null>(null)
  const [planLoaded, setPlanLoaded] = useState(false)
  const [hasSavedPlan, setHasSavedPlan] = useState(false)
  const [persistenceError, setPersistenceError] = useState<string | null>(null)
  const [persistenceStatus, setPersistenceStatus] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [filter, setFilter] = useState<FilterMode>('all')
  const [largeText, setLargeText] = useState(false)
  const [showGlossary, setShowGlossary] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [speechNotice, setSpeechNotice] = useState<string | null>(null)

  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now())
    }, 15000)

    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadPlan() {
      try {
        const existing = await localStorageAdapter.getPlan()
        if (cancelled) return

        if (existing) {
          setStoredPlan(existing)
          setHasSavedPlan(true)
        } else {
          setStoredPlan(createEmptyPlan())
          setHasSavedPlan(false)
        }
        setPersistenceError(null)
      } catch (error) {
        if (cancelled) return

        setStoredPlan(createEmptyPlan())
        setHasSavedPlan(false)
        setPersistenceError(
          error instanceof LocalPersistenceError
            ? error.message
            : 'Rencana kesiapsiagaan tersimpan gagal dibaca.',
        )
      } finally {
        if (!cancelled) {
          setPlanLoaded(true)
        }
      }
    }

    void loadPlan()

    const unsubscribeReset = hazardState.subscribeReset(() => {
      setPlanLoaded(false)
      setPersistenceStatus(null)

      // Defer until the synchronous storage deletion completes.
      void Promise.resolve().then(() => {
        if (!cancelled) void loadPlan()
      })
    })

    return () => {
      cancelled = true
      unsubscribeReset()
    }
  }, [])

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel()
      }
    }
  }, [])

  const engineHazards = useMemo(
    () => selectEngineHazards(shared, online, now),
    [shared, online, now],
  )

  const activeContext: Envelope<HazardContext> =
    engineHazards?.context ?? UNAVAILABLE_CONTEXT

  const activeReport = engineHazards?.report ?? null

  const effectivePlan = useMemo(() => {
    const base = storedPlan ?? createEmptyPlan()
    const output = evaluatePreparedness(
      {
        context: activeContext,
        report: activeReport,
        family: base.family,
        previousPlan: base,
      },
      now,
    )

    return mergePreparednessPlan(base, {
      family: base.family,
      engineOutput: output,
      location:
        activeContext.status === 'fresh'
          ? { ...activeContext.data.location }
          : base.location,
      nowIso: base.updatedAt,
    })
  }, [storedPlan, activeContext, activeReport, now])

  const summary = useMemo(
    () => summarizeChecklist(effectivePlan.checklist),
    [effectivePlan.checklist],
  )

  const reportData = activeReport ? activeReport.data : null

  const reportEligible = isReportEligibleForRevision(
    activeContext,
    activeReport,
    now,
  )

  const contextIsFresh = activeContext.status === 'fresh'

  const filteredItems = useMemo(() => {
    if (filter === 'all') return effectivePlan.checklist
    return effectivePlan.checklist.filter(item => item.state === filter)
  }, [effectivePlan.checklist, filter])

  async function persistNextPlan(
    candidate: PreparednessPlan,
    successMessage: string,
  ) {
    setSaving(true)
    setPersistenceError(null)
    setPersistenceStatus(null)

    try {
      const latestExisting =
        await localStorageAdapter.getPlan()

      const nextToSave: PreparednessPlan = {
        ...candidate,
        id: latestExisting?.id ?? candidate.id,
        location:
          activeContext.status === 'fresh'
            ? { ...activeContext.data.location }
            : latestExisting
              ? latestExisting.location
              : candidate.location,
        meetingPoint: latestExisting
          ? latestExisting.meetingPoint
          : candidate.meetingPoint,
        contacts: latestExisting
          ? latestExisting.contacts
          : candidate.contacts,
        updatedAt: new Date().toISOString(),
      }

      await localStorageAdapter.savePlan(nextToSave)
      setStoredPlan(nextToSave)
      setHasSavedPlan(true)
      setPersistenceStatus(successMessage)
    } catch (error) {
      setPersistenceError(
        error instanceof LocalPersistenceError
          ? error.message
          : 'Rencana gagal disimpan pada perangkat.',
      )
    } finally {
      setSaving(false)
    }
  }

  function handleToggleFamily(key: keyof FamilyProfile) {
    const nextFamily: FamilyProfile = {
      ...effectivePlan.family,
      [key]: !effectivePlan.family[key],
    }

    const nextOutput = evaluatePreparedness(
      {
        context: activeContext,
        report: activeReport,
        family: nextFamily,
        previousPlan: effectivePlan,
      },
      Date.now(),
    )

    const nextPlan = mergePreparednessPlan(effectivePlan, {
      family: nextFamily,
      engineOutput: nextOutput,
    })

    setStoredPlan(nextPlan)
    void persistNextPlan(
      nextPlan,
      'Profil kebutuhan keluarga dan checklist diperbarui serta disimpan.',
    )
  }

  function handleToggleItem(itemId: string) {
    const nextPlan = toggleChecklistItem(effectivePlan, itemId)
    setStoredPlan(nextPlan)
    void persistNextPlan(nextPlan, 'Progres checklist disimpan pada perangkat.')
  }

  function handleConfirmReview() {
    const current = selectEngineHazards(
      hazardState.getState(),
      navigator.onLine,
      Date.now(),
    )

    if (
      !current ||
      !isReportEligibleForRevision(
        current.context,
        current.report,
        Date.now(),
      ) ||
      current.report?.data?.revisionKey !==
        effectivePlan.observedRevisionKey
    ) {
      setPersistenceError(
        'Perbarui laporan resmi sebelum mengonfirmasi peninjauan.',
      )
      return
    }

    const nextPlan = confirmPlanReview(effectivePlan)
    setStoredPlan(nextPlan)
    void persistNextPlan(
      nextPlan,
      'Peninjauan rencana terhadap pembaruan rekomendasi MAGMA berhasil dikonfirmasi.',
    )
  }

  function handleSaveExplicit() {
    void persistNextPlan(
      effectivePlan,
      'Rencana kesiapsiagaan berhasil disimpan pada perangkat ini.',
    )
  }

  async function handleClearPlan() {
    if (
      !window.confirm(
        'Hapus seluruh data rencana kesiapsiagaan dan informasi tersimpan di perangkat ini?',
      )
    ) {
      return
    }

    setPersistenceError(null)
    setPersistenceStatus(null)

    try {
      await localStorageAdapter.clearPersonalData()
      setStoredPlan(createEmptyPlan())
      setHasSavedPlan(false)
      setPersistenceStatus(
        'Seluruh data pribadi rencana kesiapsiagaan berhasil dihapus dari perangkat.',
      )
    } catch (error) {
      setPersistenceError(
        error instanceof LocalPersistenceError
          ? error.message
          : 'Data rencana gagal dihapus.',
      )
    }
  }

  function handleToggleSpeech() {
    setSpeechNotice(null)

    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      setSpeechNotice(
        'Fitur pembacaan suara browser tidak tersedia pada perangkat ini.',
      )
      return
    }

    if (speaking) {
      window.speechSynthesis.cancel()
      setSpeaking(false)
      return
    }

    window.speechSynthesis.cancel()
    const current = selectEngineHazards(
      hazardState.getState(),
      navigator.onLine,
      Date.now(),
    )

    const freshReport =
      current?.context.status === 'fresh' &&
      current.report?.status === 'fresh'
        ? current.report.data
        : null

    const freshnessWarning = freshReport
      ? 'Informasi laporan diambil dari sumber resmi. '
      : 'Data laporan terkini tidak dapat diverifikasi. Ringkasan berikut hanya untuk persiapan umum dan rencana tersimpan. '

    const utterance = new SpeechSynthesisUtterance(
      freshnessWarning +
        buildPreparednessSpeechText(
          effectivePlan,
          summary,
          freshReport,
        ),
    )
    utterance.lang = 'id-ID'
    utterance.rate = 0.95
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => {
      setSpeaking(false)
      setSpeechNotice('Pemutaran suara berhenti atau tidak didukung browser.')
    }

    setSpeaking(true)
    window.speechSynthesis.speak(utterance)
  }

  return (
    <div className={largeText ? 'space-y-6 text-base' : 'space-y-6'}>
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <p className="text-xs font-semibold tracking-widest text-brand-700">
            LANGKAH KESIAPSIAGAAN
          </p>
          <h1 className="text-3xl font-bold">Persiapan Saya &amp; Keluarga</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-app-muted">
            Checklist deterministik berbasis profil keluarga dan informasi resmi
            MAGMA Indonesia, PVMBG. Aplikasi tidak menggantikan arahan otoritas
            kebencanaan.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => setLargeText(prev => !prev)}
            aria-pressed={largeText}
          >
            <Eye size={16} aria-hidden="true" />
            {largeText ? 'Teks Normal' : 'Mode Teks Besar'}
          </Button>

          <Button
            variant="secondary"
            onClick={handleToggleSpeech}
            aria-pressed={speaking}
          >
            {speaking ? (
              <VolumeX size={16} aria-hidden="true" />
            ) : (
              <Volume2 size={16} aria-hidden="true" />
            )}
            {speaking ? 'Hentikan Suara' : 'Bacakan Ringkasan'}
          </Button>
        </div>
      </section>

      {speechNotice && <Notice tone="warning">{speechNotice}</Notice>}

      {!online && (
        <Notice tone="warning">
          Anda sedang offline. Perubahan checklist tetap tersimpan di perangkat,
          namun data kebencanaan terbaru tidak dapat diambil.
        </Notice>
      )}

      {/* Konteks Informasi Resmi MAGMA */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-brand-50 p-3 text-brand-700">
              <Info size={22} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">
                Konteks Informasi Resmi MAGMA
              </h2>
              <p className="text-xs text-app-muted">
                Sumber informasi: MAGMA Indonesia, PVMBG
              </p>
            </div>
          </div>

          <span
            className={
              contextIsFresh
                ? 'rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800'
                : 'rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800'
            }
          >
            {activeContext.status === 'unavailable'
              ? 'Lokasi belum diperiksa'
              : contextIsFresh
                ? 'Data masih berlaku'
                : 'Data kedaluwarsa / offline'}
          </span>
        </div>

        {activeContext.status === 'unavailable' ? (
          <div className="space-y-3">
            <Notice>
              Belum ada profil bahaya lokasi aktif. Checklist dasar dan profil
              keluarga tetap tersedia. Memeriksa lokasi di halaman Informasi akan
              menambahkan item spesifik bahaya bila data resmi masih berlaku.
            </Notice>
            <Link
              to="/informasi"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-app-border px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
            >
              Periksa Lokasi di Informasi Bencana
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {!contextIsFresh && (
              <Notice tone="warning">
                Data lokasi berstatus kedaluwarsa atau berasal dari sesi luring.
                Sistem tidak menghasilkan rekomendasi bahaya baru dari data lama.
                Perbarui pemeriksaan lokasi saat terhubung internet.
              </Notice>
            )}

            <div className="rounded-xl bg-brand-50 p-4 text-sm">
              <p className="font-semibold text-brand-700">
                {[activeContext.data.city, activeContext.data.province]
                  .filter(Boolean)
                  .join(', ') || 'Lokasi terpilih'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {activeContext.data.hazards.map(entry => (
                  <span
                    key={entry.kind}
                    className={
                      entry.coverage === 'identified'
                        ? 'rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900'
                        : 'rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700'
                    }
                  >
                    {HAZARD_LABELS[entry.kind]}:{' '}
                    {entry.coverage === 'identified'
                      ? 'Teridentifikasi'
                      : entry.coverage === 'not_identified'
                        ? 'Tidak teridentifikasi'
                        : 'Belum diketahui'}
                  </span>
                ))}
              </div>
            </div>

            {reportData && (
              <div className="space-y-2 rounded-xl border border-app-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    Laporan Resmi: {reportData.volcanoName}
                  </p>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
                    Status resmi: {reportData.officialStatus ?? 'Tidak tersedia'}
                  </span>
                </div>
                {activeReport?.status !== 'fresh' && (
                  <Notice tone="warning">
                    Laporan lama. Jangan gunakan sebagai dasar
                    keputusan keselamatan terkini.
                  </Notice>
                )}
                <p className="whitespace-pre-wrap text-sm leading-relaxed">
                  {reportData.officialRecommendation ??
                    'Rekomendasi resmi tidak tersedia.'}
                </p>
                <p className="flex items-center gap-1 text-xs text-app-muted">
                  <Clock size={13} aria-hidden="true" />
                  Publikasi: {formatDate(reportData.publishedAt)} • Diambil:{' '}
                  {formatDate(activeReport?.source.retrievedAt ?? null)}
                </p>
              </div>
            )}

            <p className="text-xs text-app-muted">
              Tidak teridentifikasi atau belum diketahui bukan berarti lokasi
              aman dari bencana. Sumber: MAGMA Indonesia, PVMBG. Aplikasi bukan
              merupakan kanal peringatan resmi PVMBG.
            </p>
          </div>
        )}
      </Card>

      {/* Adaptive Readiness Tracker */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-brand-50 p-3 text-brand-700">
              <RefreshCw size={22} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">
                Adaptive Readiness Tracker
              </h2>
              <p className="text-sm text-app-muted">
                Memantau perubahan revisi rekomendasi resmi MAGMA untuk menandai
                checklist yang perlu ditinjau ulang.
              </p>
            </div>
          </div>

          {effectivePlan.reviewRequired ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
              <ShieldAlert size={14} aria-hidden="true" />
              Perlu Peninjauan Ulang
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              <Check size={14} aria-hidden="true" />
              {reportEligible &&
              effectivePlan.observedRevisionKey !== null &&
              effectivePlan.reviewedRevisionKey ===
                effectivePlan.observedRevisionKey
                ? 'Selaras dengan Terakhir Ditinjau'
                : 'Belum Terverifikasi'}
            </span>
          )}
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-xl border border-app-border p-3">
            <p className="text-app-muted">Revisi Laporan Terpantau</p>
            <p className="mt-1 min-w-0 whitespace-normal font-mono font-semibold text-slate-800 [overflow-wrap:anywhere]">
              {effectivePlan.observedRevisionKey === null
                ? 'Belum ada'
                : effectivePlan.observedRevisionKey.length > 16
                  ? `${effectivePlan.observedRevisionKey.slice(0, 8)}…${effectivePlan.observedRevisionKey.slice(-4)}`
                  : effectivePlan.observedRevisionKey}
            </p>
          </div>
          <div className="rounded-xl border border-app-border p-3">
            <p className="text-app-muted">Revisi Terakhir Ditinjau</p>
            <p className="mt-1 min-w-0 whitespace-normal font-mono font-semibold text-slate-800 [overflow-wrap:anywhere]">
              {effectivePlan.reviewedRevisionKey === null
                ? 'Belum dikonfirmasi'
                : effectivePlan.reviewedRevisionKey.length > 16
                  ? `${effectivePlan.reviewedRevisionKey.slice(0, 8)}…${effectivePlan.reviewedRevisionKey.slice(-4)}`
                  : effectivePlan.reviewedRevisionKey}
            </p>
          </div>
          <div className="rounded-xl border border-app-border p-3">
            <p className="text-app-muted">Waktu Konfirmasi Terakhir</p>
            <p className="mt-1 font-semibold text-slate-800">
              {formatDate(effectivePlan.reviewedAt)}
            </p>
          </div>
        </div>

        {effectivePlan.reviewRequired && (
          <Notice tone="warning">
            <div className="space-y-3">
              <p className="font-semibold">
                Pembaruan rekomendasi resmi MAGMA terdeteksi (revisi:{' '}
                {effectivePlan.observedRevisionKey === null
                  ? 'Tidak tersedia'
                  : effectivePlan.observedRevisionKey.length > 16
                    ? `${effectivePlan.observedRevisionKey.slice(0, 8)}…${effectivePlan.observedRevisionKey.slice(-4)}`
                    : effectivePlan.observedRevisionKey}).
              </p>
              <p>
                Periksa kembali item bertanda &ldquo;Perlu Ditinjau&rdquo; sesuai
                rekomendasi resmi terbaru di atas, lalu konfirmasi peninjauan.
                Sistem tidak mengubah status bahaya ataupun menerbitkan perintah
                evakuasi otomatis.
              </p>
              <Button
                onClick={handleConfirmReview}
                disabled={!planLoaded || saving || !reportEligible}
              >
                <CheckCircle2 size={16} aria-hidden="true" />
                Konfirmasi Rencana Sudah Ditinjau
              </Button>
            </div>
          </Notice>
        )}

        {!effectivePlan.reviewRequired &&
          reportEligible &&
          effectivePlan.reviewedRevisionKey !==
            effectivePlan.observedRevisionKey && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-50 p-4">
              <p className="text-sm text-brand-700">
                Laporan resmi gunung api aktif tersedia (revisi{' '}
                <span className="font-mono font-semibold">
                  {effectivePlan.observedRevisionKey}
                </span>
                ). Konfirmasikan agar menjadi dasar pemantauan perubahan
                berikutnya.
              </p>
              <Button
                onClick={handleConfirmReview}
                disabled={!planLoaded || saving || !reportEligible}
              >
                <Check size={16} aria-hidden="true" />
                Tandai Sudah Ditinjau
              </Button>
            </div>
          )}
      </Card>

      {/* 1. Profil Kebutuhan Keluarga */}
      <Card className="space-y-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-brand-50 p-3 text-brand-700">
            <Users size={22} aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">
              Siapa saja yang tinggal bersama Anda?
            </h2>
            <p className="text-sm text-app-muted">
              Pilih profil kebutuhan keluarga untuk menyesuaikan daftar persiapan
              secara otomatis berdasarkan aturan kesiapsiagaan.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {FAMILY_OPTIONS.map(option => {
            const active = effectivePlan.family[option.key]
            return (
              <button
                key={option.key}
                type="button"
                aria-pressed={active}
                onClick={() => handleToggleFamily(option.key)}
                disabled={!planLoaded || saving}
                className={
                  active
                    ? 'flex items-start gap-3 rounded-2xl border-2 border-brand-700 bg-brand-50 p-4 text-left transition-colors'
                    : 'flex items-start gap-3 rounded-2xl border border-app-border bg-white p-4 text-left transition-colors hover:bg-slate-50'
                }
              >
                <span className="mt-0.5 text-brand-700">
                  {active ? (
                    <CheckCircle2 size={20} aria-hidden="true" />
                  ) : (
                    <Circle size={20} aria-hidden="true" />
                  )}
                </span>
                <span>
                  <span className="block font-semibold text-slate-900">
                    {option.label}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-app-muted">
                    {option.hint}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </Card>

      {/* 2. Progres & Checklist Kesiapsiagaan */}
      <Card className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-brand-50 p-3 text-brand-700">
              <ClipboardCheck size={22} aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">
                Checklist Kesiapsiagaan Keluarga
              </h2>
              <p className="text-xs text-app-muted">
                {summary.done} dari {summary.total} tugas persiapan selesai (
                {summary.percent}%). Persentase ini mengukur penyelesaian tugas,
                bukan tingkat keamanan dari bencana.
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            onClick={() => setShowGlossary(prev => !prev)}
            aria-expanded={showGlossary}
          >
            <BookOpen size={16} aria-hidden="true" />
            {showGlossary ? 'Tutup Kamus Istilah' : 'Kamus Istilah Geologi'}
          </Button>
        </div>

        <div
          className="h-3 w-full overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuenow={summary.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progres penyelesaian checklist kesiapsiagaan"
        >
          <div
            className="h-full rounded-full bg-brand-700 transition-all"
            style={{ width: `${summary.percent}%` }}
          />
        </div>

        {showGlossary && (
          <div className="grid gap-3 rounded-2xl border border-app-border bg-slate-50 p-4 sm:grid-cols-2">
            {GEOLOGY_GLOSSARY.map(entry => (
              <div
                key={entry.term}
                className="rounded-xl bg-white p-3 text-xs leading-relaxed"
              >
                <p className="font-semibold text-brand-700">{entry.term}</p>
                <p className="mt-1 text-slate-700">{entry.plain}</p>
              </div>
            ))}
          </div>
        )}

        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filter daftar persiapan"
        >
          {(
            [
              { id: 'all', label: `Semua (${summary.total})` },
              { id: 'review', label: `Perlu Ditinjau (${summary.review})` },
              { id: 'pending', label: `Belum Selesai (${summary.pending})` },
              { id: 'done', label: `Selesai (${summary.done})` },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              aria-pressed={filter === tab.id}
              className={
                filter === tab.id
                  ? 'rounded-xl bg-brand-700 px-3 py-2 text-xs font-semibold text-white'
                  : 'rounded-xl border border-app-border bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-brand-50'
              }
            >
              {tab.label}
            </button>
          ))}
        </div>

        {filteredItems.length === 0 ? (
          <Notice>Tidak ada item pada kategori filter ini.</Notice>
        ) : (
          <ul className="space-y-3">
            {filteredItems.map(item => (
              <li
                key={item.id}
                className={
                  item.state === 'review'
                    ? 'rounded-2xl border-2 border-amber-400 bg-amber-50/40 p-4'
                    : item.state === 'done'
                      ? 'rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4'
                      : 'rounded-2xl border border-app-border bg-white p-4'
                }
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <button
                    type="button"
                    onClick={() => handleToggleItem(item.id)}
                    disabled={!planLoaded || saving}
                    aria-pressed={item.state === 'done'}
                    className="flex flex-1 items-start gap-3 text-left"
                  >
                    <span className="mt-0.5 text-brand-700">
                      {item.state === 'done' ? (
                        <CheckCircle2 size={20} aria-hidden="true" />
                      ) : item.state === 'review' ? (
                        <AlertTriangle
                          size={20}
                          className="text-amber-700"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle size={20} aria-hidden="true" />
                      )}
                    </span>

                    <span className="space-y-1.5">
                      <span
                        className={
                          item.state === 'done'
                            ? 'block font-semibold text-slate-600 line-through'
                            : 'block font-semibold text-slate-900'
                        }
                      >
                        {item.title}
                      </span>
                      <span className="block text-xs leading-relaxed text-app-muted">
                        {item.reason}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        Sumber panduan:{' '}
                        {item.sources.map(source => source.title).join('; ')}
                      </span>
                    </span>
                  </button>

                  <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                      {item.hazard ? HAZARD_LABELS[item.hazard] : 'Umum / Keluarga'}
                    </span>
                    <StateBadge state={item.state} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* 3. Penyimpanan Lokal & Koordinasi P04 */}
      <Card className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Penyimpanan Rencana Lokal</h2>
          <p className="text-xs leading-relaxed text-app-muted">
            Rencana kesiapsiagaan disimpan secara lokal di perangkat Anda tanpa
            enkripsi aplikasi dan tidak dikirim ke server.
            Lokasi aktif yang masih berlaku dapat ikut disimpan
            ketika Anda mengubah atau menyimpan rencana.
            Pembaruan ini menjaga
            data titik kumpul serta kontak darurat pada Rencana Keluarga tetap
            utuh. Terakhir diperbarui:{' '}
            {hasSavedPlan ? formatDate(effectivePlan.updatedAt) : 'Belum disimpan'}
            .
          </p>
        </div>

        {persistenceError && (
          <Notice tone="error">{persistenceError}</Notice>
        )}

        {persistenceStatus && !persistenceError && (
          <Notice tone="info">{persistenceStatus}</Notice>
        )}

        <div className="flex flex-wrap gap-3">
          <Button
            onClick={handleSaveExplicit}
            disabled={!planLoaded || saving}
          >
            <ClipboardCheck size={16} aria-hidden="true" />
            {saving ? 'Menyimpan...' : 'Simpan Rencana Kesiapsiagaan'}
          </Button>

          <Link
            to="/keluarga"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-app-border px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
          >
            Lengkapi Rencana Keluarga
            <ArrowRight size={16} aria-hidden="true" />
          </Link>

          <Button
            variant="secondary"
            onClick={() => void handleClearPlan()}
            disabled={!planLoaded || saving}
            className="text-red-700 hover:bg-red-50"
          >
            <Trash2 size={16} aria-hidden="true" />
            Hapus Data Rencana
          </Button>
        </div>
      </Card>

      <Notice>
        Sumber informasi kebencanaan: MAGMA Indonesia, PVMBG. Aplikasi ini
        merupakan alat bantu kesiapsiagaan dan bukan merupakan kanal peringatan
        resmi PVMBG.
      </Notice>
    </div>
  )
}
