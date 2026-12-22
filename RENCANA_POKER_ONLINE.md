# Rencana Implementasi Poker Online — Texas Hold'em (`game-ohokcrew`)

Dokumen ini adalah panduan implementasi lengkap langkah demi langkah untuk membangun game **No-Limit Texas Hold'em Poker** di dalam hub **Ohok Game** (`game-ohokcrew`).

### Prinsip Utama Proyek
- **Full online only:** **tidak ada** mode 1 perangkat (karena kartu tiap pemain bersifat rahasia).
- **Chip virtual tanpa uang asli:** host menentukan **total chip meja**, lalu server membagi rata ke seluruh pemain untuk seru-seruan. Room otomatis terhapus setelah 2 jam tidak aktif.
- **Hosting tetap 100% gratis:** frontend di **GitHub Pages** (`/game-ohokcrew/`), backend di **Cloudflare Workers Free Plan** (*SQLite-backed Durable Objects* + *WebSocket Hibernation*).
- **Isolasi penuh dari Rolikuran:** gunakan Durable Object class baru (`PokerRoomDO`) dan path API baru (`/api/poker/*`). **Jangan mengubah** `GameRoomDO`, logika `src/logic/*`, `src/game/*`, atau mode Rolikuran yang sudah live.

> **Aturan TypeScript proyek (wajib dipatuhi programmer / model pelaksana):**
> `strict: true`, `verbatimModuleSyntax: true`, `erasableSyntaxOnly: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`.
> **Dilarang** memakai `enum` dan constructor parameter properties. **Wajib** memakai `import type` untuk impor tipe.

---

## 1. File yang Jangan Diubah

- `src/logic/*` (terutama `deck.ts` — nilai `cardValue(1) = 11` milik Rolikuran **jangan diubah**; buat helper nilai kartu poker sendiri)
- `src/game/*` (seluruh state machine & storage Rolikuran)
- `src/games/rolikuran/*`
- `src/online/*` (protokol & sesi Rolikuran tetap terpisah)
- `worker/src/room.ts` (`GameRoomDO` milik Rolikuran)
- Semua unit test lama (`src/**/*.test.ts`)

---

## 2. Spesifikasi Lengkap Aturan Texas Hold'em Poker

### 2.1 Meja & Pembagian Chip Awal (Oleh Host)
- **Jumlah pemain:** 2–9 pemain per meja (`MIN_POKER_PLAYERS = 2`, `MAX_POKER_PLAYERS = 9`).
- **Pengaturan Host di lobi:**
  - `totalChips`: total bank chip meja (preset: `10.000`, `20.000`, `50.000`, `100.000`, atau input angka kustom `1.000` – `10.000.000`).
  - **Pembagian rata otomatis:**
    ```ts
    const startingStack = Math.floor(totalChips / playerCount)
    ```
    - Tampilkan pratinjau langsung di lobi: *"Total 20.000 ÷ 4 pemain = 5.000 chip/pemain"*.
    - Jika ada sisa pembagian (`totalChips % playerCount !== 0`), sisa diabaikan agar **semua pemain mulai dengan jumlah chip persis sama**.
    - Validasi: `startingStack >= bigBlind * 5` (minimal 5 BB per pemain saat mulai).
  - `smallBlind` & `bigBlind`: default otomatis dari `startingStack` (dibulatkan ke angka rapi, `SB ≈ 1%` dari `startingStack`, `BB = SB * 2`, minimal `SB = 1`, `BB = 2`). Host juga bisa memilih preset (mis. `10/20`, `25/50`, `50/100`, `100/200`, `250/500`).
  - `turnSeconds`: batas waktu per giliran (`15`, `20`, `30`, `45`, atau `60` detik; default `30`).
  - *(Opsional v1.1)* `allowRebuy`: jika aktif, pemain yang bangkrut (`chips === 0`) bisa diminta *top-up* oleh host; default `false` (eliminasi turnamen sampai tersisa 1 juara).
  - *(Opsional v1.1)* `blindLevelHands`: naikkan blind otomatis 2× setiap N hand (default `0` / mati).

### 2.2 Dek & Kerahasiaan Kartu
- Dek standar 52 kartu remi tanpa joker (gunakan `createDeck` dan `shuffle` dari `src/logic/deck.ts`).
- Nilai rank untuk Poker (`pokerRankValue(rank)`):
  - `1` (As) = **14** (juga bisa bernilai **1** khusus untuk Straight `A-2-3-4-5` / Wheel).
  - `2`–`10` = `2`–`10`, `J(11)=11`, `Q(12)=12`, `K(13)=13`.
- **Kerahasiaan mutlak di server:**
  - Setiap pemain hanya menerima **snapshot khusus miliknya** (*unicast* per socket).
  - `holeCards` pemain lain selalu `null` selama hand berjalan.
  - `burnCards` dan sisa `deck` **tidak pernah** dikirim ke client.
  - Saat `showdown`: hanya tampilkan `holeCards` milik pemain yang **tidak fold** dan ikut showdown.
  - Jika semua lawan `fold` (menang tanpa perlawanan / `hand_over`), `holeCards` pemenang **tetap disembunyikan** (tidak wajib buka kartu).

### 2.3 Posisi Dealer Button & Blind (Termasuk Aturan Heads-Up 2 Pemain)
- **Hand 1:** Dealer Button (`D`) dipilih acak di antara pemain yang `chips > 0`.
- **Hand berikutnya:** `D` bergeser searah jarum jam ke pemain berikutnya yang `chips > 0`.
- **3–9 pemain:**
  - `SB` = pemain aktif pertama searah jarum jam setelah `D`.
  - `BB` = pemain aktif pertama searah jarum jam setelah `SB`.
  - **Preflop:** pemain pertama bertindak adalah `UTG` (setelah `BB`).
  - **Postflop (Flop/Turn/River):** pemain pertama bertindak yang masih aktif & belum all-in searah jarum jam setelah `D`.
- **Khusus Heads-Up (2 pemain):**
  - **Dealer = Small Blind (`D/SB`)**, lawan = **Big Blind (`BB`)**.
  - **Preflop:** `D/SB` bertindak **PERTAMA** (sebelum `BB`).
  - **Postflop (Flop/Turn/River):** `BB` bertindak **PERTAMA**.
- **Posting Blind & Short-Stack:**
  - Jika `player.chips <= blindAmount`, pemain otomatis memasang seluruh sisa chipnya dan langsung berstatus `all_in`.
  - `currentBet` awal preflop tetap sama dengan nominal `bigBlind` (agar raise minimum tetap konsisten).

### 2.4 Urutan Fase Permainan (Streets)
1. **`lobby`** — Host mengatur chip, blind, timer; pemain bergabung dengan kode/tautan.
2. **`preflop`** — Pasang SB & BB, bagikan **2 hole cards** tertutup ke tiap pemain aktif, putaran taruhan.
3. **`flop`** — Burn 1 kartu, buka **3 community cards**, putaran taruhan.
4. **`turn`** — Burn 1 kartu, buka **1 community card** (total 4), putaran taruhan.
5. **`river`** — Burn 1 kartu, buka **1 community card** (total 5), putaran taruhan.
6. **`showdown`** — Evaluasi kombinasi 5 kartu terbaik dari 7 kartu (2 hole + 5 community), hitung Main Pot + Side Pot, bagikan chip (termasuk aturan *odd chip*), tampilkan kartu & nama kombinasi pemenang selama jeda (mis. 7 detik atau sampai host klik *Hand Berikutnya*).
7. **`hand_over`** — Terjadi bila hanya tersisa 1 pemain yang belum `fold`; seluruh pot langsung diberikan tanpa membuka kartu.
8. **`game_over`** — Setelah distribusi chip di akhir hand, jika pemain dengan `chips > 0` hanya tersisa **1 orang**, permainan selesai dan juara meja diumumkan. Host bisa memilih **Main Lagi (Bagi Rata Ulang)** atau **Kembali ke Lobi**.

**Runout otomatis (All-In Showdown):**
- Jika di akhir putaran taruhan (atau setelah suatu aksi) tidak ada lagi yang bisa bertaruh (semua pemain non-fold berstatus `all_in`, atau maksimal **1** pemain non-fold masih punya chip dan ia sudah menyamai taruhan tertinggi), maka **tidak ada putaran taruhan lagi**. Server langsung membuka kartu komunitas tersisa (`flop` → `turn` → `river` → `showdown`) dengan jeda singkat (mis. 1,2 detik per street via Alarm) agar dramatis.

### 2.5 Aturan Taruhan Lengkap (No-Limit)
| Aksi | Syarat Valid | Perilaku |
| --- | --- | --- |
| `fold` | Giliran aktif | Keluar dari hand; chip yang sudah masuk pot hangus di pot. |
| `check` | `toCall === 0` | Melewati giliran tanpa menambah chip. |
| `call` | `toCall > 0` | Menyamai `currentBet`. Jika `player.chips <= toCall`, otomatis `all_in` dengan sisa chip. |
| `bet` | `currentBet === 0` | Taruhan pertama pada street postflop. Minimum = `bigBlind` (kecuali `all_in` dengan sisa chip `< bigBlind`). |
| `raise` | `currentBet > 0` dan `canRaise === true` | Total taruhan street harus `>= currentBet + lastFullRaiseSize` (atau `all_in`). |
| `all_in` | Giliran aktif & `chips > 0` | Memasang seluruh sisa chip ke street saat ini. |

**Aturan Penting No-Limit (Wajib Diuji!):**
1. **`lastFullRaiseSize`:** awalnya `bigBlind` di setiap street. Saat ada raise penuh (`increment >= lastFullRaiseSize`), perbarui `lastFullRaiseSize = increment` dan `minRaiseTo = newCurrentBet + lastFullRaiseSize`.
2. **Incomplete All-In Raise (tidak membuka ulang raise):** jika pemain short-stack `all_in` sehingga `newBet > currentBet` tetapi `newBet - currentBet < lastFullRaiseSize`:
   - `currentBet` naik ke `newBet` (pemain lain wajib call nilai baru jika lanjut),
   - `lastFullRaiseSize` **tidak berubah**,
   - Pemain yang **sudah bertindak** sejak full raise terakhir **tidak boleh raise lagi** (hanya boleh `call` atau `fold`). Simpan `lastFullRaiseSeq` + `actedAtRaiseSeq` per pemain untuk melacak aturan ini secara tepat!
3. **Timeout giliran (server Alarm):** saat `turnDeadline` tercapai:
   - Jika `toCall === 0` → otomatis `check`.
   - Jika `toCall > 0` → otomatis `fold`.

### 2.6 Main Pot & Side Pots + Odd-Chip Rule
Algoritma `buildSidePots(players)` (murni, wajib punya unit test lengkap):
- Ambil semua nilai `totalCommitted > 0` (termasuk pemain yang sudah `fold` — *dead money*!).
- Urutkan nilai unik tersebut secara menaik: `L_1 < L_2 < ... < L_k`.
- Dengan `prev = 0`, untuk tiap level `L`:
  - `slice = L - prev`
  - `contributors = semua pemain dengan totalCommitted >= L` (termasuk yang `fold`)
  - `amount = slice * contributors.length`
  - `eligiblePlayerIds = pemain non-fold dengan totalCommitted >= L`
  - Tambahkan pot `{ amount, eligiblePlayerIds }` jika `amount > 0`.
  - `prev = L`.
- Gabungkan pot berurutan bila `eligiblePlayerIds`-nya identik.
- **Uncalled Bet Refund:** bila ada pot teratas dengan hanya `1` `eligiblePlayerId` (kelebihan taruhan all-in yang tidak disamai siapa pun), langsung kembalikan jumlah itu ke pemain tersebut sebelum evaluasi showdown.
- **Odd-Chip Rule:** saat suatu pot dibagi rata ke `W` pemenang seri (`share = Math.floor(pot.amount / W)`, `rem = pot.amount % W`), sisa `rem` chip diberikan 1 per 1 ke pemenang yang urutannya **paling dekat searah jarum jam di sebelah kiri Dealer Button** (`D + 1`).

### 2.7 10 Peringkat Kombinasi Tangan (5 Kartu Terbaik dari 7)
Urutan dari tertinggi (`category = 9`) ke terendah (`category = 0`):

| `category` | Nama Kombinasi | Aturan Tiebreaker |
| --- | --- | --- |
| 9 | **Royal Flush** | `A-K-Q-J-10` satu suit (pasti seri bila muncul di board) |
| 8 | **Straight Flush** | 5 kartu berurutan satu suit (`[high]`; `A-2-3-4-5` → `high = 5`) |
| 7 | **Four of a Kind** | `[quadRank, kicker]` |
| 6 | **Full House** | `[tripsRank, pairRank]` |
| 5 | **Flush** | `[r1, r2, r3, r4, r5]` menurun |
| 4 | **Straight** | `[high]` (`A-2-3-4-5` Wheel → `high = 5`) |
| 3 | **Three of a Kind** | `[tripsRank, kicker1, kicker2]` |
| 2 | **Two Pair** | `[highPair, lowPair, kicker]` |
| 1 | **One Pair** | `[pairRank, kicker1, kicker2, kicker3]` |
| 0 | **High Card** | `[r1, r2, r3, r4, r5]` menurun |

Evaluasi: cek seluruh **C(7, 5) = 21 kombinasi** kartu dan pilih skor tertinggi dengan fungsi `compareHandScores(a, b)`. Sederhana, eksak, bebas bug, dan sangat cepat di Worker.

---

## 3. Arsitektur & Peta File

### 3.1 Routing & Integrasi Multi-Game
- URL undangan Poker: `https://sugengharianto123.github.io/game-ohokcrew/?game=poker&room=KODE`.
- Di `src/App.tsx`, update `initialView()`:
  - Jika `?game=poker` (dengan atau tanpa `room`) → buka `poker`.
  - Else jika `?room=KODE` → tetap buka `rolikuran` (kompatibilitas tautan lama!).
  - Else → buka `menu`.
- Update `src/games/catalog.ts`: ubah `poker` dari `status: 'coming-soon'` menjadi `status: 'available'`, `meta: 'Texas Hold’em · Online · 2–9 pemain'`.
- Update `.github/workflows/deploy-worker.yml`: tambahkan filter path `'src/games/poker/**'` agar perubahan engine/protokol poker ikut men-deploy ulang Worker Cloudflare secara otomatis.

### 3.2 Daftar File Baru & Diubah

| Aksi | File | Ringkasan |
| --- | --- | --- |
| **Buat** | `src/games/poker/types.ts` | Seluruh tipe state server, aksi, pot, hasil evaluasi, pengaturan host. |
| **Buat** | `src/games/poker/logic/evaluator.ts` | `evaluate5Cards`, `evaluate7Cards`, `compareHandScores`, label bahasa Indonesia. |
| **Buat** | `src/games/poker/logic/evaluator.test.ts` | Unit test semua 10 ranking, Wheel `A-2-3-4-5`, kickers, seri. |
| **Buat** | `src/games/poker/logic/pots.ts` | `buildSidePots`, `distributePots` (termasuk dead money, uncalled bet refund, odd chip). |
| **Buat** | `src/games/poker/logic/pots.test.ts` | Unit test multi-way all-in, 3+ side pots, fold money, odd chip. |
| **Buat** | `src/games/poker/logic/engine.ts` | State machine murni: `createPokerLobby`, `startPokerGame`, `startNextHand`, `applyPokerAction`, `getLegalActions`, `computeStartingStack`, `defaultBlinds`. |
| **Buat** | `src/games/poker/logic/engine.test.ts` | Unit test heads-up, rotasi button, blind short-stack, incomplete all-in raise, runout otomatis, auto-check/fold timeout, game over. |
| **Buat** | `src/games/poker/online/protocol.ts` | Protokol WS, `ClientPokerState`, `sanitizePokerStateForMember`, validasi settings & room code (murni TS). |
| **Buat** | `src/games/poker/online/protocol.test.ts` | Unit test anti-bocor `holeCards` lawan, `deck`, `burnCards`, dan visibility saat `showdown` vs `hand_over`. |
| **Buat** | `src/games/poker/online/session.ts` | `sessionStorage` key `'ohok-poker:online:v1'` + helper URL `?game=poker&room=KODE`. |
| **Buat** | `src/games/poker/online/usePokerRoom.ts` | Hook React WS untuk `/api/poker/*` (auto-reconnect, `ping`/`pong`, `clockOffsetMs`). |
| **Buat** | `src/games/poker/PokerGame.tsx` | Orchestrator layar poker (entry → lobi → meja → game over). |
| **Buat** | `src/games/poker/components/PokerEntryScreen.tsx` | Buat Meja / Gabung Meja (hanya online, tanpa tab 1 perangkat). |
| **Buat** | `src/games/poker/components/PokerLobbyScreen.tsx` | Kode meja, salin tautan, pengaturan chip/blind/timer khusus host, daftar pemain, Mulai. |
| **Buat** | `src/games/poker/components/PokerTableScreen.tsx` | Meja responsif 2–9 kursi, community cards, pot/side pots, kartu sendiri + live hand label, action bar (`Fold`, `Check/Call`, `Bet/Raise` slider + preset). |
| **Buat** | `src/games/poker/components/PokerActionBar.tsx` | Kontrol taruhan mobile-first + validasi min/max raise + preset `Min`, `½ Pot`, `Pot`, `All-In`. |
| **Buat** | `src/games/poker/components/PokerCard.tsx` | Wrapper di atas `PlayingCard.tsx` + kartu tertutup (face-down CSS) + highlight pemenang. |
| **Buat** | `src/games/poker/components/PokerHandRanksDialog.tsx` | Dialog panduan cepat 10 peringkat tangan poker untuk pemain pemula. |
| **Buat** | `src/games/poker/components/PokerGameOverScreen.tsx` | Pemenang meja, klasemen akhir chip, `Main Lagi (Bagi Rata Ulang)`, `Kembali ke Lobi`, `Keluar`. |
| **Buat** | `src/games/poker/poker.css` | Styling meja felt hijau/emas, kursi responsif, kartu tertutup, action bar fixed-bottom (tanpa overflow di `320px`). |
| **Buat** | `worker/src/pokerRoom.ts` | `PokerRoomDO extends DurableObject<Env>` dengan SQLite, Hibernation WS, **unicast snapshot**, multiplexing Alarm (turn timeout, runout step, next hand, TTL 2 jam), host migration. |
| **Edit** | `worker/wrangler.jsonc` | Tambah binding `POKER_ROOM` (`PokerRoomDO`) + migrasi `v2` (`new_sqlite_classes: ["PokerRoomDO"]`). |
| **Edit** | `worker/src/index.ts` | Export `PokerRoomDO` + route `POST /api/poker/rooms` & `GET /api/poker/rooms/:code/ws`. |
| **Edit** | `src/games/catalog.ts` | Aktifkan `poker` (`status: 'available'`). |
| **Edit** | `src/App.tsx` | Ganti `PokerPlaceholderScreen` menjadi `PokerGame` + cek `?game=poker&room=KODE`. |
| **Edit** | `src/main.tsx` | Import `./games/poker/poker.css`. |
| **Edit** | `.github/workflows/deploy-worker.yml` | Tambah path filter `'src/games/poker/**'`. |

*(File `PokerPlaceholderScreen.tsx` boleh dihapus setelah `PokerGame` aktif.)*

---

## 4. Desain Protokol & Kontrak Data

### 4.1 Pengaturan Meja (`PokerSettings`)
```ts
export interface PokerSettings {
  readonly totalChips: number     // 1_000..10_000_000
  readonly smallBlind: number     // >= 1
  readonly bigBlind: number       // === smallBlind * 2 (atau > smallBlind)
  readonly turnSeconds: number    // 15 | 20 | 30 | 45 | 60
}
```

### 4.2 Aksi Pemain (`PokerAction`)
```ts
export type PokerAction =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'bet'; amount: number }     // total taruhan street
  | { type: 'raise'; amount: number }   // total taruhan street
  | { type: 'all_in' }
```

### 4.3 Pesan WebSocket (`src/games/poker/online/protocol.ts`)
- **Client → Server:**
  - `{ type: 'hello'; name: string; token?: string }` (token dikirim di pesan pertama, bukan di URL)
  - `{ type: 'update_settings'; settings: PokerSettings }` *(host only, di lobi)*
  - `{ type: 'start_game' }` *(host only, di lobi, 2–9 pemain, `startingStack >= 5 * bigBlind`)*
  - `{ type: 'action'; action: PokerAction }` *(pemain yang sedang mendapat giliran)*
  - `{ type: 'next_hand' }` *(host only, di `showdown`/`hand_over`)*
  - `{ type: 'play_again' }` *(host only, di `game_over`, bagi rata ulang `totalChips`)*
  - `{ type: 'back_to_lobby' }` *(host only, dari fase mana saja untuk mengakhiri meja & balik ke lobi)*
  - `{ type: 'leave_room' }`
  - Plain text `'ping'` → auto-response `'pong'` (hemat kuota Hibernation).
- **Server → Client (unicast per socket!):**
  - `{ type: 'welcome'; memberId: string; token: string; snapshot: PokerRoomSnapshot }`
  - `{ type: 'room_state'; snapshot: PokerRoomSnapshot }`
  - `{ type: 'error'; code: PokerErrorCode; message: string }`

### 4.4 Sanitasi State per Pemain (`sanitizePokerStateForMember`)
Wajib mengembalikan data berbeda untuk tiap socket:
- `deck` dan `burnCards`: **tidak pernah** dikirim.
- `players[i].holeCards`:
  - Jika `players[i].memberId === viewerMemberId` → kirim 2 kartu asli.
  - Else jika `phase === 'showdown'` dan pemain tersebut **tidak `fold`** → kirim 2 kartu asli.
  - Selain itu → kirim `null` (client hanya tahu `hasCards: boolean` dari status `!folded`).
- `legalActions`: dihitung langsung oleh server untuk `viewerMemberId` (`canCheck`, `toCall`, `minBetOrRaiseTo`, `maxBetOrRaiseTo`, `canRaise`, `isAllInOnly`) agar UI tidak perlu menebak aturan raise/incomplete all-in!

---

## 5. Detail Backend `PokerRoomDO` (`worker/src/pokerRoom.ts`)

1. **Konfigurasi `worker/wrangler.jsonc`:**
   ```jsonc
   {
     "durable_objects": {
       "bindings": [
         { "name": "GAME_ROOM", "class_name": "GameRoomDO" },
         { "name": "POKER_ROOM", "class_name": "PokerRoomDO" }
       ]
     },
     "migrations": [
       { "tag": "v1", "new_sqlite_classes": ["GameRoomDO"] },
       { "tag": "v2", "new_sqlite_classes": ["PokerRoomDO"] }
     ]
   }
   ```
2. **SQLite 1 tabel:** `CREATE TABLE IF NOT EXISTS poker_room_state (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL)`.
3. **WebSocket Hibernation:** `this.ctx.acceptWebSocket(server)`, `server.serializeAttachment({ memberId })`, `ws.deserializeAttachment()`, `this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))`.
4. **Broadcast Unicast:** jangan membuat 1 string JSON lalu dikirim ke semua socket! Loop tiap socket dari `this.ctx.getWebSockets()`, baca `memberId` dari attachment, lalu panggil `buildSnapshot(room, memberId)` supaya `holeCards` tiap pemain **pasti terisolasi**.
5. **Multiplexing Alarm Tunggal (`syncAlarm`):**
   Pilih waktu paling awal dari:
   - `turnDeadline` (saat ada pemain harus bertindak → auto-`check`/`fold`),
   - `runoutStepAt` (saat all-in runout membuka flop/turn/river otomatis tiap 1,2 dtk),
   - `autoNextHandAt` (opsional jeda 8 dtk setelah `showdown`/`hand_over` ke hand berikutnya — bisa dibatalkan lebih cepat oleh tombol host *Hand Berikutnya*),
   - `lastActivityAt + 2 * 60 * 60 * 1000` (TTL 2 jam → tutup socket + `this.ctx.storage.deleteAll()`).
6. **Host Migration & Keamanan:**
   - Validasi `Origin` di `worker/src/index.ts`.
   - Jika host disconnect/keluar, promosikan pemain online dengan `joinedAt` paling awal menjadi host.
   - Validasi semua angka taruhan (`Number.isInteger(amount)`, `amount >= 0`, `Number.isFinite(amount)`).

---

## 6. Rencana Pengerjaan Bertahap

### Fase 1 — Engine Poker Murni + Test (Tanpa UI & Tanpa Worker)
1. Buat `src/games/poker/types.ts`.
2. Buat `evaluator.ts` + `evaluator.test.ts`.
3. Buat `pots.ts` + `pots.test.ts`.
4. Buat `engine.ts` + `engine.test.ts`.
5. Pastikan `npm test` lulus 100% untuk semua edge case poker (terutama Wheel, incomplete all-in raise, heads-up, side pots, odd chip).

### Fase 2 — Protokol & Backend `PokerRoomDO`
1. Buat `src/games/poker/online/protocol.ts` + `protocol.test.ts` (uji anti-bocor kartu!).
2. Buat `worker/src/pokerRoom.ts`.
3. Update `worker/wrangler.jsonc` & `worker/src/index.ts`.
4. Verifikasi: `cd worker && npm run typecheck && npx wrangler deploy --dry-run`.

### Fase 3 — Client Hook & Session
1. Buat `src/games/poker/online/session.ts` (`'ohok-poker:online:v1'`, `?game=poker&room=KODE`).
2. Buat `src/games/poker/online/usePokerRoom.ts`.

### Fase 4 — UI Meja Poker (Mobile-First)
1. Buat `PokerCard.tsx` (re-use `PlayingCard.tsx` + desain belakang kartu CSS).
2. Buat `PokerEntryScreen.tsx`, `PokerLobbyScreen.tsx`, `PokerHandRanksDialog.tsx`, `PokerGameOverScreen.tsx`.
3. Buat `PokerActionBar.tsx` & `PokerTableScreen.tsx` + `poker.css`.
4. Buat `PokerGame.tsx`.
5. Integrasikan di `src/games/catalog.ts`, `src/App.tsx`, `src/main.tsx`, dan `.github/workflows/deploy-worker.yml`.

### Fase 5 — Verifikasi & Deploy
1. Automated: `npm test && npm run lint && npm run build` + `cd worker && npm run typecheck && npx wrangler deploy --dry-run`.
2. Manual multi-tab / multi-HP:
   - [ ] Menu utama menampilkan **Rolikuran** & **Poker** (keduanya `available`).
   - [ ] Tidak ada opsi 1 perangkat di Poker; hanya **Buat Meja** & **Gabung Meja**.
   - [ ] Host mengubah `totalChips` → pratinjau pembagian chip rata langsung berubah dan saat game mulai semua pemain menerima chip persis sama.
   - [ ] DevTools → Network → WS: di preflop/flop/turn/river, `holeCards` lawan **selalu `null`**, `deck`/`burnCards` tidak ada.
   - [ ] Heads-up 2 pemain: Dealer = SB (bertindak duluan preflop), BB bertindak duluan postflop.
   - [ ] 3+ pemain all-in berbeda nominal: Main Pot & Side Pots terhitung benar + odd chip diberikan ke kiri Dealer.
   - [ ] Tutup tab saat giliran aktif → setelah timer habis, server otomatis `check` (jika `toCall=0`) atau `fold` (jika `toCall>0`).
   - [ ] Refresh (F5) di tengah hand → kembali ke kursi, chip, dan kartu yang sama.
   - [ ] Host klik **Akhiri** → semua pemain kembali ke lobi meja yang sama; **Main Lagi** membagi rata ulang `totalChips`.
   - [ ] Uji layout `320px` (mobile sempit) tanpa horizontal overflow.
   - [ ] Uji lintas jaringan (Wi-Fi vs data seluler 4G/5G).
3. Deploy:
   - Push ke `main` (GitHub Actions otomatis deploy GitHub Pages & Worker — atau jalankan `cd worker && npx wrangler deploy` sekali bila migrasi `v2` ingin diverifikasi langsung).

---

## 7. Jebakan Umum yang Harus Dihindari

1. **Jangan memakai `cardValue()` dari `src/logic/deck.ts` untuk Poker** (di sana As = 11 dan J/Q/K = 10 untuk Rolikuran). Gunakan `pokerRankValue(rank)` sendiri (`As = 14`, Wheel `A-2-3-4-5`).
2. **Jangan broadcast 1 string JSON ke semua socket.** Di Poker wajib **unicast per socket** supaya kartu tertutup pemain lain tidak bocor lewat DevTools.
3. **Jangan lupa aturan Heads-Up (2 pemain).** Di 2 pemain, Dealer adalah SB dan bertindak **duluan** preflop, lalu BB bertindak duluan postflop.
4. **Jangan lupa aturan Incomplete All-In Raise.** All-in pendek di bawah minimum raise tidak boleh membuka kembali hak raise bagi pemain yang sudah bertindak.
5. **Wajib pisahkan kunci `sessionStorage`!** Gunakan `'ohok-poker:online:v1'` agar tidak bentrok dengan `'kejar-21:online:v1'` milik Rolikuran.
6. **Jangan mengubah `GameRoomDO` atau menghapus migrasi `v1` di `wrangler.jsonc`.** Selalu **tambahkan** `v2` di bawah `v1`.
7. **Jangan pakai path routing `/poker/KODE`.** Tetap pakai query string `?game=poker&room=KODE` agar aman di GitHub Pages.
8. **Jangan lupa `ws.serializeAttachment()`** (pada objek `WebSocket`, bukan `this.ctx`) dan `ping`/`pong` teks polos untuk Hibernate WebSocket.
