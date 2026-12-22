export type GameId = 'rolikuran' | 'poker'

export type GameStatus = 'available' | 'coming-soon'

export interface GameCatalogItem {
  readonly id: GameId
  readonly name: string
  readonly description: string
  readonly meta: string
  readonly status: GameStatus
}

/** Daftar game yang tampil di menu utama. Tambahkan entri baru di sini. */
export const GAME_CATALOG: readonly GameCatalogItem[] = [
  {
    id: 'rolikuran',
    name: 'Rolikuran',
    description: 'Empat kartu, target 21, satu HP di tengah meja.',
    meta: 'Kejar 21 · 2–8 pemain',
    status: 'available',
  },
  {
    id: 'poker',
    name: 'Poker',
    description: 'Meja kartu klasik buat main bareng teman.',
    meta: 'Texas Hold’em · Online · 2–9 pemain',
    status: 'available',
  },
]

export function getGameCatalogItem(id: GameId): GameCatalogItem {
  const item = GAME_CATALOG.find((game) => game.id === id)
  if (item === undefined) {
    throw new Error(`Game tidak dikenal: ${id}`)
  }
  return item
}
