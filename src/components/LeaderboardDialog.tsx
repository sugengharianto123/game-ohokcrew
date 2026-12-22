import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { Phase, Player, RoundOutcome } from '../game/types'
import { ROUNDS_PER_GAME } from '../logic/deck'
import { rankPlayers } from '../logic/score'
import { formatDelta, formatScore } from '../ui/format'

interface LeaderboardDialogProps {
  phase: Phase
  players: readonly Player[]
  outcomes: readonly RoundOutcome[]
  roundIndex: number
  onClose: () => void
}

/**
 * Leaderboard langsung (papan peringkat sementara) yang bisa dibuka kapan saja
 * dari header, tanpa menghentikan permainan.
 */
export default function LeaderboardDialog({
  phase,
  players,
  outcomes,
  roundIndex,
  onClose,
}: LeaderboardDialogProps) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const ranked = rankPlayers(players)
  const lowestScore = ranked[ranked.length - 1]?.player.score ?? 0
  const allTied = ranked.every((entry) => entry.rank === 1)
  const isFinal = phase === 'standings'

  const roundDelta = new Map<string, number>()
  for (const outcome of outcomes) {
    roundDelta.set(outcome.playerId, (roundDelta.get(outcome.playerId) ?? 0) + outcome.delta)
  }

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
      previousFocus?.focus()
    }
  }, [onClose])

  return createPortal(
    <div
      className="leaderboard-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="leaderboard-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="leaderboard-sheet__head">
          <div>
            <p className="eyebrow">
              {isFinal ? 'Klasemen akhir' : `Ronde ${roundIndex + 1} dari ${ROUNDS_PER_GAME}`}
            </p>
            <h2 id={titleId}>Leaderboard</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn leaderboard-sheet__close"
            onClick={onClose}
            aria-label="Tutup leaderboard"
          >
            ×
          </button>
        </div>

        <p className="leaderboard-sheet__note">
          {isFinal
            ? 'Peringkat akhir semua pemain.'
            : 'Peringkat sementara. Poin diperbarui setiap ronde selesai.'}
        </p>

        <ol className="standings-list leaderboard-list" aria-label="Peringkat pemain">
          {ranked.map(({ player, rank }) => {
            const isLeader = rank === 1
            const isLoser = !isLeader && !allTied && player.score === lowestScore
            const rankClass =
              rank === 1
                ? 'is-gold'
                : rank === 2
                  ? 'is-silver'
                  : rank === 3
                    ? 'is-bronze'
                    : ''
            const hasRoundDelta = roundDelta.has(player.id)
            const delta = roundDelta.get(player.id) ?? 0

            return (
              <li
                key={player.id}
                className={`standing-row ${isLeader ? 'is-champion' : ''} ${isLoser ? 'is-loser' : ''}`}
              >
                <span className={`standing-row__rank ${rankClass}`}>
                  <span aria-hidden="true">{rank}</span>
                  <span className="sr-only">Peringkat {rank}</span>
                </span>
                <div className="standing-row__who">
                  <span className="standing-row__name">{player.name}</span>
                  <span className="standing-row__tags">
                    {isLeader && (
                      <span className="tag tag--gold">{isFinal ? 'Juara' : 'Memimpin'}</span>
                    )}
                    {isFinal && isLoser && <span className="tag tag--muted">Kalah</span>}
                    {!isFinal && hasRoundDelta && (
                      <span className="tag tag--muted">Ronde ini {formatDelta(delta)}</span>
                    )}
                  </span>
                </div>
                <span className="standing-row__score">
                  <span className="sr-only">Total </span>
                  {formatScore(player.score)}
                  <small>poin</small>
                </span>
              </li>
            )
          })}
        </ol>

        <p className="points-note">
          Benar: jumlah pemain − urutan menekan · Salah: −1 · Tidak menekan: 0. Poin sama
          berarti peringkat sama.
        </p>

        <button type="button" className="btn btn--primary btn--block btn--large" onClick={onClose}>
          Tutup
        </button>
      </div>
    </div>,
    document.body,
  )
}
