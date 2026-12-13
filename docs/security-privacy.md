# Keamanan, privasi dan batasan

## Boundary

- Kredensial MAGMA dan token hanya server-side; konfigurasi contoh `backend/.env.example` tidak memuat rahasia. Jangan memasukkan konfigurasi runtime, database cache, token, atau log privat dalam paket source.
- HTTPS pada demo publik; backend dan Nginx mendengarkan loopback. Pembatasan permintaan dan kuota, validasi input, serta penanganan token diterapkan di gateway.
- Tidak ada fungsi unggah berkas maupun administrasi publik dalam MVP.
- Koordinat hanya dikirim atas tindakan lookup pengguna, tanpa tracking GPS background. Peta eksternal diaktifkan secara eksplisit; tile/WMS provider dapat menerima metadata permintaan. Logging koordinat tidak diaktifkan pada gateway; telemetri penyedia layanan eksternal bukan sesuatu yang dapat dijamin tidak ada.
- Rencana keluarga, kontak, profil dan checklist disimpan secara lokal, belum terenkripsi. Hindari perangkat bersama. Fitur penghapusan data menghapus plan dan snapshot pada browser; tidak menjamin penghapusan data di perangkat lain atau backup browser.
- Cache API tidak dicampur dengan service-worker shell cache. Offline dan stale diberi batasan. Tidak ada estimasi status resmi atau prediksi bencana.

## Bukti

Pemindaian final tanggal 13 Desember 2026:

- Gitleaks history scan: PASS, 0 temuan.
- Final tracked source scan: PASS, 0 temuan.
- Final frontend artifact scan: PASS, 0 temuan.
- npm audit full dependency tree: 0 kerentanan dilaporkan.
- npm audit production dependencies: 0 kerentanan dilaporkan.

Mirror Git mencatat 27 reachable commits, sedangkan Gitleaks
melaporkan 26 commits scanned. Perbedaan cakupan hitungan ini
dicatat dan tidak dianggap sebagai bukti bahwa setiap commit
telah diperiksa secara independen.

Lampiran hasil pemindaian tersedia pada `docs/evidence/`.


Tidak ada jaminan keamanan mutlak; pengujian dilakukan pada scope MVP. Public API health tidak membuktikan setiap upstream selalu tersedia. Riwayat release lama dipertahankan untuk rollback, termasuk artifact React Leaflet lama; tidak menjadi bagian build aktif dan tidak boleh diklaim terhapus dari riwayat. Distribusi historical artifacts dan notices perlu perhatian terpisah.
