import { describe, expect, it } from 'vitest'
import { GAME_CATALOG, getGameCatalogItem } from './catalog'

describe('katalog game', () => {
  it('memiliki id unik dan data wajib yang terisi', () => {
    const ids = GAME_CATALOG.map((game) => game.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const game of GAME_CATALOG) {
      expect(game.id.length).toBeGreaterThan(0)
      expect(game.name.length).toBeGreaterThan(0)
      expect(game.description.length).toBeGreaterThan(0)
      expect(game.meta.length).toBeGreaterThan(0)
    }
  })

  it('memuat Rolikuran sebagai game siap main dan Poker sebagai game berikutnya', () => {
    expect(getGameCatalogItem('rolikuran').name).toBe('Rolikuran')
    expect(getGameCatalogItem('rolikuran').status).toBe('available')
    expect(getGameCatalogItem('poker').name).toBe('Poker')
  })
})
