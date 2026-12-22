# Rencana Implementasi Multiplayer Online — Kejar 21 (Cloudflare Workers + Durable Objects)

Dokumen ini adalah panduan implementasi langkah demi langkah untuk menambahkan **mode online lintas perangkat** pada **Kejar 21** (`game-ohokcrew`), sambil tetap:
- Hosting frontend **100% gratis di GitHub Pages** (`/game-ohokcrew/`).
- Backend realtime **100% gratis di Cloudflare Workers Free Plan** (*SQLite-backed Durable Objects* + *WebSocket Hibernation*).
- **Mode lokal 1 HP (offline PWA)** tetap utuh tanpa perubahan perilaku dan tanpa merusak test yang sudah ada.

> **Untuk programmer / model pelaksana:** Ikuti fase secara berurutan. Jangan mengubah file di daftar **"Jangan Diubah"** kecuali memang diminta eksplisit. Semua tipe harus mematuhi TypeScript strict proyek ini (`strict: true`, `verbatimModuleSyntax: true`, `erasableSyntaxOnly: true` — **dilarang** memakai `enum` dan parameter properties; **wajib** memakai `import type` untuk impor tipe).

---

## 1. Tujuan & Batasan

- **Target:** 2–8 pemain bermain dari HP/laptop berbeda dalam satu room (kode 5 karakter, tautan `?room=KODE`).
- **Otoritas penuh di server (Durable Object):**
  - `gameReducer` dan `createRoundDeals` dijalankan di server.
  - Urutan buzzer (`pressOrder`) ditentukan oleh urutan pesan masuk ke satu instance Durable Object (adil, bebas beda jam HP).
  - Timer pembuktian 30 detik dipicu otomatis oleh *Alarm* Durable Object (tetap jalan walau pemain yang sedang membuktikan disconnect).
  - Kartu ronde berikutnya dan `solution` **tidak pernah dikirim** ke client sebelum tahap `result`.
- **Gratis & aman:**
  - Wajib memakai `new_sqlite_classes` di `wrangler.jsonc` (syarat Durable Objects di Workers Free Plan).
  - Wajib memakai *WebSocket Hibernation API* + auto-response `ping`/`pong` agar hemat kuota durasi (13.000 GB-dtk/hari, 100.000 req/hari).
  - Room otomatis dihapus (*TTL* 2 jam setelah aktivitas terakhir) memakai Alarm agar storage SQLite tidak menumpuk.

---

## 2. File yang Jangan Diubah (Agar Mode Lokal & Test Aman)

Jangan memodifikasi file berikut:
- `src/logic/*` (seluruh logika kartu, pecahan, solver, skor, `solvableDeals`)
- `src/game/reducer.ts`
- `src/game/deals.ts`
- `src/game/proof.ts`
- `src/game/storage.ts` (kunci lokal `kejar-21:game:v2` harus tetap terpisah)
- `src/game/types.ts`
- Semua file test yang sudah ada (`src/**/*.test.ts`)

---

## 3. Arsitektur Ringkas

```text
GitHub Pages (https://sugengharianto123.github.io/game-ohokcrew/)
├── Mode 1 Perangkat (default, offline PWA)
│     └── useReducer(gameReducer) + localStorage ("kejar-21:game:v2")
└── Mode Online (memakai ?room=KODE)
      ├── REST: POST {VITE_ONLINE_API_URL}/api/rooms        -> { roomCode }
      └── WSS:  wss://{host}/api/rooms/{roomCode}/ws        -> WebSocket Hibernation
                    │
                    ▼
          Cloudflare Worker (`worker/src/index.ts`)
                    │  route by idFromName(roomCode)
                    ▼
          Durable Object `GameRoomDO` (`worker/src/room.ts`)
          ├── SQLite 1 tabel (`room_state`)
          ├── Mengimpor langsung `gameReducer`, `createRoundDeals`, `ROUNDS_PER_GAME`
          ├── Alarm tunggal (timeout bukti 30 dtk ATAU hapus room setelah 2 jam)
          └── Broadcast `room_state` yang sudah disanitasi (`sanitizeGameState`)
```

---

## 4. Peta File Baru & File yang Diubah

| Aksi | File | Ringkasan |
| --- | --- | --- |
| **Buat** | `src/online/protocol.ts` | Tipe protokol WS, `ClientGameState`, `sanitizeGameState`, validasi nama/kode room (murni TS, bebas DOM/React/Cloudflare). |
| **Buat** | `src/online/protocol.test.ts` | Unit test Vitest untuk sanitizer, kode room, dan validasi nama. |
| **Buat** | `src/online/session.ts` | Helper simpan/muat `{ roomCode, memberId, token }` di `sessionStorage` + baca/set `?room=KODE`. |
| **Buat** | `src/online/useOnlineRoom.ts` | Hook React untuk buat room, konek WS, auto-reconnect, ping/pong, `clockOffsetMs`, kirim aksi. |
| **Buat** | `src/components/OnlineLobbyScreen.tsx` | Layar lobi room online (kode room, salin tautan, daftar pemain online, tombol Mulai khusus host). |
| **Buat** | `src/styles/online.css` | Styling tambahan untuk tab mode, lobi, indikator koneksi, tombol buzzer besar, mode penonton. |
| **Buat** | `worker/package.json` | Dependensi dev worker (`wrangler`, `@cloudflare/workers-types`, `typescript`). |
| **Buat** | `worker/tsconfig.json` | Konfigurasi TS khusus worker (agar tipe Cloudflare tidak mencemari `tsconfig.app.json`). |
| **Buat** | `worker/wrangler.jsonc` | Konfigurasi Workers + Durable Object `GAME_ROOM` dengan `new_sqlite_classes`. |
| **Buat** | `worker/src/index.ts` | Router HTTP/WS (`POST /api/rooms`, `GET /api/rooms/:code/ws`), CORS & validasi `Origin`. |
| **Buat** | `worker/src/room.ts` | Class `GameRoomDO extends DurableObject<Env>` dengan SQLite, Hibernation WS, validasi hak aksi, host migration, dan Alarm. |
| **Buat** | `.github/workflows/deploy-worker.yml` | CI deploy otomatis Cloudflare Worker saat file worker/shared berubah. |
| **Edit** | `src/index.css` atau `src/main.tsx` | Import `./styles/online.css`. |
| **Edit** | `src/components/SetupScreen.tsx` | Tambah tab mode `1 Perangkat` \| `Online` (Buat Room / Gabung Room). |
| **Edit** | `src/components/GameHeader.tsx` | Tambah prop opsional badge room online & tombol keluar room. |
| **Edit** | `src/components/ThinkingScreen.tsx` | Tambah prop opsional `online` (tombol besar `"Saya Tahu!"`, kontrol khusus host, tanpa `Batal`). |
| **Edit** | `src/components/ProofScreen.tsx` | Tambah prop opsional `online` (mode penonton, `clockOffsetMs`, client tidak dispatch `TIMEOUT`). |
| **Edit** | `src/components/ResultScreen.tsx` | Tambah prop opsional `online` (tombol `Lanjut` hanya aktif untuk host). |
| **Edit** | `src/components/StandingsScreen.tsx` | Tambah prop opsional `online` (`Main Lagi` & `Kembali ke Lobi` hanya untuk host). |
| **Edit** | `src/App.tsx` | Pilih mode lokal vs online; deteksi `?room=KODE` saat load awal; bungkus state online dengan aman. |
| **Edit** | `.github/workflows/deploy.yml` | Teruskan `VITE_ONLINE_API_URL: ${{ vars.VITE_ONLINE_API_URL }}` saat `npm run build`. |
| **Edit** | `README.md` | Tambahkan dokumentasi singkat setup Worker, env var, dan cara main online. |

---

## 5. Kontrak Protokol (`src/online/protocol.ts`)

File ini diimpor oleh **frontend** (`src/`) dan **backend** (`worker/src/`). **Dilarang** mengimpor React, DOM, atau `cloudflare:workers` di sini.

### 5.1 Konstanta & Validasi
- `ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'` (tanpa `0`, `O`, `1`, `I`).
- `ROOM_CODE_LENGTH = 5`.
- `MAX_NAME_LENGTH = 16` (sama dengan `SetupScreen.tsx`).
- `normalizePlayerName(raw: string): string` — `raw.trim().replace(/\s+/g, ' ')`.
- `validatePlayerName(name: string, existingNames: readonly string[]): string | null`:
  - Kosong → `'Tulis nama dulu, ya.'`
  - `> 16` karakter → `'Nama maksimal 16 karakter.'`
  - Duplikat (`toLocaleLowerCase('id-ID')`) → `'Nama itu sudah ada di daftar.'`
  - Valid → `null`.
- `isValidRoomCode(code: string): boolean` — cocok `/^[A-HJ-NP-Z2-9]{5}$/`.
- `generateRoomCode(random?: () => number): string` — 5 karakter dari `ROOM_CODE_ALPHABET`.

### 5.2 Tipe State Publik (Sanitasi)
```ts
import type { Card } from '../logic/deck'
import type { Operator } from '../logic/solver'
import type {
  GameState,
  Phase,
  Player,
  ProofState,
  RoundOutcome,
  RoundResult,
} from '../game/types'

export interface RoomMemberView {
  readonly memberId: string
  readonly name: string
  readonly seatPlayerId: string | null // 'p1'..'p8' setelah START_GAME
  readonly connected: boolean
}

/** Versi GameState yang aman dikirim ke client (tanpa kartu masa depan & tanpa bocoran solusi). */
export interface ClientGameState {
  readonly phase: Phase
  readonly players: readonly Player[]
  readonly roundIndex: number
  readonly totalRounds: number
  /** Hanya terisi di fase thinking & proof. Null di setup/result/standings. */
  readonly currentCards: readonly Card[] | null
  /** True hanya jika ronde berjalan tidak punya solusi. */
  readonly unsolvable: boolean
  readonly pressOrder: readonly string[]
  readonly proof: ProofState | null
  readonly outcomes: readonly RoundOutcome[]
  /** Hanya terisi di fase result (di sinilah `solution` boleh tampil). */
  readonly lastResult: RoundResult | null
}

export interface RoomSnapshot {
  readonly roomCode: string
  readonly hostMemberId: string | null
  readonly members: readonly RoomMemberView[]
  readonly game: ClientGameState
  readonly serverNow: number
}
```

Aturan `sanitizeGameState(state: GameState): ClientGameState`:
- `currentDeal = state.remainingRounds[0]`
- Saat `phase === 'thinking' || phase === 'proof'`:
  - `currentCards = currentDeal?.cards ?? null`
  - `unsolvable = currentDeal?.solution === null`
- Selain itu: `currentCards = null`, `unsolvable = false`.
- **Tidak pernah** menyertakan `remainingRounds` atau `currentDeal.solution`!
- `lastResult` hanya disalin saat `phase === 'result'`, selain itu `null`.

### 5.3 Pesan Client → Server (`ClientMessage`)
**Catatan autentikasi:** Token dikirim di pesan pertama `hello` setelah WebSocket terbuka, **bukan** di URL query string (agar tidak tercatat di log URL).

```ts
export type ClientMessage =
  | { type: 'hello'; name: string; token?: string }
  | { type: 'start_game' }                  // host only, phase === 'setup'
  | { type: 'buzz' }                        // semua pemain seated, phase === 'thinking'
  | { type: 'finish_thinking' }             // host only, pressOrder.length > 0
  | { type: 'surrender_all' }               // host only, pressOrder.length === 0
  | { type: 'skip_round' }                  // host only, unsolvable === true
  | { type: 'start_proof' }                 // prover aktif saja
  | { type: 'tap_card'; cardId: string }    // prover aktif saja
  | { type: 'select_operator'; operator: Operator } // prover aktif saja
  | { type: 'undo' }                        // prover aktif saja
  | { type: 'reset_proof' }                 // prover aktif saja
  | { type: 'surrender_proof' }             // prover aktif saja
  | { type: 'next_prover' }                 // host only
  | { type: 'next_round' }                  // host only
  | { type: 'play_again' }                  // host only, phase === 'standings'
  | { type: 'back_to_lobby' }               // host only, phase === 'standings'
  | { type: 'leave_room' }                  // keluar sukarela (hapus seat di lobby)
```

> Untuk heartbeat, client mengirim **string teks polos `'ping'`** (bukan JSON). Server menjawab otomatis `'pong'` lewat `setWebSocketAutoResponse` tanpa membangunkan Durable Object.

### 5.4 Pesan Server → Client (`ServerMessage`)
```ts
export type OnlineErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_EXPIRED'
  | 'ROOM_FULL'
  | 'GAME_ALREADY_STARTED'
  | 'INVALID_NAME'
  | 'UNAUTHORIZED'
  | 'NOT_HOST'
  | 'NOT_YOUR_TURN'
  | 'INVALID_MESSAGE'

export type ServerMessage =
  | { type: 'welcome'; memberId: string; token: string; snapshot: RoomSnapshot }
  | { type: 'room_state'; snapshot: RoomSnapshot }
  | { type: 'error'; code: OnlineErrorCode; message: string }
```

---

## 6. Fase Implementasi Berurutan

### Fase 1 — Protokol, Sanitizer, & Unit Test
1. Buat `src/online/protocol.ts` sesuai Bagian 5.
2. Buat `src/online/protocol.test.ts` yang menguji:
   - `sanitizeGameState` tidak mengandung properti `remainingRounds` dan tidak membocorkan `solution` di fase `thinking`/`proof`, tetapi menampilkan `lastResult.solution` di fase `result`.
   - `sanitizeGameState` mengembalikan `currentCards === null` di fase `setup`, `result`, dan `standings`.
   - `generateRoomCode` selalu 5 karakter dan hanya memakai `ROOM_CODE_ALPHABET`.
   - `isValidRoomCode` menolak `0`, `O`, `1`, `I`, huruf kecil, dan panjang ≠ 5.
   - `validatePlayerName` menolak nama kosong, > 16 karakter, dan duplikat beda huruf besar/kecil.
3. Jalankan `npm test` — pastikan semua test lama (53) + test baru lulus.

### Fase 2 — Cloudflare Worker & Durable Object (`worker/`)
1. Buat `worker/package.json`:
   - `type: "module"`
   - `scripts`: `dev: "wrangler dev"`, `deploy: "wrangler deploy"`, `typecheck: "tsc --noEmit"`
   - `devDependencies`: `wrangler`, `@cloudflare/workers-types`, `typescript`
2. Buat `worker/tsconfig.json`:
   - `target: "es2023"`, `lib: ["ES2023"]`, `module: "esnext"`, `moduleResolution: "bundler"`, `types: ["@cloudflare/workers-types"]`, `strict: true`, `verbatimModuleSyntax: true`, `erasableSyntaxOnly: true`, `noEmit: true`, `skipLibCheck: true`, `allowImportingTsExtensions: true`.
   - `include: ["src"]`.
3. Buat `worker/wrangler.jsonc`:
   ```jsonc
   {
     "$schema": "./node_modules/wrangler/config-schema.json",
     "name": "game-ohokcrew-api",
     "main": "src/index.ts",
     "compatibility_date": "2026-09-01",
     "durable_objects": {
       "bindings": [
         {
           "name": "GAME_ROOM",
           "class_name": "GameRoomDO"
         }
       ]
     },
     "migrations": [
       {
         "tag": "v1",
         "new_sqlite_classes": ["GameRoomDO"]
       }
     ],
     "vars": {
       "ALLOWED_ORIGINS": "https://sugengharianto123.github.io,http://localhost:5173,http://localhost:4173"
     }
   }
   ```
4. Buat `worker/src/index.ts`:
   - Interface `Env`: `{ GAME_ROOM: DurableObjectNamespace; ALLOWED_ORIGINS: string }`.
   - Helper `isAllowedOrigin(origin: string | null, env: Env): boolean` (parse CSV dari `env.ALLOWED_ORIGINS`).
   - Helper `corsHeaders(origin: string)`.
   - `OPTIONS /api/*` → balas `204` dengan header CORS jika origin diizinkan, selain itu `403`.
   - `POST /api/rooms`:
     - Cek `Origin` (tolak `403` jika tidak diizinkan).
     - Loop hingga 5 kali: buat kode via `generateRoomCode()`, panggil `stub.fetch('https://internal/init', { method: 'POST', body: JSON.stringify({ roomCode }) })`.
     - Jika status `201` → balas JSON `{ roomCode }` + header CORS. Jika `409` (sudah dipakai & belum expired) → coba kode lain.
   - `GET /api/rooms/:code/ws`:
     - Cek `Origin` (tolak `403` jika tidak diizinkan).
     - Cek header `Upgrade === 'websocket'` (tolak `426` jika bukan).
     - Validasi `:code` dengan `isValidRoomCode(code)` (tolak `400` jika tidak valid).
     - Forward request ke `env.GAME_ROOM.get(env.GAME_ROOM.idFromName(code))`.
5. Buat `worker/src/room.ts`:
   - `import { DurableObject } from 'cloudflare:workers'`
   - Impor langsung dari repo root:
     - `createInitialState`, `gameReducer`, `MAX_PLAYERS`, `MIN_PLAYERS` dari `../../src/game/reducer`
     - `createRoundDeals` dari `../../src/game/deals`
     - `isValidRoomCode`, `normalizePlayerName`, `sanitizeGameState`, `validatePlayerName` dan tipe-tipe dari `../../src/online/protocol`
   - Struktur data persisten di SQLite:
     ```sql
     CREATE TABLE IF NOT EXISTS room_state (
       id INTEGER PRIMARY KEY CHECK (id = 1),
       json TEXT NOT NULL
     )
     ```
     Isi JSON (`StoredRoom`):
     ```ts
     interface RoomMember {
       id: string
       name: string
       token: string
       joinedAt: number
       seatPlayerId: string | null // dipetakan ke 'p1'..'pN' saat START_GAME
     }

     interface StoredRoom {
       roomCode: string
       hostMemberId: string | null
       members: RoomMember[]
       game: GameState
       lastActivityAt: number
     }
     ```
   - Di `constructor(ctx, env)`:
     - Inisialisasi tabel SQLite.
     - Aktifkan `this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))`.
   - **Penting — attachment pada `WebSocket`, bukan `this.ctx`:**
     - Saat menerima WS: `this.ctx.acceptWebSocket(server)`, lalu `server.serializeAttachment({ memberId: null })`.
     - Setelah `hello` sukses: `ws.serializeAttachment({ memberId: member.id })`.
     - Saat membaca identitas pengirim: `const att = ws.deserializeAttachment() as { memberId: string | null } | null`.
   - **Aturan `connected` & `hostMigration`:**
     - Hitung `connectedMemberIds` langsung dari `this.ctx.getWebSockets()` (karena DO bisa bangun dari hibernation kapan saja!).
     - Saat `hello` pertama di room baru (`hostMemberId === null`): member tersebut menjadi host.
     - Jika host mengirim `leave_room` atau WS host tertutup dan tidak ada lagi socket terbuka dengan `memberId === hostMemberId`:
       - Pindahkan `hostMemberId` ke member dengan `joinedAt` paling awal yang masih memiliki socket terbuka (jika ada).
     - Saat `leave_room` pada fase `setup` (lobi): hapus member dari `room.members`. Pada fase game berjalan: biarkan seat tetap ada agar skor & urutan tidak rusak (tampil offline di UI); jika host, tetap migrasikan host ke pemain lain yang online.
   - **Mapping `seatPlayerId` saat `start_game`:**
     - Pastikan `room.game.phase === 'setup'`, pengirim adalah `hostMemberId`, dan `room.members.length >= MIN_PLAYERS && <= MAX_PLAYERS`.
     - Jalankan `gameReducer(room.game, { type: 'START_GAME', names: room.members.map(m => m.name), rounds: createRoundDeals() })`.
     - Jika fase berubah ke `'thinking'`, isi `member.seatPlayerId = nextGame.players[index].id` (`p1`, `p2`, ...) untuk setiap member.
     - Saat `back_to_lobby` (`BACK_TO_SETUP`): reset `seatPlayerId = null` untuk semua member.
     - Saat `play_again` (`PLAY_AGAIN`): `seatPlayerId` tetap sama karena `PLAY_AGAIN` tidak mengubah `players`.
   - **Validasi hak akses setiap `ClientMessage`:**
     - Validasi payload JSON terlebih dahulu (wrap `JSON.parse` dalam `try/catch`, batasi panjang pesan mis. 4 KB).
     - Sebelum `hello` terverifikasi, tolak pesan lain dengan `UNAUTHORIZED`.
     - `buzz` → gunakan `member.seatPlayerId`, kirim `{ type: 'PRESS_PLAYER', playerId: member.seatPlayerId }`.
     - `start_proof`, `tap_card`, `select_operator`, `undo`, `reset_proof`, `surrender_proof` → cek `game.phase === 'proof' && game.proof !== null && game.proof.queue[game.proof.index] === member.seatPlayerId`. Jika tidak cocok, balas `NOT_YOUR_TURN`.
     - `start_game`, `finish_thinking`, `surrender_all`, `skip_round`, `next_prover`, `next_round`, `play_again`, `back_to_lobby` → cek `member.id === room.hostMemberId`. Jika tidak cocok, balas `NOT_HOST`.
     - Untuk `start_proof`, selalu pakai `now: Date.now()` milik **server**.
     - `CANCEL_LAST_PRESS` sengaja **tidak** disediakan di mode online agar pemain tidak bisa membatalkan buzzer orang lain.
   - **Duplikat tab/reconnect:**
     - Jika `hello` datang dengan `token` valid dan sudah ada socket lama milik `memberId` yang sama, tutup socket lama (`oldWs.close(4000, 'Replaced by new session')`) dan pasang socket baru.
   - **Alarm Tunggal (`syncAlarm` + `alarm()`):**
     - `ROOM_TTL_MS = 2 * 60 * 60 * 1000` (2 jam).
     - `syncAlarm(room)`:
       - Jika `room.game.phase === 'proof' && room.game.proof?.status === 'active' && room.game.proof.deadline !== null` → `await this.ctx.storage.setAlarm(room.game.proof.deadline)`.
       - Selain itu → `await this.ctx.storage.setAlarm(room.lastActivityAt + ROOM_TTL_MS)`.
     - `alarm()`:
       - Muat `room` dari SQLite; jika kosong, selesai.
       - `now = Date.now()`.
       - Jika proof sedang aktif dan `now >= proof.deadline`: dispatch `{ type: 'TIMEOUT', now }`, update `lastActivityAt`, simpan SQLite, broadcast `room_state`, lalu `syncAlarm(room)`.
       - Jika `now >= room.lastActivityAt + ROOM_TTL_MS`: tutup semua socket (`code: 1000, reason: 'Room expired'`), lalu `await this.ctx.storage.deleteAll()`.
       - Selain itu: panggil `syncAlarm(room)`.
   - **Catatan `webSocketClose`:**
     - Jika `code === 1005` / `1006` atau normal close, panggil `ws.close()` dengan aman di `try/catch` (beberapa close code tidak boleh diteruskan kembali ke `ws.close()`). Cek host migration, update/broadcast `room_state` bila perlu.
   - **Sanitasi broadcast:**
     - Setiap kali state berubah, kirim `{ type: 'room_state', snapshot }` memakai `sanitizeGameState(room.game)` dan `serverNow: Date.now()`.
     - **Jangan pernah** memasukkan `token` member ke dalam `RoomSnapshot`!
6. Verifikasi lokal Worker:
   - `cd worker && npm install && npm run typecheck && npx wrangler deploy --dry-run`

### Fase 3 — Client Adapter & Session (`src/online/`)
1. Buat `src/online/session.ts`:
   - Gunakan `sessionStorage` dengan kunci `'kejar-21:online:v1'` (supaya membuka 2 tab di browser yang sama saat testing tidak saling menimpa token; tetap tahan refresh halaman di tab yang sama).
   - Simpan `{ roomCode, memberId, token, name }`.
   - Helper `readRoomCodeFromUrl(): string | null` (baca `new URLSearchParams(window.location.search).get('room')`, uppercase, validasi `isValidRoomCode`).
   - Helper `setRoomCodeInUrl(roomCode: string | null): void` (`window.history.replaceState` agar kompatibel dengan GitHub Pages `/game-ohokcrew/`).
2. Buat `src/online/useOnlineRoom.ts`:
   - Baca `const API_BASE = (import.meta.env.VITE_ONLINE_API_URL as string | undefined)?.replace(/\/+$/, '') ?? ''`.
   - Ekspor boolean `isOnlineConfigured = API_BASE.length > 0`.
   - Konversi `http://` → `ws://` dan `https://` → `wss://` saat membuka WebSocket.
   - State yang dikembalikan hook:
     - `status`: `'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error'`
     - `error`: `string | null`
     - `snapshot`: `RoomSnapshot | null`
     - `selfMemberId`: `string | null`
     - `selfPlayerId`: `string | null` (ambil dari `members.find(m => m.memberId === selfMemberId)?.seatPlayerId ?? null`)
     - `isHost`: `boolean`
     - `clockOffsetMs`: `number` (hitung `snapshot.serverNow - Date.now()` setiap menerima `welcome` atau `room_state`)
     - `createRoom(name: string): Promise<void>` (POST `/api/rooms` → simpan URL `?room=KODE` → buka WS)
     - `joinRoom(roomCode: string, name: string): Promise<void>` (buka WS → kirim `hello`)
     - `send(msg: Exclude<ClientMessage, { type: 'hello' }>): void`
     - `leaveRoom(): void` (kirim `leave_room`, bersihkan `sessionStorage`, hapus `?room=`, tutup WS, reset status ke `'idle'`)
   - **Auto-reconnect:**
     - Jika WS putus bukan karena `leaveRoom()` atau error fatal (`ROOM_NOT_FOUND`, `ROOM_EXPIRED`, `ROOM_FULL`, `GAME_ALREADY_STARTED`, `INVALID_NAME`), reconnect dengan exponential backoff (`500ms`, `1s`, `2s`, `4s`, max `8s`, max 6 percobaan).
     - Saat tab kembali aktif (`visibilitychange` → `'visible'`) atau event `'online'`, jika sedang `'reconnecting'` langsung coba sambung ulang.
   - **Heartbeat:** setiap 25 detik saat terbuka, kirim string polos `'ping'`. Di `onmessage`, jika `event.data === 'pong'`, langsung `return` sebelum `JSON.parse`.
   - **Anti-stale saat `ROOM_NOT_FOUND`/`ROOM_EXPIRED`:** bersihkan `sessionStorage` dan tampilkan pesan yang ramah (mis. `"Room tidak ditemukan atau sudah kedaluwarsa."`).

### Fase 4 — Integrasi UI (Minimal & Backward-Compatible)
Pastikan semua prop baru di komponen yang sudah ada bersifat **opsional** (`online?: ...`) agar mode lokal tidak berubah sama sekali.

1. **`src/components/SetupScreen.tsx`**:
   - Tambah tab di atas form: **`1 Perangkat`** (default) | **`Online`**.
   - Jika `initialRoomCode` ada (dari URL `?room=KODE`), langsung aktifkan tab `Online` bagian **Gabung Room** dengan input kode terisi otomatis.
   - Di tab `Online`:
     - Jika `!isOnlineConfigured`: tampilkan pesan *"Mode online belum dikonfigurasi pada build ini."*
     - Jika offline (`!navigator.onLine`): tampilkan pesan *"Kamu sedang offline. Gunakan mode 1 Perangkat."*
     - Input **Nama kamu** (pakai validasi 1–16 karakter yang sama).
     - Tombol **Buat Room** (tanpa kode) dan form **Gabung Room** (input 5 karakter uppercase + tombol Gabung).
     - Tampilkan error koneksi/room dari hook jika ada.
2. **`src/components/OnlineLobbyScreen.tsx`** (baru):
   - Tampilkan kode room besar (monospace) + tombol **Salin Kode** & **Salin Tautan** (`${window.location.origin}${window.location.pathname}?room=${roomCode}`).
   - Daftar pemain (`members`) dengan badge **Host**, penanda `(Kamu)`, dan titik status online/offline.
   - Jika `isHost`: tombol **Mulai Main** (aktif jika `members.length >= 2`).
   - Jika bukan host: teks *"Menunggu host memulai permainan…"*.
   - Tombol **Keluar Room**.
3. **`src/components/GameHeader.tsx`**:
   - Tambah prop opsional `roomBadge?: { roomCode: string; onlineCount: number; onLeave: () => void }`.
   - Jika ada, tampilkan pil kecil kode room + jumlah pemain online + tombol keluar (dengan konfirmasi sederhana agar tidak kepencet).
4. **`src/components/ThinkingScreen.tsx`**:
   - Tambah prop opsional:
     ```ts
     online?: {
       selfPlayerId: string
       isHost: boolean
       connectedPlayerIds: ReadonlySet<string>
       onBuzz: () => void
     }
     ```
   - Bila `online` terisi:
     - Ganti grid tombol nama menjadi **satu tombol besar `"Saya Tahu!"`** (menjadi disabled `"Sudah menekan (#N)"` bila `selfPlayerId` sudah ada di `pressOrder`).
     - Tampilkan daftar pemain hanya sebagai status (nama, titik online/offline, badge `#urutan` bila sudah menekan).
     - Sembunyikan tombol `Batal`.
     - `Sudahi mikir`, `Semua nyerah`, dan `Lewati Ronde (Semua 0)` hanya tampil untuk `online.isHost`; pemain lain melihat *"Menunggu host…"*.
5. **`src/components/ProofScreen.tsx`**:
   - Tambah prop opsional:
     ```ts
     online?: {
       isMyTurn: boolean
       isHost: boolean
       clockOffsetMs: number
       onAction: (action: ClientMessage) => void // atau map handler ke send()
     }
     ```
     *(Atau cukup lewatkan `dispatch` wrapper di `App.tsx` yang meneruskan aksi ke `send()` — lebih sederhana dan minim ubahan di `ProofScreen`!)*
   - Perbedaan penting saat `online` terisi:
     - Timer di `ActiveProof`: hitung `current = Date.now() + online.clockOffsetMs`, dan **jangan** memanggil `dispatch({ type: 'TIMEOUT', ... })` dari client (server Alarm yang menentukan timeout).
     - Saat `!online.isMyTurn`: mode **penonton live** — kartu awal/peleburan, ekspresi terakhir, dan timer tetap tampil sinkron; tombol `Mulai`, operator, `Undo`, `Ulang`, `Menyerah` disembunyikan/disabled, diganti keterangan *"Menunggu {playerName} membuktikan…"*.
     - Pada status `correct`/`wrong`: tombol `Lanjut` hanya aktif untuk `online.isHost`; lainnya melihat *"Menunggu host melanjutkan…"*.
     - Pada `unsolvable`: tombol `Lewati Ronde (Semua 0)` hanya tampil untuk `online.isHost`.
6. **`src/components/ResultScreen.tsx` & `src/components/StandingsScreen.tsx`**:
   - Tambah prop opsional `online?: { isHost: boolean; onBackToLobby?: () => void }`.
   - `Lanjut` / `Main Lagi` / `Kembali ke Lobi` hanya bisa ditekan host; pemain lain melihat teks menunggu host.
7. **`src/App.tsx`**:
   - Mode lokal tetap memakai `useReducer(gameReducer, undefined, initGame)` + `saveGame(state)`.
   - Saat mode online aktif (`online.snapshot !== null`), **jangan** memanggil `saveGame` dengan state online (agar simpanan lokal tidak tertimpa!).
   - Adapter `dispatch` untuk `ProofScreen` online: petakan `START_PROOF` → `send({ type: 'start_proof' })`, `TAP_CARD` → `send({ type: 'tap_card', cardId })`, dst.
   - Saat reload halaman dengan `?room=KODE` dan ada sesi di `sessionStorage` untuk kode room tersebut → otomatis reconnect ke room tanpa harus isi nama lagi.
   - Saat reload halaman dengan `?room=KODE` tanpa sesi → buka `SetupScreen` di tab `Online` dengan kode terisi.
8. **`src/styles/online.css`**:
   - Ikuti token warna dan skala `rem` (18px base) yang sudah ada di `src/index.css`. Pastikan tetap bebas horizontal overflow di layar lebar `320px`.

### Fase 5 — CI/CD & Konfigurasi Deploy Gratis
1. Edit `.github/workflows/deploy.yml`:
   - Di langkah `Build`, tambahkan:
     ```yaml
     env:
       VITE_ONLINE_API_URL: ${{ vars.VITE_ONLINE_API_URL }}
     ```
2. Buat `.github/workflows/deploy-worker.yml`:
   - Trigger: `push` ke `main` dengan filter paths `worker/**`, `src/game/**`, `src/logic/**`, `src/online/protocol.ts`, plus `workflow_dispatch`.
   - Langkah: checkout → `actions/setup-node@v4` (node 22) → `npm ci` di `worker/` → `npm run typecheck` di `worker/` → deploy dengan `cloudflare/wrangler-action@v3` memakai `workingDirectory: worker`, `apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}`, `accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}`.
3. Setup sekali di luar kode (oleh pemilik repo):
   - Buat akun gratis Cloudflare (tanpa kartu kredit untuk Workers Free Plan).
   - Jalankan sekali `cd worker && npx wrangler login && npx wrangler deploy` untuk mendapatkan URL `https://game-ohokcrew-api.<subdomain>.workers.dev`.
   - Di GitHub Repo → **Settings → Secrets and variables → Actions**:
     - **Variables:** `VITE_ONLINE_API_URL` = `https://game-ohokcrew-api.<subdomain>.workers.dev`
     - **Secrets:** `CLOUDFLARE_API_TOKEN` (permission: *Edit Cloudflare Workers*) dan `CLOUDFLARE_ACCOUNT_ID`.
   - Trigger ulang deploy GitHub Pages agar frontend mendapat nilai `VITE_ONLINE_API_URL`.

---

## 7. Daftar Pengujian Wajib Sebelum Selesai

### Pengujian Otomatis
- [ ] Di root: `npm test` (53 test lama + test baru `src/online/protocol.test.ts` semua lulus)
- [ ] Di root: `npm run lint` (0 error)
- [ ] Di root: `npm run build` (`tsc -b` + `vite build` + PWA sukses)
- [ ] Di `worker/`: `npm run typecheck` (0 error)
- [ ] Di `worker/`: `npx wrangler deploy --dry-run` (bundling sukses tanpa error import)

### Pengujian Manual End-to-End (jalankan `wrangler dev` + `npm run dev`)
- [ ] **Mode lokal 1 HP:** tetap jalan normal termasuk offline & refresh (`kejar-21:game:v2`).
- [ ] **Buat & gabung room:** buat di tab 1, salin tautan `?room=KODE`, buka di tab 2 & 3 → daftar pemain sinkron real-time.
- [ ] **Validasi:** nama kosong, > 16 karakter, duplikat (beda kapital), pemain ke-9, dan gabung setelah game mulai semuanya ditolak dengan pesan jelas.
- [ ] **Balapan buzzer:** tekan `"Saya Tahu!"` hampir bersamaan di beberapa tab → `pressOrder` sama persis di semua layar.
- [ ] **Pembuktian & penonton:** prover bisa klik kartu/operator/Undo/Ulang; tab lain melihat kartu melebur secara live tanpa bisa menekan kontrol.
- [ ] **Timeout sisi server:** mulai pembuktian, tutup tab prover → setelah 30 detik, tab lain tetap otomatis menerima status `SALAH` (`timeout`) dari server Alarm.
- [ ] **Reconnect:** refresh (F5) di tengah ronde → kembali ke kursi & skor yang sama.
- [ ] **Host migration:** host tutup tab / klik Keluar Room → pemain lain otomatis jadi host dan bisa menekan `Sudahi mikir` / `Lanjut`.
- [ ] **Keamanan data (DevTools → Network → WS):** selama tahap `thinking` & `proof`, payload JSON tidak memuat `remainingRounds` ataupun `solution`.
- [ ] **Origin check:** request dari origin tidak terdaftar ditolak `403`.
- [ ] **Layar sempit:** cek tampilan lobi, buzzer, dan pembuktian di lebar `320px` tanpa horizontal overflow.
- [ ] **Lintas jaringan (setelah deploy):** uji 2 HP (1 pakai Wi-Fi, 1 pakai data seluler 4G/5G).

---

## 8. Jebakan Umum yang Harus Dihindari

1. **`ws.serializeAttachment()`, bukan `this.ctx.serializeAttachment()`.** Method attachment ada di objek `WebSocket`.
2. **Jangan kirim `'ping'` sebagai JSON** jika memakai `setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))`; kirim teks polos `'ping'` dan tangkap `'pong'` sebelum `JSON.parse`.
3. **Jangan lupa `new_sqlite_classes` di `worker/wrangler.jsonc`.** Tanpa itu, deploy Durable Objects di Free Plan akan ditolak.
4. **Jangan pakai path routing `/room/KODE`.** GitHub Pages adalah static host dan akan mengembalikan 404; selalu pakai query string `?room=KODE`.
5. **Jangan pakai `localStorage` untuk token sesi tab.** Gunakan `sessionStorage` (`kejar-21:online:v1`) agar tidak bentrok dengan `kejar-21:game:v2` dan memudahkan testing multi-tab.
6. **Jangan biarkan client mengirim `TIMEOUT`.** Timer server lewat Alarm adalah satu-satunya penentu timeout.
7. **Selalu tangani `Origin` untuk `localhost`.** Saat dev lokal, `ALLOWED_ORIGINS` harus mencakup `http://localhost:5173` (atau sesuaikan jika memakai port lain).
8. **Jika `VITE_ONLINE_API_URL` kosong**, pastikan aplikasi **tidak crash** dan mode 1 Perangkat tetap bisa dimainkan sepenuhnya.
