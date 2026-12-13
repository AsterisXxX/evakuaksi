# Inventaris komponen dan lisensi

Versi npm yang tepat diambil dari lockfile, bukan rentang semver pada manifest. Inventaris lengkap serta salinan notice/lisensi package terinstal telah dikumpulkan menggunakan skrip audit internal tim dan tersedia pada `docs/evidence/`. Lampirkan `docs/evidence/npm-components.csv` dan `docs/evidence/third-party-notices/` pada submission. Tinjau komponen opsional yang tidak terinstal dan lisensi yang memerlukan kewajiban tambahan. Metadata bukan pengganti teks lisensi.

## Komponen non-npm dan layanan eksternal

| Komponen | Versi / identitas | Sumber | Lisensi / ketentuan |
|---|---|---|---|
| Node.js | 22.24.0 | https://nodejs.org | MIT dan notices komponen bawaan; sertakan teks dari distribusi bila ikut didistribusikan |
| npm | 10.9.9 | https://github.com/npm/cli | Artistic-2.0; tool build |
| SQLite | node:sqlite (versi engine per hasil runtime) | https://sqlite.org/copyright.html | Public domain untuk SQLite; binding mengikuti Node.js |
| Nginx | versi runtime per evidence | https://nginx.org | BSD-2-Clause |
| cloudflared | versi runtime per evidence | https://github.com/cloudflare/cloudflared | Apache-2.0; client open source |
| Cloudflare Tunnel hosted service | layanan terkelola, tanpa versi package | https://www.cloudflare.com/ | Ketentuan layanan penyedia; bukan klaim layanan hosted open source. Konfirmasi penerimaan panitia untuk ketentuan runtime bagian 10 |
| MAGMA API | endpoint resmi, v2 untuk list/VAR | https://documenter.getpostman.com/view/8106830/2sBY4Mu1rW | Akses dan data sesuai ketentuan kompetisi; bukan klaim lisensi open source atau izin redistribusi |
| MAGMA WMS | WMS 1.1.1 pada client | https://vsi.esdm.go.id/data/api/public/geohazard/map-layer/wms | Atribusi MAGMA Indonesia, PVMBG; konfirmasi ketentuan pemanfaatan data |
| OpenStreetMap data | data dinamis | https://www.openstreetmap.org/copyright | ODbL 1.0; atribusi OpenStreetMap contributors |
| OpenStreetMap standard tiles | layanan dinamis | https://operations.osmfoundation.org/policies/tiles/ | Tile usage policy; layanan berbeda dari lisensi data |
| Browser Web APIs | Service Worker, Cache Storage, localStorage, geolocation | https://developer.mozilla.org/ | API platform browser; bukan paket yang didistribusikan tim |
| Materi edukasi | Referensi pada rulesCatalog dan scenarios | BMKG, BPBD, Badan Geologi | Rujukan materi resmi; tautan sumber dicantumkan dalam aplikasi. Tidak mengklaim lisensi ulang konten sumber |
| Synthetic fixtures | v1/v2 | Repository EvakuAksi | Data uji sintetis tim, bukan dataset resmi; jangan disajikan sebagai live |

Tidak ada model machine learning, dataset training atau API LLM pada runtime MVP. Windows/WSL, editor, Git, Python dan alat audit merupakan alat lingkungan/pengembangan, bukan fitur runtime aplikasi.

React Leaflet 5.0.0 dan @react-leaflet/core 3.0.0 (Hippocratic-2.1) telah dihapus dari build aktif dan lockfile melalui migrasi native Leaflet. Riwayat source dan artifact rollback lama masih dapat memuatnya. Jangan mengklaim bahwa seluruh riwayat bebas komponen tersebut. Sebelum redistribusi historical artifacts, pastikan kewajiban lisensi historis dipenuhi.

**Pemeriksaan akhir wajib:** verifikasi lisensi non-npm di sumber resmi, konfirmasi syarat penggunaan MAGMA setelah kompetisi dan status layanan terkelola dengan panitia, serta tentukan lisensi source code milik tim dengan persetujuan semua pemilik hak. Tidak menetapkan lisensi karya tim secara sepihak.


## Final inventory evidence

Pengumpulan evidence tanggal 13 Desember 2026 menghasilkan
396 dependency records, tanpa metadata lisensi yang kosong
dan tanpa Hippocratic dependency pada lockfile final.
Seluruh installed runtime records memiliki setidaknya satu
top-level license atau notice file yang berhasil dikumpulkan.

Inventaris dan salinan notice tersedia di `docs/evidence/`.
Hasil ini tidak menggantikan pemeriksaan kewajiban lisensi
atau persetujuan ketentuan layanan eksternal.
