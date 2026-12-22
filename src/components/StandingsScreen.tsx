import type { Player } from '../game/types'
import { rankPlayers } from '../logic/score'
import { formatScore } from '../ui/format'

interface StandingsScreenProps {
  players: readonly Player[]
  onPlayAgain: () => void
  onNewPlayers: () => void
  online?: {
    isHost: boolean
    onLeaveRoom: () => void
  }
}

function joinNames(names: readonly string[]): string {
  if (names.length === 0) return 'Pemain'
  if (names.length === 1) return names[0] as string
  if (names.length === 2) return `${names[0]} & ${names[1]}`
  return `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`
}

export default function StandingsScreen({
  players,
  onPlayAgain,
  onNewPlayers,
  online,
}: StandingsScreenProps) {
  const ranked = rankPlayers(players)
  const topScore = ranked[0]?.player.score ?? 0
  const lowestScore = ranked[ranked.length - 1]?.player.score ?? 0
  const champions = ranked
    .filter((entry) => entry.rank === 1)
    .map((entry) => entry.player.name)
  const allTied = ranked.every((entry) => entry.rank === 1)

  return (
    <section className="screen standings-screen">
      <div className="standings-hero">
        <p className="eyebrow">Leaderboard · Klasemen akhir</p>
        <div className="trophy" aria-hidden="true">
          ♛
        </div>
        <h2>{champions.length > 1 ? 'Juara bersama' : 'Juara'}</h2>
        <p className="champion-names">{joinNames(champions)}</p>
        <p className="champion-score">
          <strong>{formatScore(topScore)}</strong> poin
        </p>
      </div>

      <ol className="standings-list" aria-label="Leaderboard pemain">
        {ranked.map(({ player, rank }) => {
          const isChampion = rank === 1
          const isLoser = !isChampion && !allTied && player.score === lowestScore
          const rankClass =
            rank === 1
              ? 'is-gold'
              : rank === 2
                ? 'is-silver'
                : rank === 3
                  ? 'is-bronze'
                  : ''
          return (
            <li
              key={player.id}
              className={`standing-row ${isChampion ? 'is-champion' : ''} ${isLoser ? 'is-loser' : ''}`}
            >
              <span className={`standing-row__rank ${rankClass}`}>
                <span aria-hidden="true">{rank}</span>
                <span className="sr-only">Peringkat {rank}</span>
              </span>
              <div className="standing-row__who">
                <span className="standing-row__name">{player.name}</span>
                <span className="standing-row__tags">
                  {isChampion && <span className="tag tag--gold">Juara</span>}
                  {isLoser && <span className="tag tag--muted">Kalah</span>}
                </span>
              </div>
              <span className="standing-row__score">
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

      <div className="standings-actions">
        {online === undefined || online.isHost ? (
          <>
            <button
              type="button"
              className="btn btn--primary btn--block btn--large"
              onClick={onPlayAgain}
            >
              Main Lagi
            </button>
            <p className="hint hint--center">
              Main Lagi mengocok ulang 52 kartu dan mengembalikan semua poin ke 0. Nama tetap.
            </p>
            <button type="button" className="btn btn--ghost btn--block" onClick={onNewPlayers}>
              {online !== undefined ? 'Kembali ke Lobi' : 'Ganti Pemain'}
            </button>
          </>
        ) : (
          <p className="waiting-note">Menunggu host memulai ulang atau kembali ke lobi…</p>
        )}
        {online !== undefined && (
          <button
            type="button"
            className="btn btn--ghost btn--block online-leave-btn"
            onClick={online.onLeaveRoom}
          >
            Keluar Room
          </button>
        )}
      </div>
    </section>
  )
}
