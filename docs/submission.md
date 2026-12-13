# EvakuAksi | Dokumentasi hasil karya

Tim JOZZZJIZZZ — MAGMA API Hack 2026 — 13 Desember 2026

## Latar belakang

Informasi resmi tentang bahaya geologi sangat penting, tetapi informasi saja belum tentu membantu seseorang mengetahui tindakan persiapan yang relevan untuk dirinya dan keluarganya. Kebutuhan anak, lansia, bantuan mobilitas, dan hewan peliharaan dapat berbeda. Gangguan internet juga dapat membatasi akses informasi pada saat diperlukan. EvakuAksi dirancang untuk menjembatani informasi dan tindakan kesiapsiagaan, bukan menggantikan sumber resmi.

## Solusi dan pengguna

EvakuAksi adalah PWA berbahasa Indonesia bagi masyarakat dan keluarga. Pengguna tidak membutuhkan akun untuk fitur MVP. Informasi lokasi diperoleh setelah tindakan eksplisit pengguna. Checklist dan rencana keluarga disimpan pada browser perangkat; kartu darurat membaca rencana yang sama. Tidak ada database profil pengguna di server.

## Alur penggunaan

1. Tentukan lokasi pada Informasi, melalui koordinat manual atau GPS yang diizinkan pengguna. Lihat hasil dan sumber resmi, waktu data dan kesegaran; peta eksternal hanya diaktifkan atas pilihan pengguna.
2. Buka Persiapan, pilih kebutuhan keluarga dan selesaikan tugas yang sesuai. Tugas adaptif diturunkan oleh aturan deterministik, bukan prediksi risiko. Perubahan rekomendasi resmi yang memenuhi syarat dapat memicu peninjauan ulang tugas terkait.
3. Isi titik kumpul yang telah disepakati dan kontak darurat di Rencana Keluarga. Aplikasi tidak memverifikasi keamanan titik kumpul.
4. Akses Kartu Darurat untuk membaca rencana lokal; gunakan Simulasi untuk berlatih empat jenis bahaya geologi. Skor latihan bukan ukuran peluang selamat.
5. Beranda menyajikan ringkasan lokasi dan progres tugas tersimpan. Simpan informasi lokasi secara eksplisit bila diperlukan untuk akses setelah refresh. Saat offline, data tersimpan tidak dianggap sebagai informasi terkini.

## Pemanfaatan API MAGMA

Gateway backend mengakses layanan MAGMA yang sah untuk lookup konteks bahaya lokasi, daftar gunung api, serta laporan aktivitas gunung api. WMS publik menampilkan lapisan gunung api, gempa bumi, tsunami, dan gerakan tanah setelah aktivasi peta. Sistem mempertahankan klasifikasi resmi, nama objek dan rekomendasi sebagaimana tersedia, membedakan fresh/stale/unavailable, serta tidak menganggap unknown sebagai aman. Fresh berarti masih dalam masa berlaku cache, bukan jaminan keselamatan. Sumber: MAGMA Indonesia, PVMBG. Laporan yang tidak menyediakan waktu publikasi ditandai tidak tersedia.

## Inovasi dan nilai

- Dampak: membantu keluarga menerjemahkan informasi menjadi langkah persiapan yang dapat dikerjakan.
- Inovasi: checklist berbasis aturan dan pelacakan revisi rekomendasi resmi; data tersimpan dan latihan lokal dapat dibuka tanpa internet setelah PWA siap.
- Integrasi MAGMA: konteks lokasi, laporan resmi, dan peta sebagai masukan informasi, bukan sekadar tautan eksternal.
- Kualitas teknis: kontrak TypeScript bersama, validasi input, cache terbatas, pengelolaan kuota, secret scan, regression dan deployment dengan rollback.
- Keberlanjutan: arsitektur modular, lockfile dan panduan operasional memudahkan pengembangan selanjutnya. Akses MAGMA pascakompetisi memerlukan otorisasi yang sesuai; keberlanjutan layanan tidak dijanjikan tanpa izin dan sumber daya.

## Teknologi dan akses

React, TypeScript, Vite, Tailwind CSS, Leaflet native, Express, Node.js, SQLite, service worker, localStorage, Nginx dan Cloudflare Tunnel. Rincian versi dan lisensi lihat inventaris komponen. Demo: https://evakuaksi.my.id. Repository: https://github.com/AsterisXxX/evakuaksi. Petunjuk instalasi fixture yang tidak memerlukan kredensial tersedia pada README.

## Batasan MVP

Tidak ada prediksi bencana, penetapan zona aman otomatis, registrasi akun, sinkronisasi cloud keluarga, atau penjaminan panggilan saat offline. Riwayat feed gempa dan gerakan tanah tersendiri bukan bagian MVP; konteks bahaya lokasi dan WMS mencakup jenis bahaya tersebut. Offline memerlukan shell yang telah tersedia dan penyimpanan lokal yang tidak dihapus. Data lokal tidak terenkripsi. Validasi perangkat fisik lebih luas, aksesibilitas formal dan uji dampak masyarakat masih menjadi pengembangan berikutnya.

## Rujukan aturan

Peraturan MAGMA API Hack 2026, bagian 6–7 (hasil karya dan penilaian), Lampiran Ketentuan Teknis dan Keamanan bagian 7–10. Dokumen ini bukan sertifikasi kepatuhan dari panitia.
