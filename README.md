# RoguePond — Ekosistem Kolam 3D

**Versi 1.0.0 | GitHub Pages-ready | Three.js 0.187.0**

RoguePond adalah simulasi kolam ikan air tawar interaktif yang berjalan sepenuhnya di browser. Seluruh geometri 3D, corak ikan, tekstur permukaan, gerakan dan simulasi ekosistem dibuat secara prosedural dengan JavaScript. Tidak ada backend, API key, CDN, Blender, atau proses build yang diperlukan.

- **Repositori**: [rogue-dev-studio/ecosystem-simulator](https://github.com/rogue-dev-studio/ecosystem-simulator)
- **Live Site (GitHub Pages)**: [rogue-dev-studio.github.io/ecosystem-simulator](https://rogue-dev-studio.github.io/ecosystem-simulator/)

![Pratinjau RoguePond](./assets/preview.png)

## Publikasi dengan GitHub Pages

Pastikan seluruh isi situs berada langsung di **root** repositori, sejajar dengan `index.html`. Sertakan `.nojekyll`, `.gitattributes`, `.gitignore`, `favicon.svg`, `LICENSE`, `style.css`, serta folder `src/`, `vendor/`, dan `assets/` — jangan menaruhnya di dalam subfolder tambahan.

Di repositori GitHub (`rogue-dev-studio/ecosystem-simulator`):

1. Buka **Settings → Pages**.
2. Pada **Build and deployment**, pilih **Deploy from a branch**, atur branch **`main`** dan folder **`/(root)`**, lalu pilih **Save**.
3. Setelah proses deployment selesai, buka [https://rogue-dev-studio.github.io/ecosystem-simulator/](https://rogue-dev-studio.github.io/ecosystem-simulator/). Tidak ada proses *build* yang perlu dijalankan.

Semua import menggunakan jalur relatif dan pustaka dikemas di folder `vendor/`, sehingga aplikasi juga berjalan di subpath GitHub Pages tanpa ketergantungan CDN.

### Menjalankan secara lokal

Jangan membuka `index.html` secara langsung melalui `file://` karena browser memblokir ES modules. Jalankan server HTTP dari root proyek:

```bash
python -m http.server 8080
```

Atau `npm run serve`, lalu buka `http://localhost:8080/` (dapat juga menggunakan VS Code Live Server). Browser membutuhkan WebGL 2 dan dukungan JavaScript modern; aktifkan *hardware acceleration*. Node.js tidak wajib untuk menjalankan aplikasi (hanya dibutuhkan bila ingin menjalankan unit test).

## Penggunaan

- **Jam lokal**: format DD-MM-YYYY HH:mm:ss (24 jam), mengambil waktu perangkat.
- **Waktu simulasi**: terpisah dari jam lokal; 1×, 60×, 600×, 3.600×, 21.600×, 86.400× dan tombol +1 hari. Jeda menghentikan proses biologis dan animasi ikan/air.
- **Kamera**: drag untuk orbit, scroll/pinch untuk zoom, klik ikan atau daftar untuk memilih. Mode 3D, atas, permukaan, ikuti ikan dan layar penuh.
- **Populasi**: 12 ikan awal dalam 4 tipe (Koi, Goldfish, Shubunkin, Common carp). Tambah ikan (spesies, jumlah, kelamin, usia, warna, pola), ganti nama atau keluarkan ikan. Maksimum gabungan 84 ikan dan telur.
- **Data individu**: spesies ilmiah, ID, umur, panjang, tahap hidup, jenis kelamin, kesehatan, kenyang, generasi, induk, pola, tiga gen warna, status reproduksi.
- **Reproduksi**: pasangan dewasa satu tipe dan berkondisi sehat dapat menghasilkan telur secara otomatis; telur menetas setelah masa inkubasi simulasi. Warna/pola dan ID induk diwariskan, ukuran bertumbuh seiring umur. Cari ikan, filter tipe, lihat telur dan log kejadian.
- **Ekosistem**: pakan manual dan otomatis, sebar pakan di tempat tertentu, penggembalaan alga, limbah, filter, aerator, kualitas air, suhu, oksigen dan pH. Kondisi buruk atau umur maksimum dapat menyebabkan kematian.
- **Penyimpanan**: autosave `localStorage` setiap 10 detik, tombol Simpan, backup/impor JSON, reset konfirmasi. Saat dibuka kembali, mode 1× mencatat sampai tujuh hari progres offline; mode dipercepat tidak dilanjutkan ketika halaman ditutup. Data terikat pada origin/browser.
- **Ekspor**: CSV seluruh populasi, JSON backup ekosistem, GLB model ikan terpilih. GLB berisi geometri ikan statis, UV, warna vertex dan material PBR; animasi renang prosedural hanya berjalan di aplikasi.
- **Grafis**: PBR physical/standard materials, normal map sisik dan air, pencahayaan lingkungan, bayangan, caustics prosedural, bebatuan, tanaman air, daun teratai dan bunga. Mode Siang (default agar ikan terlihat), malam dan pencahayaan mengikuti jam lokal; kualitas tinggi dan ringan.

**Percobaan reproduksi:** gunakan pakan otomatis, filter, aerator dan perkembangbiakan aktif; pilih kecepatan 21.600× atau 86.400×, kemudian amati panel Telur, Menetas dan Log. Proses membutuhkan waktu biologis simulasi, bukan kelahiran instan.

## Struktur proyek

```text
ecosystem-simulator/
├── .gitattributes
├── .gitignore
├── .nojekyll
├── LICENSE
├── README.md
├── favicon.svg
├── index.html                 UI utama
├── package.json               Skrip test & static server lokal
├── style.css                  Layout responsif dan tema
├── src/
│   ├── main.js                Kontrol UI, waktu, persistensi, ekspor
│   ├── sim.js                 Model ekosistem, genetik, telur, umur
│   ├── geometry.js            Mesh tubuh, sirip, mata, UV, material ikan
│   └── pond.js                Lingkungan kolam, kamera dan renderer
├── vendor/                    Three.js, OrbitControls, GLTFExporter & Lucide (lokal)
├── assets/
│   ├── preview.png            Tangkapan render aplikasi
│   └── RoguePond-Koi.glb      Contoh model GLB hasil ekspor dari aplikasi
└── tests/
    ├── test.mjs               Uji deterministik simulasi dan topologi mesh
    ├── results.json           Hasil uji mesin simulasi dan mesh
    ├── browser-results.json   Hasil smoke test Chromium
    └── gltf-validation.json   Laporan validasi Khronos glTF Validator
```

## Pengujian

```bash
node tests/test.mjs
# atau
npm test
```

Uji 120 hari menggunakan RNG deterministik; memeriksa penetasan, data induk, populasi maksimum, serialisasi, pakan, umur, indeks, koordinat finite, UV, normal, degenerasi, edge incidence dan sirip DoubleSide. Tubuh menggunakan ring parametris dengan dua pole yang disambung; inspeksi topology menggabungkan UV seam berdasarkan posisi. Sirip adalah membran mesh terbuka yang sengaja dua sisi.

## Batasan yang perlu diketahui

- Estetika menargetkan nuansa natural dengan real-time PBR prosedural, bukan fotogrametri, foto asli atau ray tracing. Tampilan dan FPS bergantung pada GPU, driver, dan browser. Gunakan mode Ringan bila perangkat lambat.
- Model biologis disederhanakan untuk demonstrasi; waktu pertumbuhan, reproduksi, parameter air, jumlah telur yang bertahan dan warisan warna bukan prediksi budidaya nyata. Goldfish/Shubunkin serta Koi/Common carp diperlakukan sebagai tipe berbeda untuk menjaga kesederhanaan aturan kawin.
- Model ekspor tidak mencakup skeleton, animasi, kolam, atau simulasi. Animasi body bend prosedural di browser tidak diekspor. Tidak ada uji self-intersection menyeluruh untuk seluruh lingkungan atau pose dinamis; mesh tubuh dan sirip diuji secara numerik.
- Batas populasi merupakan batas performa aplikasi, bukan rekomendasi kepadatan ikan.

## Lisensi & Dependensi

- **RoguePond**: [MIT License](LICENSE) — Copyright © 2026 [Rogue Development (Rogue Dev Studio)](https://github.com/rogue-dev-studio).
- **Three.js**: MIT License, lihat [vendor/LICENSE](vendor/LICENSE).
- **Lucide**: ISC / MIT License, lihat [vendor/LUCIDE-LICENSE](vendor/LUCIDE-LICENSE).

Contoh aset: `assets/RoguePond-Koi.glb` merupakan hasil ekspor langsung dari aplikasi dan tervalidasi tanpa error/warning pada `tests/gltf-validation.json` (Khronos glTF Validator). `assets/preview.png` adalah tangkapan render browser sebenarnya (software rendering, bukan benchmark perangkat pengguna).
