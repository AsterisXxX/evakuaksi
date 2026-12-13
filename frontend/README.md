# EvakuAksi Frontend

React + TypeScript + Vite PWA. Petunjuk instalasi, fixture, pengujian, dan batasan ada pada [README repository](../README.md). Mode produksi menggunakan relative `/api` melalui gateway HTTPS. Preview port 4183 tidak memiliki API proxy bawaan. Data fixture bukan informasi resmi. Jangan memasukkan kredensial MAGMA ke variabel frontend.

Modul: dashboard, disasters, preparedness, family-plan, simulation, emergency-card. Shared storage dan API berada di `src/services`. Service worker dibangun melalui `scripts/generate-sw.mjs` dan menyimpan shell, bukan respons API.
