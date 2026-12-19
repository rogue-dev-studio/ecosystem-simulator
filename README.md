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
- **Kamera**: drag untuk orbit, scroll/pinch untuk zoom, klik ikan atau daftar untuk memilih. Mode kolam (3D, atas, permukaan, ikuti ikan, layar penuh) serta **kamera POV mengikuti Lin** dari berbagai arah (**Depan**, **Belakang**, **Samping**, **Sinematik**, dan **Mata/POV** orang pertama).
- **Populasi**: 12 ikan awal dalam 4 tipe (Koi, Goldfish, Shubunkin, Common carp). Tambah ikan (spesies, jumlah, kelamin, usia, warna, pola), ganti nama atau keluarkan ikan. Maksimum gabungan 84 ikan dan telur.
- **Data individu**: spesies ilmiah, ID, umur, panjang, tahap hidup, jenis kelamin, kesehatan, kenyang, generasi, induk, pola, tiga gen warna, status reproduksi.
- **Reproduksi**: pasangan dewasa satu tipe dan berkondisi sehat dapat menghasilkan telur secara otomatis; telur menetas setelah masa inkubasi simulasi. Warna/pola dan ID induk diwariskan, ukuran bertumbuh seiring umur. Cari ikan, filter tipe, lihat telur dan log kejadian.
- **Ekosistem**: pakan manual dan otomatis (ditebarkan langsung oleh Lin pada kecepatan ≤ 600×), sebar pakan di titik kolam tertentu, penggembalaan alga, limbah, filter, aerator, kualitas air, suhu, oksigen dan pH. Kondisi buruk atau umur maksimum dapat menyebabkan kematian.
- **Karakter penjaga kolam (Lin)**: model 3D `assets/Lin_GameKit/Lin_LOD1.glb` (`GLTFLoader.js` lokal) hadir sebagai penjaga kolam dengan berbagai **skenario otomatis** (duduk santai di gubuk, berjalan tepi kolam, berjongkok memeriksa air, peregangan di padang rumput, mengobrol ke ikan, menyapa burung/burung hantu/kupu-kupu, hingga berlari berteduh saat hujan), lengkap dengan **nav-surface berjalan mulus** (batu tepi kolam, batu besar, tangga dan dek gubuk kayu dapat dinaiki langsung seperti permukaan tanah, dengan kecepatan langkah halus yang sinkron animasi), **penghindaran/lompatan halus** (melompati semak, menghindar ke samping saat bertemu batang pohon, serta jalur dinding/meja gubuk yang bebas macet), dan **kepekaan penuh terhadap cuaca, payung, petir, & jadwal tidur** (menikmati cerah, bereaksi saat berangin, **berlari berteduh ke gubuk saat hujan tanpa membawa payung**, **membuka payung 3D berkerangka presisi saat keluar dari gubuk di tengah hujan** dengan pose lengan & jari menggenggam gagang payung secara alami sementara payung lipat di tiang gubuk menghilang, efek **tetes hujan terblokir** oleh atap gubuk, kanopi payung, dan tubuh Lin lengkap dengan **percikan & tetesan tepi payung**, kaget saat kilatan petir menyambar, serta jadwal tidur **20:30–06:00** sehingga di awal malam 18:00–20:29 Lin tetap terjaga sebelum otomatis berbaring tidur dengan kepala tepat di atas bantal tikar gubuk). Tersedia panel **Aksi Lin** di sisi kiri untuk meminta Lin **Jalan**, **Cek air**, **Regang**, **Menari**, **Ke gubuk**, **Tidur**, **Sapa**, atau kembali ke mode **Otomatis** (semua aksi bekerja langsung bahkan saat Lin sedang duduk/tidur di gubuk). Saat memberi pakan manual maupun otomatis (kecepatan ≤ 600×), **Lin menopang mangkuk pakan kayu cekung menghadap ke atas dengan kedua tangan** (atau satu tangan kanan bila tangan kiri memegang payung), berjalan melalui jalur darat bebas hambatan menuju titik target, lalu **melempar pelet pakan secara parabolik dari tangannya** ke air. Dialog Lin disuarakan dalam **Bahasa Indonesia** via Web Speech API (tersinkron dengan pengaturan audio) beserta **subtitle** langsung di bagian bawah viewport.
- **Penyimpanan**: autosave `localStorage` setiap 10 detik, tombol Simpan, backup/impor JSON, reset konfirmasi. Saat dibuka kembali, mode 1× mencatat sampai tujuh hari progres offline; mode dipercepat tidak dilanjutkan ketika halaman ditutup. Data terikat pada origin/browser.
- **Ekspor**: CSV seluruh populasi, JSON backup ekosistem, GLB model ikan terpilih. GLB berisi geometri ikan statis, UV, warna vertex dan material PBR; animasi renang prosedural hanya berjalan di aplikasi.
- **Grafis**: PBR physical/standard materials, normal map sisik dan air, pencahayaan lingkungan, bayangan, caustics prosedural, bebatuan, tanaman air, daun teratai dan bunga, serta area taman yang diperluas (`64 × 64 m`) dengan kontur perbukitan landai, hamparan rumput multi-varietas melengkung yang menyelimuti seluruh taman, pepohonan 3D berbatang lengkung berakar dan berdaun ranting botani (willow menjuntai, maple Jepang, pohon peneduh, dan cemara) yang bergoyang tertiup angin, semak berdaun, serta **gubuk/saung kayu tradisional** beratap rumbia/ijuk berlapis lengkap dengan batu pijakan, bangku L, tikar, meja teh, dan lentera hangat otomatis saat senja/malam. Mode Siang (default agar ikan terlihat), malam dan pencahayaan mengikuti jam lokal; kualitas tinggi dan ringan.
- **Suara alam**: soundscape prosedural real-time berbasis Web Audio API (tanpa file audio eksternal): riak dan tubuh air kolam, angin tenang saat cerah yang berbeda jelas dari deru angin kencang (`windWhoosh`, desau ilalang `windFoliage`, dan siulan lembut `windWhistle`) saat berangin/badai, hujan bertingkat (tirai hujan, rintik di permukaan air & daun, guyuran hujan lebat `rainHeavy`, tetesan individual, serta petir & guruh tersinkronisasi), aliran filter, gelembung aerator, kicau burung, jangkrik, dan katak.
- **Cuaca, cahaya matahari & satwa kolam**: mode cuaca **Otomatis**, **Cerah**, **Berangin**, **Gerimis**, **Hujan**, **Hujan lebat**, dan **Badai petir** (lengkap dengan kilatan petir 3D dan guruh). Saat **Cerah**, pencahayaan terang hangat dengan halo & sorot cahaya matahari serta caustics berkilau; saat hujan, jumlah, kecepatan, panjang garis, kemiringan, dan riak hujan 3D meningkat sesuai intensitas. Sesekali hadir **kupu-kupu**, **capung**, **burung taman** (3 ekor), **katak kolam**, serta **burung hantu malam** (`assets/RogueOwl-v2.0.glb`) yang muncul pada waktu malam (non-badai), terbang/melayang di antara dahan pohon tinggi dan atap gubuk kayu, berkedip, menoleh, bersuara *hoot* lembut, serta bereaksi saat disentuh.
- **Mode rekaman & layout**: pada layar desktop (`≥ 931px`), posisi viewport 3D terkunci tetap di layar sementara **panel kiri dan panel kanan bisa di-scroll mandiri** tanpa menggeser viewport. Kontrol bawah dipindah ke **tab khusus di panel kanan** (`Ikan`, `Telur`, `Waktu`, `Ringkas`, `Suara`, `Log`). Area viewport tetap siku-siku bebas overlay HUD, mendukung pemilihan **aspek rasio** (`Bebas`, `16:9`, `9:16`, `1:1`, `4:3`), serta tombol ikon untuk menyembunyikan/menampilkan panel **kiri**, **bar kamera**, dan **kanan**.
- **Kontrol suara per-kanal (termasuk mute suara Lin)**: tersedia tombol cepat **Suara** (master) dan **Lin** (`mic`/`mic-off`) di atas viewport, serta mixer lengkap di tab **Suara** panel kanan untuk mute dan atur volume masing-masing kanal (**Suara utama**, **Suara Lin** + toggle **Subtitle Lin** terpisah, **Air & kolam**, **Cuaca & hujan**, **Satwa alam**, dan **Efek interaksi**).

**Percobaan reproduksi:** gunakan pakan otomatis, filter, aerator dan perkembangbiakan aktif; pilih kecepatan 21.600× atau 86.400×, kemudian amati panel Telur, Menetas dan Log. Proses membutuhkan waktu biologis simulasi, bukan kelahiran instan.

**Seleksi objek:** klik ikan, satwa yang sedang terlihat, Lin, batu, daun teratai, atau bunga untuk menampilkan informasi objek pada inspector di panel kanan. Klik ulang atau area kosong untuk menutup pilihan. Model satwa siang menggunakan `RogueButterfly-v1.0.glb`, `RogueDragonfly-v1.0.glb`, `RogueMunia-v1.0.glb`, dan `RogueSparrow-v1.0.glb`; kunang-kunang memakai `RogueFirefly-v1.0.glb` dan hanya muncul pada malam hari.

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
│   ├── audio.js               Soundscape alam prosedural (Web Audio API)
│   ├── caretaker.js           Karakter penjaga kolam (Lin), kolisi & skenario
│   ├── voice.js               Suara dialog Indonesia (TTS) & subtitle Lin
│   ├── effects.js             Gelombang angin, cuaca, hujan, & satwa
│   ├── wildlife.js            Kupu-kupu, capung, burung, & katak 3D
│   ├── sim.js                 Model ekosistem, genetik, telur, umur
│   ├── geometry.js            Mesh tubuh, sirip, mata, UV, material ikan
│   └── pond.js                Lingkungan kolam, kamera dan renderer
├── vendor/                    Three.js, OrbitControls, GLTFLoader, GLTFExporter & Lucide (lokal)
├── assets/
│   ├── Lin_GameKit/           Model 3D karakter Lin (GLB LOD0–LOD2)
│   ├── RogueOwl-v2.0.glb      Model 3D burung hantu malam (13 klip animasi)
│   ├── RogueButterfly-v1.0.glb, RogueDragonfly-v1.0.glb
│   ├── RogueMunia-v1.0.glb, RogueSparrow-v1.0.glb, RogueFirefly-v1.0.glb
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
