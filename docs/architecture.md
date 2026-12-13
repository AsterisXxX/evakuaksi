# Arsitektur EvakuAksi

Baseline aplikasi: `e2c90e81fc4f8f4b0a815a62615e45e1a8afa361`.

## Deployment

```mermaid
flowchart TD
  U[Browser PWA] -->|HTTPS| CF[Cloudflare Tunnel]
  CF --> N[Nginx loopback 8280]
  N -->|Static files| F[Versioned frontend release]
  N -->|Relative API| B[Express loopback 3200]
  B --> M[MAGMA API]
  B --> S[(SQLite cache and quota state)]
  U -->|Explicit map activation| W[MAGMA WMS and OSM tiles]
  U --> L[(LocalStorage)]
  U --> SW[Service worker shell cache]
```

Gateway memakai release direktori immutable, symlink aktif yang dapat diganti atomik, dan shared hashed assets untuk kompatibilitas dengan browser lama. Cloudflare adalah layanan transport hosting eksternal; komponen tunnel client dipisahkan dari layanan terkelolanya. Migrasi ke reverse proxy HTTPS lain merupakan opsi desain, bukan deployment yang telah diuji.

## Endpoint yang diimplementasikan

| Internal | MAGMA upstream |
|---|---|
| GET /api/health | Tidak memanggil upstream |
| GET /api/hazards/location?lat=&lng= | /api/public/geohazard/my-location |
| GET /api/volcanoes | /api/v2/volcano/list |
| GET /api/volcanoes/:code/activity | /api/v2/volcano/var/:code |

Autentikasi stakeholder ditangani server melalui POST /api/login/stakeholder. Kredensial tidak dibawa frontend. Base upstream `https://vsi.esdm.go.id/data`. WMS `https://vsi.esdm.go.id/data/api/public/geohazard/map-layer/wms`. Dokumen API: https://documenter.getpostman.com/view/8106830/2sBY4Mu1rW.

## Data flow

```mermaid
flowchart LR
  A[Explicit location lookup] --> B[Validated API gateway]
  B --> C[Official hazard context]
  C --> D[Freshness and matching report selection]
  D --> E[Deterministic preparedness rules]
  P[Family profile] --> E
  E --> L[Canonical PreparednessPlan]
  F[Family plan editor] --> L
  L --> K[Emergency card]
  L --> H[Dashboard saved progress]
  C --> H
  T[Static fictional scenarios] --> X[Decision simulation]
```

Backend validates koordinat dan respons, menggunakan cache serta pembatasan kuota. TTL lokasi dan aktivitas 300 detik, daftar gunung api 3600 detik. Envelope membedakan fresh, stale, unavailable. Klasifikasi resmi tidak dihitung ulang.

Rule engine menggunakan baseline, kebutuhan keluarga, dan bahaya teridentifikasi yang masih memenuhi freshness. Data stale/unavailable tidak menghasilkan rekomendasi spesifik bahaya baru; tugas sebelumnya dapat dipertahankan. Revision key membandingkan tuple kode gunung api, status dan rekomendasi resmi melalui SHA-256; perubahan timestamp saja bukan perubahan rekomendasi. Rekomendasi kosong tidak menjadi dasar revisi. Dashboard membaca state dan saved plan tanpa memanggil API atau GPS otomatis.

## Data lokal

`evakuaksi:preparedness-plan:v1`: ID, versi schema, koordinat tersimpan, profil keluarga, checklist, titik kumpul, kontak, metadata review, timestamp. `evakuaksi:hazard-snapshot:v1`: snapshot yang sengaja disimpan; dipulihkan sebagai stale. Data pribadi tidak dikirim ke backend oleh fitur rencana keluarga. Service worker menyimpan shell dan static assets, bukan respons API. Tidak ada sinkronisasi cloud. Penulisan antar-tab tidak transaksional.

## Pembagian modul

P01 backend, API contract, deployment; P02 geospatial dan informasi; P03 rule engine dan checklist; P04 family plan, simulator, emergency card. Dashboard adalah projection lintas fitur. Shared contracts dan adapter mengurangi ketidakcocokan data antarmodul.
