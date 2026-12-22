import { MIN_POKER_ROOM_PLAYERS } from '../online/protocol'
import type { PokerRoomSnapshot } from '../online/protocol'
import type { PokerOnlineStatus } from '../online/usePokerRoom'
import { formatPokerChips } from '../format'

interface PokerGameOverScreenProps {
  snapshot: PokerRoomSnapshot
  selfMemberId: string | null
  isHost: boolean
  status: PokerOnlineStatus
  onPlayAgain: () => void
  onBackToLobby: () => void
  onLeave: () => void
}

export default function PokerGameOverScreen({
  snapshot,
  selfMemberId,
  isHost,
  status,
  onPlayAgain,
  onBackToLobby,
  onLeave,
}: PokerGameOverScreenProps) {
  const game = snapshot.game
  const rankedPlayers = game.players
    .map((player, seatIndex) => ({ player, seatIndex }))
    .sort((a, b) => b.player.chips - a.player.chips || a.seatIndex - b.seatIndex)
  const winner = rankedPlayers[0]?.player ?? null
  const winnerHand = game.handResult?.hands.find((hand) => hand.playerId === winner?.id) ?? null
  const connected = status === 'connected'
  const enoughPlayers = snapshot.members.length >= MIN_POKER_ROOM_PLAYERS

  return (
    <section className="screen poker-gameover">
      <div className="poker-gameover__head">
        <p className="eyebrow">Poker · Meja {snapshot.roomCode}</p>
        <h1>Permainan Selesai</h1>
      </div>

      {status === 'reconnecting' && (
        <p className="poker-reconnect-banner" role="status">
          Menyambungkan ulang ke server…
        </p>
      )}

      {winner !== null && (
        <div className="poker-winner-card">
          <div className="poker-winner-card__trophy" aria-hidden="true">
            ♛
          </div>
          <p className="eyebrow">Juara Meja</p>
          <h2 className="poker-winner-card__name">{winner.name}</h2>
          <p className="poker-winner-card__chips">{formatPokerChips(winner.chips)} chip</p>
          {winnerHand !== null && (
            <p className="poker-winner-card__hand">Kartu terakhir: {winnerHand.label}</p>
          )}
          {winner.id === selfMemberId && (
            <span className="tag tag--gold poker-winner-card__self">Kamu juaranya!</span>
          )}
        </div>
      )}

      <div className="panel poker-gameover__panel">
        <div className="panel__head">
          <h2>Klasemen Akhir</h2>
          <span className="counter">{game.players.length} pemain</span>
        </div>
        <ol className="poker-standings" aria-label="Klasemen akhir chip">
          {rankedPlayers.map(({ player }, index) => {
            const isSelf = player.id === selfMemberId
            const isWinner = index === 0
            return (
              <li
                key={player.id}
                className={`poker-standings__row ${isWinner ? 'is-winner' : ''} ${isSelf ? 'is-self' : ''}`}
              >
                <span className="poker-standings__rank" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="poker-standings__name">
                  <span>{player.name}</span>
                  {isSelf && <span className="tag tag--muted">Kamu</span>}
                </span>
                <span className="poker-standings__chips">
                  {formatPokerChips(player.chips)}
                </span>
              </li>
            )
          })}
        </ol>

        <div className="poker-gameover__actions">
          {isHost ? (
            <>
              <button
                type="button"
                className="btn btn--primary btn--block btn--large"
                onClick={onPlayAgain}
                disabled={!connected || !enoughPlayers}
              >
                Main Lagi (Bagi Rata Ulang)
              </button>
              {!enoughPlayers && (
                <p className="poker-field__hint">
                  Butuh minimal {MIN_POKER_ROOM_PLAYERS} pemain untuk main lagi. Kembali ke lobi
                  untuk mengundang teman.
                </p>
              )}
              <button
                type="button"
                className="btn btn--gold btn--block"
                onClick={onBackToLobby}
                disabled={!connected}
              >
                Kembali ke Lobi
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--block"
                onClick={onLeave}
              >
                Keluar
              </button>
            </>
          ) : (
            <>
              <p className="poker-waiting">
                Menunggu host memilih Main Lagi atau Kembali ke Lobi…
              </p>
              <button
                type="button"
                className="btn btn--ghost btn--block"
                onClick={onLeave}
              >
                Keluar
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
