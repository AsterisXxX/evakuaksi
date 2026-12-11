import { Link } from 'react-router'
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
            Mulai Persiapan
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
              Lokasi belum ditentukan.
            </p>
          </div>
        </div>

        <Notice>
          Informasi bencana untuk lokasi Anda belum tersedia.
          Kondisi ini bukan indikasi bahwa lokasi Anda aman.
        </Notice>

        <Link
          to="/informasi"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-app-border px-4 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
        >
          Tentukan Lokasi
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </Card>

      <section aria-labelledby="feature-heading">
        <h2 id="feature-heading" className="mb-4 text-xl font-bold">
          Persiapkan dirimu
        </h2>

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
