import { GAME_CATALOG } from '../games/catalog'
import type { GameId } from '../games/catalog'
import GameIcon from './GameIcon'

interface GameMenuScreenProps {
  onSelect: (gameId: GameId) => void
  resumeGameId?: GameId | null
}

export default function GameMenuScreen({ onSelect, resumeGameId = null }: GameMenuScreenProps) {
  return (
    <section className="menu-screen">
      <header className="menu-hero">
        <div className="hero__suits" aria-hidden="true">
          <span>♠</span>
          <span>♥</span>
          <span>♦</span>
          <span>♣</span>
        </div>
        <p className="eyebrow">Menu utama</p>
        <h1 className="menu-hero__title">
          Pilih <span>Game</span>
        </h1>
        <p className="menu-hero__tagline">
          Kumpulan game kartu untuk nongkrong bareng. Pilih ikonnya untuk mulai.
        </p>
      </header>

      <div className="game-grid">
        {GAME_CATALOG.map((game) => {
          const isComingSoon = game.status === 'coming-soon'
          const isResume = resumeGameId === game.id
          const statusLabel = isComingSoon ? 'Segera hadir' : isResume ? 'Lanjutkan' : 'Main sekarang'
          return (
            <button
              key={game.id}
              type="button"
              className={`game-tile game-tile--${game.id} ${isComingSoon ? 'is-coming-soon' : ''}`}
              onClick={() => onSelect(game.id)}
            >
              <span className="game-tile__icon">
                <GameIcon id={game.id} />
              </span>
              <span className="game-tile__name">{game.name}</span>
              <span className="game-tile__meta">{game.meta}</span>
              <span className="game-tile__status">{statusLabel}</span>
            </button>
          )
        })}
      </div>

      <p className="menu-footnote">Game baru akan muncul di menu ini.</p>
    </section>
  )
}
