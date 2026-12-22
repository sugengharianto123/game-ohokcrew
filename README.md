# Rolikuran

Kumpulan game kartu untuk nongkrong. Halaman pertama adalah **menu utama berikon**; game pertama yang sudah bisa dimainkan adalah **Rolikuran** (Kejar 21): **empat kartu, satu target 21, satu HP di tengah meja.** Semua pemain berpikir dan menekan nama di layar tanpa perlu mengetik jawaban; operator hanya dipakai saat membuktikan. Slot game kedua, **Poker**, sudah disiapkan di menu sebagai placeholder untuk dikembangkan berikutnya.

Dibangun sebagai web app mobile-first dengan React 19, TypeScript strict, Vite 8, `useReducer`, dan CSS biasa. Bisa dipasang sebagai PWA dan tetap jalan saat offline setelah kunjungan pertama.

## Menu game dan menambah game baru

- Halaman awal menampilkan ikon besar tiap game: **Rolikuran** (siap dimainkan) dan **Poker** (segera hadir).
- Daftar game berasal dari `src/games/catalog.ts` (`GAME_CATALOG`). Ikon digambar inline SVG di `src/components/GameIcon.tsx` lewat `src/components/GameMenuScreen.tsx`.
- `src/App.tsx` hanya mengatur navigasi `menu → game`, sedangkan seluruh alur Rolikuran berada di `src/games/rolikuran/RolikuranGame.tsx`.
- Jika ada permainan Rolikuran tersimpan di `localStorage`, kartu Rolikuran di menu menampilkan status **Lanjutkan**.
- Tautan undangan online `?room=KODE` tetap langsung membuka Rolikuran tanpa melewati menu.
- Placeholder Poker ada di `src/games/poker/PokerPlaceholderScreen.tsx`; panduan ringkas menambah game ada di `src/games/README.md`.
- Kunci penyimpanan lama (`kejar-21:game:v2` dan `kejar-21:online:v1`) dipertahankan agar simpanan dan sesi online yang sudah ada tidak hilang.

## Fitur Rolikuran (Kejar 21)

- **2–8 pemain** dalam satu perangkat, nama bebas (tidak boleh kosong, duplikat, atau lebih dari 16 karakter).
- **13 ronde × 4 kartu = 52 kartu** remi tanpa joker, diacak Fisher-Yates, kartu bekas tidak dipakai ulang. **Setiap ronde dijamin punya solusi 21**: setelah dikocok, ronde yang belum solvable diperbaiki dengan menukar kartu antar ronde, dengan partisi cadangan teruji bila perlu.
- **Tahap Mikir**: tombol nama untuk tiap pemain, catatan urutan menekan, tombol _Batal_ untuk salah pencet, _Sudahi mikir_ jika sudah ada yang menekan, dan _Semua nyerah_ jika belum ada. Tahap selesai otomatis saat tinggal satu pemain belum menekan.
- **Tahap Pembuktian**: dimulai dari pemain yang paling akhir menekan, timer 30 detik, ketuk kartu → pilih operator → ketuk kartu kedua, kartu melebur jadi satu kartu berisi hasil pecahan. Ada _Undo_, _Ulang_, dan _Menyerah_. Begitu tersisa satu kartu bernilai 21, pemain dinyatakan benar.
- **Ronde tanpa solusi (jaring pengaman)**: jika ada ronde yang tidak punya solusi — misalnya dari simpanan lama sebelum jaminan solusi — layar menampilkan tombol _Lewati Ronde (Semua 0)_. Sekali ditekan, ronde langsung selesai dan semua pemain otomatis mendapat 0 poin (poin salah yang sempat tercatat di ronde itu dikembalikan).
- **Leaderboard langsung**: tombol _Leaderboard_ di header bisa dibuka kapan saja selama permainan (tahap mikir, pembuktian, hasil) untuk melihat peringkat sementara, total poin tiap pemain, penanda pemimpin, dan selisih poin ronde ini. Bisa ditutup lewat tombol _Tutup_/×, tombol Escape, klik latar, atau otomatis saat tahap/ronde berganti. Layar klasemen akhir memakai daftar peringkat yang sama dengan judul **Leaderboard · Klasemen akhir**.
- **Hasil ronde**: 4 kartu ronde, contoh solusi, rekap benar/salah/tidak menekan beserta poin dan total. Ronde berikutnya baru dimulai setelah _Lanjut_ ditekan.
- **Klasemen akhir**: juara (bisa bersama), peringkat sama untuk poin sama, dan penanda kalah untuk poin terendah. _Main Lagi_ mengocok ulang 52 kartu dan mereset poin tanpa mengganti nama; _Ganti Pemain_ kembali ke layar persiapan.
- **Tampilan besar dan longgar**: skala dasar 18px (semua ukuran `rem` ikut membesar), area konten lebih lebar hingga 720px, padding/gap lebih lega, tombol lebih tinggi, dan kartu lebih besar; tetap mobile-first dan tanpa overflow horizontal di layar 320px.
- **Simpan otomatis** di `localStorage`; aman saat refresh, termasuk sisa waktu pembuktian. Kartu ronde yang sudah selesai dibuang dari simpanan begitu _Lanjut_ ditekan, jadi kartu yang sudah keluar tidak pernah tersimpan lagi.
- **PWA**: dapat dipasang ke layar utama, aset dan halaman di-precache sehingga bisa dimainkan offline.
- **Kartu digambar CSS** dengan simbol ♠ ♥ ♦ ♣, tanpa aset gambar eksternal dan tanpa font eksternal.

## Aturan main

### Nilai kartu

| Kartu             | Nilai        |
| ----------------- | ------------ |
| As                | 11           |
| 2–10              | sesuai angka |
| J, Q, K           | 10           |

### Tujuan

Dengan **tepat empat kartu ronde**, gunakan setiap kartu **tepat satu kali** dan operator **+ − × ÷** (kurung boleh dikarang bebas) untuk mendapatkan hasil **tepat 21**. Urutan bebas, hasil antara boleh pecahan, pembagian dengan nol ditolak.

Contoh: `(7 − 7 ÷ 4) × 4 = 21`.

Semua ronde yang dibagikan dari pengocokan baru **selalu punya minimal satu solusi 21**. Pembagian 52 kartu diuji: setiap ronde solvable, 52 kartu unik, dan seluruh nilai kartu sesuai dek.

Jika karena suatu hal ronde tanpa solusi tetap muncul (misalnya permainan lama yang tersimpan di `localStorage` sebelum pembaruan ini, atau state yang dimodifikasi), layar tahap mikir maupun pembuktian diganti panel peringatan **"Tanpa solusi 21"** dengan tombol **Lewati Ronde (Semua 0)**. Ronde langsung selesai dengan semua pemain mendapat 0 poin, lalu hasil ronde menampilkan "Tidak ada solusi" dan setiap pemain berstatus "Dilewati".

### Tahap Mikir

1. Empat kartu ronde ditampilkan.
2. Pemain yang sudah tahu menekan tombol namanya. Urutan menekan dicatat.
3. Tombol _Batal_ membatalkan tekanan terakhir jika salah pencet.
4. Tahap otomatis selesai saat **tinggal satu pemain** yang belum menekan (pemain itu tidak ikut membuktikan).
5. Minimal sudah satu pemain menekan, pemain bisa memilih _Sudahi mikir_ untuk langsung masuk pembuktian.
6. Jika belum ada yang menekan, tersedia _Semua nyerah_: semua pemain mendapat 0 poin dan ronde langsung selesai.
7. Jika ronde tidak punya solusi, tombol pemain diganti tombol _Lewati Ronde (Semua 0)_: semua pemain otomatis mendapat 0 poin dan ronde langsung selesai.

### Tahap Pembuktian

- Urutan giliran adalah kebalikan urutan menekan: **yang terakhir menekan membuktikan lebih dulu**, lalu yang lebih awal, sampai yang pertama menekan.
- Tiap pemain menekan _Mulai_ untuk memulai **timer 30 detik** atas namanya sendiri, dengan 4 kartu awal yang sama.
- Alur: ketuk kartu pertama → pilih operator → ketuk kartu kedua. Keduanya melebur jadi satu kartu berisi nilai hasil; posisinya diambil dari indeks paling awal di antara dua kartu tadi.
- Ketuk kartu yang sama untuk membatalkan pilihan. Pembagian dengan nol ditolak dan tidak mengubah kartu.
- _Undo_ mengembalikan langkah terakhir, _Ulang_ mengembalikan 4 kartu awal dan memulai susunan dari nol. Timer tetap berjalan selama keduanya.
- Jika tersisa satu kartu bernilai 21 → **BENAR**. Menekan _Menyerah_ atau waktu habis → **SALAH**.
- Setelah hasil giliran tampil, tekan _Lanjut_ untuk pemain berikutnya, atau menuju rekap ronde setelah giliran terakhir.
- Jika ronde ternyata tidak punya solusi, layar pembuktian diganti panel peringatan dengan tombol _Lewati Ronde (Semua 0)_; ronde langsung berakhir dengan semua pemain mendapat 0 poin (poin salah yang sempat tercatat dikembalikan).

### Skor

Untuk pemain dengan urutan menekan ke-`u` (mulai dari 1) di antara `N` pemain:

| Hasil                                    | Poin ronde         |
| ---------------------------------------- | ------------------ |
| Benar                                    | `N − u`            |
| Salah (menyerah / waktu habis)           | `−1`               |
| Tidak menekan (tidak ikut membuktikan)   | `0`                |

Semua pemain ikut terus sampai ronde ke-13 tanpa eliminasi. Total poin adalah jumlah poin seluruh ronde.

### Leaderboard dan klasemen akhir

- Selama permainan, tombol _Leaderboard_ di header menampilkan papan peringkat sementara berdasarkan total poin saat itu (diperbarui setiap ronde selesai), lengkap dengan penanda **Memimpin** dan selisih poin ronde berjalan.
- Setelah ronde ke-13, _Lanjut_ membuka **Leaderboard · Klasemen akhir**: poin tertinggi menjadi **juara** (bisa lebih dari satu jika poin sama), poin sama mendapat **peringkat sama** (contoh: 1, 2, 2, 4), dan poin terendah ditandai **kalah** (jika semua poin sama, semua peringkat 1 dan tidak ada yang ditandai kalah).

## Menjalankan proyek

Prasyarat: Node.js 22.12 atau lebih baru dan npm.

```bash
npm install
npm run dev
```

Buka `http://localhost:5173/game-ohokcrew/` (perhatikan awalan `/game-ohokcrew/`).

Perintah lain:

```bash
npm test            # Vitest: logika, reducer, validasi localStorage, format skor
npm run test:watch  # Vitest mode pantau
npm run lint        # oxlint
npm run build       # cek tipe (tsc -b) + build produksi + generate service worker
npm run preview     # pratinjau hasil build di http://localhost:4173/game-ohokcrew/
```

## Deploy ke GitHub Pages

Workflow siap pakai ada di `.github/workflows/deploy.yml`. Setiap push ke branch `main` (atau pemicuan manual lewat tab **Actions**) akan menjalankan test, build, lalu men-deploy isi `dist/` ke GitHub Pages.

Langkah sekali saja di repositori GitHub:

1. Buka **Settings → Pages**.
2. Pada **Build and deployment → Source**, pilih **GitHub Actions**.
3. Push ke branch `main`. Setelah workflow selesai, situs tersedia di `https://<username>.github.io/game-ohokcrew/`.

Catatan penting:

- `vite.config.ts` memakai `base: '/game-ohokcrew/'`, dan manifest PWA memakai `start_url`, `scope`, serta `id` `/game-ohokcrew/`. Nama repositori harus `game-ohokcrew` agar path cocok. Jika nama repositori berbeda, ubah `base` di `vite.config.ts` beserta `start_url`, `scope`, dan `id` di blok manifest.
- Workflow memakai Node 22 (versi terbaru 22.x dari `setup-node`); Vite 8 dan Vitest 5 mensyaratkan minimal Node 22.12.

## Penyimpanan lokal dan PWA

- State permainan disimpan otomatis di `localStorage` dengan kunci `kejar-21:game:v2` dalam amplop `{ version: 2, state }`.
- **Kartu yang sudah keluar tidak disimpan lagi.** State hanya memuat `remainingRounds`, yaitu ronde yang belum selesai:
  - tahap mikir/pembuktian: ronde berjalan (indeks 0) + ronde berikutnya (total `13 − roundIndex` ronde);
  - tahap hasil: ronde yang baru selesai sudah dibuang dari `remainingRounds` dan kartunya hanya ada di `lastResult` untuk ditampilkan (total `12 − roundIndex` ronde, seluruhnya berbeda dari kartu di `lastResult`);
  - setelah _Lanjut_: `lastResult` dikosongkan sehingga kartu ronde selesai hilang total dari simpanan;
  - klasemen akhir: `remainingRounds` kosong dan tidak ada data kartu apa pun yang tersimpan.
- Data divalidasi ketat saat dimuat, termasuk jumlah ronde per tahap dan tidak adanya kartu duplikat. Jika rusak, versinya salah, atau bentuknya tidak valid, simpanan diabaikan dan dihapus; data lama tetap aman karena kunci berversi.
- **Migrasi simpanan lama v1** (`kejar-21:game:v1` berisi 13 ronde penuh di `rounds`): saat dimuat, ronde yang sudah lewat langsung dibuang, ronde berjalan + sisa dipindahkan ke `remainingRounds`, lalu disimpan ulang sebagai v2 dan kunci lama dihapus. Permainan lama tetap bisa dilanjutkan, dan kartu ronde selesai tidak ikut tersimpan lagi.
- Fase setup tidak disimpan: begitu permainan dimulai, state tersimpan; saat _Ganti Pemain_ ke setup, simpanan dihapus.
- Timer pembuktian memakai waktu kedaluwarsa absolut (epoch ms) yang ikut tersimpan, sehingga hitungan tetap akurat setelah refresh atau membuka kembali PWA.
- Service worker di-generate oleh `vite-plugin-pwa` dengan tipe `autoUpdate` dan mendaftar lewat `registerSW({ immediate: true })` di `src/main.tsx`. Precache mencakup HTML, JS, CSS, ikon SVG/PNG, dan ICO.

## Struktur folder

```text
.
├── .github/workflows/deploy.yml   # CI: test, build, deploy GitHub Pages
├── index.html                     # HTML utama (lang="id", meta tema)
├── public/                        # favicon.svg, ikon PWA 192/512, apple-touch-icon
├── src/
│   ├── main.tsx                   # mount React + registrasi service worker
│   ├── App.tsx                    # navigasi menu utama <-> game
│   ├── index.css                  # token desain, reset, komponen dasar (skala dasar 18px)
│   ├── styles/                    # menu, cards, setup, game, proof, results, leaderboard, online
│   ├── games/
│   │   ├── README.md              # panduan menambah game baru
│   │   ├── catalog.ts             # daftar game untuk menu utama
│   │   ├── catalog.test.ts        # test katalog game
│   │   ├── rolikuran/
│   │   │   └── RolikuranGame.tsx  # runtime Rolikuran (lokal + online)
│   │   └── poker/
│   │       └── PokerPlaceholderScreen.tsx # placeholder Poker "Segera hadir"
│   ├── components/
│   │   ├── GameMenuScreen.tsx     # halaman menu utama berikon
│   │   ├── GameIcon.tsx           # ikon SVG tiap game
│   │   ├── GameHeader.tsx         # nomor ronde, sisa kartu, progres 13 ronde, tombol Leaderboard
│   │   ├── LeaderboardDialog.tsx  # dialog leaderboard langsung (peringkat sementara)
│   │   ├── PlayingCard.tsx        # kartu remi digambar CSS
│   │   ├── ProofCardView.tsx      # kartu asli / kartu hasil peleburan pecahan
│   │   ├── SetupScreen.tsx        # input 2–8 nama pemain + tombol kembali ke menu
│   │   ├── ThinkingScreen.tsx     # tahap MIKIR
│   │   ├── ProofScreen.tsx        # tahap PEMBUKTIAN + timer 30 detik
│   │   ├── ResultScreen.tsx       # HASIL ronde
│   │   └── StandingsScreen.tsx    # KLASEMEN AKHIR
│   ├── game/
│   │   ├── types.ts               # tipe state, pemain, bukti, hasil ronde
│   │   ├── reducer.ts             # state machine murni (semua aksi permainan)
│   │   ├── proof.ts               # timer & peleburan kartu (korektor eksak)
│   │   ├── storage.ts             # simpan/muat/validasi localStorage + migrasi v1 -> v2
│   │   ├── deals.ts               # 13 ronde solvable + contoh solusi tiap ronde
│   │   └── *.test.ts              # test reducer, storage, pembagi kartu
│   ├── logic/                     # bebas React, bisa diuji di Node
│   │   ├── fraction.ts            # aritmetika pecahan bilangan bulat
│   │   ├── deck.ts                # 52 kartu, nilai, Fisher-Yates, 13 ronde
│   │   ├── solvableDeals.ts       # pembagian 13 ronde yang dijamin solvable (perbaikan tukar kartu + cadangan kanonik)
│   │   ├── solver.ts              # solver rekursif 21 + format operator
│   │   ├── score.ts               # poin ronde + peringkat klasemen
│   │   └── *.test.ts              # test logika
│   ├── ui/format.ts               # format skor dan selisih (minus tipografis)
│   └── vite-env.d.ts
├── vite.config.ts                 # base '/game-ohokcrew/' + konfigurasi PWA
├── vitest.config.ts
├── tsconfig*.json
├── .oxlintrc.json
└── package.json
```

## Cakupan pengujian

`npm test` menjalankan 11 berkas uji dengan 63 test (Vitest, environment Node):

- `catalog.test.ts`: id game unik, data katalog terisi, Rolikuran siap main dan Poker terdaftar sebagai game berikutnya.
- `fraction.test.ts`: penyederhanaan, tanda, operasi eksak, penolakan pembagian nol.
- `deck.test.ts`: 52 kartu unik dan bernilai benar, 13 ronde = 52 kartu tanpa duplikat, Fisher-Yates.
- `solvableDeals.test.ts`: partisi cadangan valid dan solvable; puluhan seed acak selalu menghasilkan 13 ronde × 4 kartu, 52 kartu unik, dan setiap ronde punya solusi 21.
- `solver.test.ts`: `[2,3,4,5]` punya solusi, `[2,2,2,2]` tidak ada solusi, solusi memakai pecahan dan keempat angka tepat sekali.
- `score.test.ts`: poin benar `N − urutan`, salah `−1`, tidak menekan `0`, peringkat sama.
- `deals.test.ts`: `createRoundDeals` selalu menghasilkan solusi untuk tiap ronde dan bisa dipakai `START_GAME`/`PLAY_AGAIN`.
- `reducer.test.ts`: seluruh alur 2–8 pemain, validasi jumlah pemain/ronde, MIKIR, PEMBUKTIAN dengan timer dan pecahan eksak, Undo/Ulang/Menyerah, timeout, perhitungan skor, ronde ke-13, Main Lagi, `SKIP_ROUND` pada ronde tanpa solusi (dari tahap mikir maupun pembuktian, mengembalikan poin salah menjadi 0), serta pembuangan kartu ronde selesai dari `remainingRounds` setelah ronde berakhir/_Lanjut_ (setiap kartu hanya muncul di satu ronde, 52 kartu unik, klasemen akhir tanpa ronde tersisa).
- `storage.test.ts`: simpan/muat termasuk deadline timer, hapus saat setup, tolak data rusak/versi salah, tolak kartu duplikat/kartu ronde selesai yang masih tersisa, verifikasi JSON tersimpan setelah _Lanjut_ tidak memuat kartu ronde selesai (48 kartu unik sisa), migrasi simpanan lama v1 (tahap mikir dan tahap hasil), serta aman saat `localStorage` tidak tersedia.
- `format.test.ts`: format skor dan selisih.

## Teknologi

React 19 · TypeScript 7 (strict, `erasableSyntaxOnly`) · Vite 8 · `vite-plugin-pwa` · Vitest · oxlint · CSS biasa tanpa framework UI. Tanpa router dan tanpa library UI; navigasi menu memakai state di `App.tsx`. Semua logika permainan Rolikuran berada di `src/logic/` dan `src/game/` yang bebas React, dan tiap game baru bisa ditempatkan di folder `src/games/<id>/` masing-masing.
