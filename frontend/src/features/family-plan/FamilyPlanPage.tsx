import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import {
  Users,
  MapPin,
  Phone,
  Plus,
  Trash2,
  Save,
  ShieldCheck,
  CreditCard,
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
  createContact,
  extractFamilyPlan,
  MAX_CONTACTS,
  mergeFamilyPlan,
  sameFamilyPlan,
  validateFamilyPlan,
  type FamilyPlanDraft,
} from './familyPlan'

const fieldClass =
  'w-full rounded-xl border border-app-border bg-white px-3 py-3 text-sm text-app-foreground'

const emptyDraft: FamilyPlanDraft = {
  meetingPoint: '',
  contacts: [],
}

function errorMessage(error: unknown): string {
  return error instanceof LocalPersistenceError
    ? error.message
    : 'Rencana keluarga tidak dapat diproses.'
}

export function FamilyPlanPage() {
  const [draft, setDraft] = useState<FamilyPlanDraft>(emptyDraft)
  const [saved, setSaved] = useState<FamilyPlanDraft>(emptyDraft)
  const [planId, setPlanId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const savingRef = useRef(false)

  const dirty = !sameFamilyPlan(draft, saved)

  useEffect(() => {
    let active = true

    async function load() {
      try {
        const plan = await localStorageAdapter.getPlan()

        if (!active) return

        const fields = extractFamilyPlan(plan)

        setDraft(fields)
        setSaved(fields)
        setPlanId(plan?.id ?? null)
        setLoaded(true)
      } catch (cause) {
        if (active) setError(errorMessage(cause))
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!dirty) return

    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warn)

    return () => {
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])

  function updateContact(
    id: string,
    field: 'label' | 'phone',
    value: string,
  ) {
    setStatus(null)
    setDraft(current => ({
      ...current,
      contacts: current.contacts.map(contact =>
        contact.id === id
          ? { ...contact, [field]: value }
          : contact,
      ),
    }))
  }

  function addContact() {
    if (draft.contacts.length >= MAX_CONTACTS) return

    setStatus(null)

    const contact = createContact()

    setDraft(current => ({
      ...current,
      contacts: [...current.contacts, contact],
    }))
  }

  function removeContact(id: string) {
    setStatus(null)
    setDraft(current => ({
      ...current,
      contacts: current.contacts.filter(
        contact => contact.id !== id,
      ),
    }))
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!loaded || savingRef.current) return

    setError(null)
    setStatus(null)

    const validationError = validateFamilyPlan(draft)

    if (validationError) {
      setError(validationError)
      return
    }

    savingRef.current = true
    setSaving(true)

    try {
      const latest = await localStorageAdapter.getPlan()

      if (
        (planId !== null && latest?.id !== planId) ||
        !sameFamilyPlan(extractFamilyPlan(latest), saved)
      ) {
        setError(
          'Data keluarga telah berubah atau dihapus. ' +
          'Muat ulang halaman sebelum menyimpan kembali.',
        )
        return
      }

      const next = mergeFamilyPlan(latest, draft)

      await localStorageAdapter.savePlan(next)

      const fields = extractFamilyPlan(next)

      setSaved(fields)
      setDraft(fields)
      setPlanId(next.id)
      setStatus('Rencana keluarga berhasil disimpan di perangkat.')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="rounded-2xl bg-brand-700 p-6 text-white">
        <Users className="mb-4 size-8" aria-hidden="true" />

        <p className="text-sm font-medium text-white/80">
          Kesiapsiagaan keluarga
        </p>

        <h1 className="mt-1 text-2xl font-bold">
          Rencana Keluarga
        </h1>

        <p className="mt-2 max-w-xl text-sm leading-relaxed text-white/90">
          Sepakati titik kumpul dan siapkan kontak penting
          sebelum keadaan darurat terjadi.
        </p>
      </header>

      <Notice>
        <div className="flex items-start gap-3">
          <ShieldCheck
            className="mt-0.5 size-5 shrink-0"
            aria-hidden="true"
          />
          <p>
            Data disimpan hanya di browser perangkat ini,
            tidak dikirim ke server, dan belum terenkripsi.
            Hindari memasukkan informasi sensitif pada
            perangkat bersama.
          </p>
        </div>
      </Notice>

      {loading && <Notice>Memuat rencana keluarga...</Notice>}

      {error && <Notice tone="error">{error}</Notice>}

      {status && <Notice>{status}</Notice>}

      {!loading && !loaded && (
        <Button onClick={() => window.location.reload()}>
          Coba muat ulang
        </Button>
      )}

      {loaded && (
        <form onSubmit={save} className="space-y-5">
          <fieldset disabled={saving} className="min-w-0 space-y-5">
            <Card className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-brand-50 p-3">
                  <MapPin
                    className="size-5 text-brand-700"
                    aria-hidden="true"
                  />
                </div>

                <div>
                  <h2 className="font-bold">Titik Kumpul</h2>
                  <p className="text-sm text-app-muted">
                    Lokasi yang telah disepakati bersama keluarga
                  </p>
                </div>
              </div>

              <label className="block space-y-2">
                <span className="text-sm font-medium">
                  Nama atau deskripsi lokasi
                </span>

                <textarea
                  className={fieldClass}
                  rows={3}
                  maxLength={300}
                  value={draft.meetingPoint}
                  placeholder="Contoh: lokasi kumpul yang telah disepakati keluarga"
                  onChange={event => {
                    setStatus(null)
                    setDraft(current => ({
                      ...current,
                      meetingPoint: event.target.value,
                    }))
                  }}
                />
              </label>

              <p className="text-xs leading-relaxed text-app-muted">
                Pastikan lokasi sesuai dengan arahan evakuasi
                dari petugas. Aplikasi tidak memverifikasi
                keamanan titik kumpul yang dipilih.
              </p>
            </Card>

            <Card className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-brand-50 p-3">
                  <Phone
                    className="size-5 text-brand-700"
                    aria-hidden="true"
                  />
                </div>

                <div className="flex-1">
                  <h2 className="font-bold">Kontak Darurat</h2>

                  <p className="text-sm text-app-muted">
                    {draft.contacts.length}/{MAX_CONTACTS} kontak
                  </p>
                </div>
              </div>

              {draft.contacts.length === 0 && (
                <div className="rounded-xl border border-dashed border-app-border p-6 text-center">
                  <Phone
                    className="mx-auto mb-3 size-6 text-app-muted"
                    aria-hidden="true"
                  />

                  <p className="text-sm font-semibold">
                    Belum ada kontak darurat
                  </p>

                  <p className="mt-1 text-sm text-app-muted">
                    Tambahkan keluarga atau orang yang
                    dapat dihubungi saat keadaan darurat.
                  </p>
                </div>
              )}

              {draft.contacts.map((contact, index) => (
                <div
                  key={contact.id}
                  className="space-y-3 rounded-xl border border-app-border p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold">
                      Kontak {index + 1}
                    </span>

                    <Button
                      variant="ghost"
                      className="text-critical"
                      aria-label={`Hapus kontak ${index + 1}`}
                      onClick={() => removeContact(contact.id)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      Hapus
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-2">
                      <span className="text-sm font-medium">
                        Nama atau hubungan
                      </span>

                      <input
                        className={fieldClass}
                        value={contact.label}
                        maxLength={80}
                        required
                        placeholder="Contoh: Ibu"
                        onChange={event =>
                          updateContact(
                            contact.id,
                            'label',
                            event.target.value,
                          )
                        }
                      />
                    </label>

                    <label className="block space-y-2">
                      <span className="text-sm font-medium">
                        Nomor telepon
                      </span>

                      <input
                        className={fieldClass}
                        type="tel"
                        inputMode="tel"
                        autoComplete="off"
                        value={contact.phone}
                        maxLength={30}
                        required
                        placeholder="08..."
                        onChange={event =>
                          updateContact(
                            contact.id,
                            'phone',
                            event.target.value,
                          )
                        }
                      />
                    </label>
                  </div>
                </div>
              ))}

              <Button
                variant="secondary"
                className="w-full"
                disabled={draft.contacts.length >= MAX_CONTACTS}
                onClick={addContact}
              >
                <Plus className="size-4" aria-hidden="true" />
                Tambah Kontak
              </Button>
            </Card>

            <Card className="space-y-3">
              <p className="text-sm text-app-muted" aria-live="polite">
                {dirty
                  ? 'Ada perubahan yang belum disimpan.'
                  : planId
                    ? 'Tidak ada perubahan yang belum disimpan.'
                    : 'Rencana belum disimpan.'}
              </p>

              <Button
                type="submit"
                className="w-full sm:w-auto"
                disabled={saving || (!dirty && planId !== null)}
              >
                <Save className="size-4" aria-hidden="true" />

                {saving ? 'Menyimpan...' : 'Simpan Rencana'}
              </Button>
            </Card>
          </fieldset>
        </form>
      )}

      {dirty && (
        <Notice tone="warning">
          Simpan perubahan sebelum berpindah halaman.
        </Notice>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <Link
          to="/kartu-darurat"
          onClick={event => {
            if (dirty && !window.confirm(
              'Perubahan belum disimpan. Tetap lanjut?',
            )) event.preventDefault()
          }}
          className="flex min-h-16 items-center gap-3 rounded-xl border border-app-border bg-white p-4 text-sm font-semibold text-brand-700"
        >
          <CreditCard className="size-5" aria-hidden="true" />
          <span className="flex-1">Buka Kartu Darurat</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>

        <Link
          to="/persiapan"
          onClick={event => {
            if (dirty && !window.confirm(
              'Perubahan belum disimpan. Tetap lanjut?',
            )) event.preventDefault()
          }}
          className="flex min-h-16 items-center gap-3 rounded-xl border border-app-border bg-white p-4 text-sm font-semibold text-brand-700"
        >
          <ShieldCheck className="size-5" aria-hidden="true" />
          <span className="flex-1">Kelola Profil Kesiapsiagaan</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  )
}
