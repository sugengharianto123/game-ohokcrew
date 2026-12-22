# Menambah game baru

Menu utama membaca daftar game dari `src/games/catalog.ts`. Setiap game punya id sendiri dan
komponen utamanya dirender dari `src/App.tsx`.

Langkah menambah game (contoh: Poker):

1. Tambahkan id baru ke `GameId` dan entri ke `GAME_CATALOG` di `src/games/catalog.ts`
   (ubah `status` menjadi `'available'` setelah game siap dimainkan).
2. Tambahkan ikon game di `src/components/GameIcon.tsx` untuk id tersebut.
3. Buat folder `src/games/<id>/` dan komponen utama yang menerima `onBackToMenu`.
   Simpan logika game di folder yang sama (atau di `src/logic/` bila ingin dipakai worker).
4. Daftarkan komponen tersebut di `App.tsx` pada percabangan `view === '<id>'`.
5. Jika game punya mode online, gunakan protokol dan namespace penyimpanan sendiri
   (jangan memakai kunci `kejar-21:*` milik Rolikuran).
6. Tambahkan test untuk logika murni di folder game/logika tersebut.
