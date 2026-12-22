import type { Phase } from '../game/types'
import { CARDS_PER_ROUND, ROUNDS_PER_GAME } from '../logic/deck'

interface GameHeaderProps {
  phase: Phase
  roundIndex: number
  onOpenLeaderboard: () => void
  roomBadge?: {
    roomCode: string
    onlineCount: number
    onLeave: () => void
  }
}

export default function GameHeader({
  phase,
  roundIndex,
  onOpenLeaderboard,
  roomBadge,
}: GameHeaderProps) {
  const totalRounds = ROUNDS_PER_GAME
  const remainingCards = Math.max(0, (totalRounds - (roundIndex + 1)) * CARDS_PER_ROUND)

  return (
    <header className="game-header">
      <div className="game-header__top">
        <div className="brand" aria-label="Kejar 21">
          <span className="brand__suits" aria-hidden="true">
            <span>♠</span>
            <span>♥</span>
            <span>♦</span>
            <span>♣</span>
          </span>
          <span className="brand__title">
            Kejar <b>21</b>
          </span>
        </div>

        {phase === 'standings' ? (
          <span className="meta-pill meta-pill--gold">Selesai</span>
        ) : (
          <button
            type="button"
            className="btn btn--gold btn--compact leaderboard-btn"
            onClick={onOpenLeaderboard}
            aria-haspopup="dialog"
          >
            <span className="leaderboard-btn__icon" aria-hidden="true">
              ♛
            </span>
            Leaderboard
          </button>
        )}
      </div>

      {phase !== 'standings' && (
        <>
          <div className="game-header__meta">
            <span className="meta-pill">
              Ronde {roundIndex + 1}/{totalRounds}
            </span>
            {roomBadge !== undefined ? (
              <span className="room-header-badge">
                <span className="meta-pill meta-pill--room">
                  {roomBadge.roomCode} · {roomBadge.onlineCount} online
                </span>
                <button
                  type="button"
                  className="btn btn--ghost btn--compact room-leave-mini"
                  onClick={roomBadge.onLeave}
                >
                  Keluar
                </button>
              </span>
            ) : (
              <span className="meta-deck">Sisa kartu: {remainingCards}</span>
            )}
          </div>
          <div className="round-pips" aria-hidden="true">
            {Array.from({ length: totalRounds }, (_, index) => (
              <span
                key={index}
                className={
                  index < roundIndex ? 'is-done' : index === roundIndex ? 'is-current' : ''
                }
              />
            ))}
          </div>
        </>
      )}
    </header>
  )
}
