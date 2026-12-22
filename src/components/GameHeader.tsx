import { useState } from 'react'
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
    onBackToLobby?: () => void
  }
}

export default function GameHeader({
  phase,
  roundIndex,
  onOpenLeaderboard,
  roomBadge,
}: GameHeaderProps) {
  const [confirmLobby, setConfirmLobby] = useState(false)
  const totalRounds = ROUNDS_PER_GAME
  const remainingCards = Math.max(0, (totalRounds - (roundIndex + 1)) * CARDS_PER_ROUND)

  return (
    <header className="game-header">
      <div className="game-header__top">
        <div className="brand" aria-label="Rolikuran">
          <span className="brand__suits" aria-hidden="true">
            <span>♠</span>
            <span>♥</span>
            <span>♦</span>
            <span>♣</span>
          </span>
          <span className="brand__title">
            Roli<b>kuran</b>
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
                {roomBadge.onBackToLobby !== undefined && (
                  <button
                    type="button"
                    className="btn btn--danger btn--compact room-leave-mini"
                    onClick={() => setConfirmLobby((prev) => !prev)}
                  >
                    Akhiri
                  </button>
                )}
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
          {confirmLobby && roomBadge?.onBackToLobby !== undefined && (
            <div className="confirm-box room-end-confirm" role="group" aria-label="Konfirmasi akhiri game">
              <p>Akhiri game sekarang dan kembalikan semua pemain ke lobi room?</p>
              <div className="confirm-box__actions">
                <button
                  type="button"
                  className="btn btn--ghost btn--compact"
                  onClick={() => setConfirmLobby(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn--danger-solid btn--compact"
                  onClick={() => {
                    setConfirmLobby(false)
                    roomBadge.onBackToLobby?.()
                  }}
                >
                  Ya, ke lobi
                </button>
              </div>
            </div>
          )}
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
