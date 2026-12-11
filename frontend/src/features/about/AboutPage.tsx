import { Card } from '../../components/ui/Card'

export function AboutPage() {
  return (
    <section className="space-y-5">
      <h1 className="text-3xl font-bold">Tentang EvakuAksi</h1>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Tujuan aplikasi</h2>
        <p className="text-sm leading-relaxed text-app-muted">
          EvakuAksi membantu masyarakat memahami informasi
          bencana geologi dan mempersiapkan rencana keselamatan.
          Aplikasi bukan pengganti otoritas kebencanaan.
        </p>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Sumber informasi</h2>
        <p className="text-sm leading-relaxed text-app-muted">
          Integrasi informasi resmi dirancang menggunakan MAGMA
          Indonesia. Data fixture untuk pengujian bersifat sintetis
          dan bukan informasi bencana aktual.
        </p>
        <a
          href="https://magma.esdm.go.id/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block text-sm font-semibold text-brand-700 underline"
        >
          MAGMA Indonesia
        </a>
      </Card>

      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Privasi</h2>
        <p className="text-sm leading-relaxed text-app-muted">
          Fitur lokasi dirancang untuk meminta persetujuan pengguna
          sebelum koordinat dikirim melalui infrastruktur Cloudflare
          dan layanan terkait MAGMA. Data pribadi keluarga dan
          rencana keselamatan dirancang tetap berada di perangkat.
          Fitur tersebut belum aktif pada tahap foundation ini.
        </p>
      </Card>
    </section>
  )
}
