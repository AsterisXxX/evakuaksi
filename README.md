# EvakuAksi — Kenali risiko. Siapkan diri.

**Tim JOZZZJIZZZ | MAGMA API Hack 2026**

EvakuAksi adalah Progressive Web Application (PWA) yang menghubungkan informasi resmi kebencanaan dengan tindakan kesiapsiagaan personal dan keluarga. Aplikasi membantu pengguna mengenali informasi bahaya di sekitar, menyusun checklist, merencanakan titik kumpul, berlatih mengambil keputusan, serta mengakses kartu darurat lokal ketika internet terputus.

- Demo: https://evakuaksi.my.id
- Repository: https://github.com/AsterisXxX/evakuaksi
- Baseline aplikasi diterima: `e2c90e81fc4f8f4b0a815a62615e45e1a8afa361` (13 Desember 2026).

> EvakuAksi bukan kanal peringatan resmi PVMBG, bukan alat prediksi bencana, dan bukan pengganti instruksi petugas. Data tidak teridentifikasi atau kedaluwarsa tidak menunjukkan lokasi aman.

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

## Dokumentasi submission

- [Deskripsi dan cara kerja](docs/submission.md)
- [Arsitektur dan aliran data](docs/architecture.md)
- [Keamanan dan privasi](docs/security-privacy.md)
- [Komponen pihak ketiga](docs/third-party-components.md)
- [Pengungkapan penggunaan AI](docs/ai-disclosure.md)
- [Bukti acceptance](docs/final-acceptance.md)
- [Naskah video](docs/demo-script.md)

Dokumentasi engineering terdahulu dipertahankan sebagai catatan historis; status final mengacu pada baseline dan bukti acceptance terbaru. Sumber informasi kebencanaan: MAGMA Indonesia, PVMBG.
