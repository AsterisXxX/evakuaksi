<div align="center">

<img src="frontend/public/icons/icon.svg" width="96" alt="EvakuAksi">

# EvakuAksi

### Kenali risiko. Siapkan diri.

**Tim JOZZZJIZZZ | MAGMA API Hackathon 2026**

[Live Application](https://evakuaksi.my.id) · [Dokumentasi Produk](docs/submission.md) · [Arsitektur](docs/architecture.md) · [Panduan Demo](docs/demo-script.md)

</div>

---

## Tentang EvakuAksi

EvakuAksi adalah Progressive Web Application (PWA) yang menjembatani informasi resmi kebencanaan dengan tindakan kesiapsiagaan personal dan keluarga. Pengguna dapat mengenali bahaya di sekitar, menyusun checklist adaptif, membuat rencana keluarga, berlatih mengambil keputusan, dan membuka kartu darurat tersimpan secara offline.

**Dari informasi menjadi tindakan kesiapsiagaan.**

> EvakuAksi bukan kanal peringatan resmi PVMBG, bukan alat prediksi bencana, dan bukan pengganti instruksi petugas. Data tidak teridentifikasi atau kedaluwarsa tidak berarti lokasi aman.

## Documentation Hub

| Dokumen | Isi |
|---|---|
| [Dokumentasi Produk](docs/submission.md) | Masalah, solusi, fitur dan manfaat |
| [Arsitektur Sistem](docs/architecture.md) | Arsitektur dan aliran data |
| [API Contract](packages/contracts/API.md) | Kontrak integrasi |
| [Frontend Guide](frontend/README.md) | Frontend dan PWA |
| [Backend Integration](docs/backend-integration.md) | Integrasi MAGMA |
| [Security & Privacy](docs/security-privacy.md) | Keamanan, privasi dan batasan |
| [Testing & Acceptance](docs/final-acceptance.md) | Bukti pengujian |
| [Component Inventory](docs/third-party-components.md) | Komponen dan lisensi |
| [AI Disclosure](docs/ai-disclosure.md) | Penggunaan asisten AI |
| [Demo Guide](docs/demo-script.md) | Naskah demonstrasi |
| [Deployment Guide](docs/frontend-deployment.md) | Deployment frontend |
| [Infrastructure](docs/infrastructure.md) | Infrastruktur |
| [Credential Recovery](docs/magma-credential-recovery.md) | Pemulihan akses resmi |
| [Verification Evidence](docs/evidence/) | Audit dan verifikasi |
| [Dependency Inventory CSV](docs/evidence/npm-components.csv) | Inventaris npm |
| [Third-party Notices](docs/evidence/third-party-notices/) | Teks lisensi komponen |

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Geospatial | Native Leaflet, MAGMA WMS, OpenStreetMap |
| Backend | Node.js, Express, TypeScript, Zod |
| Database | SQLite |
| Offline | Service Worker, Cache Storage, localStorage |
| Infrastructure | Nginx, systemd, Cloudflare Tunnel |
| QA | Vitest, GitHub Actions, Gitleaks, npm audit |

## Project Structure

```text
evakuaksi/
├── frontend/          PWA dan antarmuka pengguna
├── backend/           Integrasi API MAGMA
├── packages/contracts/ Shared contracts
├── infra/             Infrastruktur deployment
├── scripts/           Verification dan release tooling
├── docs/              Dokumentasi produk dan teknis
│   └── evidence/      Audit, inventory dan acceptance
└── README.md
```

## Fitur

| Halaman | Fungsi |
|---|---|
| Beranda | Ringkasan lokasi, kesegaran informasi, progres checklist tersimpan, rencana keluarga dan kartu darurat |
| Informasi | Lookup koordinat atas tindakan pengguna, konteks bahaya geologi, laporan aktivitas gunung api dan peta WMS |
| Persiapan | Checklist deterministik berdasarkan profil keluarga dan informasi bahaya yang memenuhi syarat, peninjauan ulang saat rekomendasi resmi berubah |
| Keluarga | Titik kumpul pilihan keluarga dan maksimal 10 kontak darurat |
| Simulasi | Empat skenario fiktif: gempa, tsunami, erupsi, gerakan tanah; umpan balik dan skor edukasi |
| Kartu Darurat | Informasi keluarga tersimpan, kebutuhan khusus dan tautan telepon; akses offline setelah shell tersedia |
| Tentang | Penjelasan batasan dan penghapusan data pribadi |

## Menjalankan secara lokal tanpa kredensial

Prasyarat: Node.js 22.24.0, npm 10.9.9, Git. Gunakan lockfile yang disertakan. Mode fixture memakai data sintetis, bukan data resmi terkini.

```sh
git clone https://github.com/AsterisXxX/evakuaksi.git
cd evakuaksi
# Jika menggunakan nvm:
nvm use
npm ci
npm run build --workspace=@evakuaksi/backend
```

Repository dapat memerlukan izin akses. Gunakan akun yang diberi akses oleh tim.

Terminal 1 (shell Linux/WSL, dari root repository):

```sh
NODE_ENV=development MAGMA_MODE=fixture FIXTURE_REVISION=v1 HOST=127.0.0.1 PORT=3201 npm run start --workspace=@evakuaksi/backend
```

Terminal 2:

```sh
npm run dev:fixture --workspace=@evakuaksi/frontend
```

Buka http://127.0.0.1:5183. Untuk produksi, ikuti `docs/frontend-deployment.md`, `docs/backend-integration.md` dan `docs/magma-credential-recovery.md` dengan akses MAGMA yang sah. Jangan menaruh kredensial dalam repository. `backend/.env.example` adalah contoh konfigurasi aman; bukan berkas kredensial live. Jangan menggunakan akses kompetisi untuk tujuan lain tanpa izin panitia.

## Pengujian

Hentikan server fixture manual sebelum menjalankan regression karena tes integrasi menggunakan port 3201/3202.

```sh
npm run build --workspace=@evakuaksi/backend
npm run verify --workspace=@evakuaksi/frontend
npm run test --workspace=@evakuaksi/backend
```

Pengujian terisolasi lengkap tersedia pada `scripts/qa/verify-workspace.sh`. Preview produksi (`npm run preview --workspace=@evakuaksi/frontend`) menyediakan shell pada port 4183; tidak memiliki proxy API bawaan. Untuk demonstrasi live, gunakan deployment HTTPS yang diotorisasi.

## Accepted Release

| Item | Hasil |
|---|---|
| Application baseline | `e2c90e81fc4f8f4b0a815a62615e45e1a8afa361` |
| Frontend regression | 196/196 PASS |
| Dashboard fixture acceptance | 14/14 PASS |
| Dashboard production acceptance | 10/10 PASS |
| Release CI | [SUCCESS](https://github.com/AsterisXxX/evakuaksi/actions/runs/49095224494) |
| Dependency inventory | 396 records |
| Third-party notices | 320 files |

Pengujian browser merupakan hasil pengujian operator tim. Hasil audit berlaku pada cakupan dan waktu pemindaian yang didokumentasikan, bukan jaminan keamanan mutlak.

## Attribution and Intellectual Property

Sumber informasi kebencanaan: **MAGMA Indonesia, PVMBG**.

Akses MAGMA mengikuti ketentuan kompetisi, termasuk perpanjangan akses bagi finalis hingga penilaian akhir selesai. Hasil karya diserahkan mengikuti ketentuan hak kekayaan intelektual MAGMA API Hackathon 2026. Komponen pihak ketiga tetap tunduk pada lisensi masing-masing.

Lihat [Component Inventory](docs/third-party-components.md) dan [AI Disclosure](docs/ai-disclosure.md). Dokumentasi engineering terdahulu merupakan catatan historis.

---

**EvakuAksi — Bersama lebih siap.**
