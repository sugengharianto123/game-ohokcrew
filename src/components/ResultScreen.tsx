import { formatDelta, formatScore } from '../ui/format'
import type { Player, RoundResult } from '../game/types'
import PlayingCard from './PlayingCard'

interface ResultScreenProps {
  result: RoundResult
  players: readonly Player[]
  totalRounds: number
  onNext: () => void
  online?: {
    isHost: boolean
  }
}

export default function ResultScreen({
  result,
  players,
  totalRounds,
  onNext,
  online,
}: ResultScreenProps) {
  const playerById = new Map(players.map((player) => [player.id, player]))
  const isLastRound = result.roundNumber >= totalRounds

  return (
    <section className="screen result-screen">
      <div className="screen-head">
        <p className="eyebrow">Ronde {result.roundNumber} selesai</p>
        <h2>Hasil Ronde {result.roundNumber}</h2>
      </div>

      <div
        className="card-board card-board--result"
        data-count={result.cards.length}
        role="group"
        aria-label="Empat kartu ronde ini"
      >
        {result.cards.map((card) => (
          <PlayingCard key={card.id} card={card} />
        ))}
      </div>

      <div className={`solution-box ${result.solution === null ? 'solution-box--empty' : ''}`}>
        <p className="solution-box__label">Contoh solusi</p>
        {result.solution !== null ? (
          <p className="solution-box__formula">
            {result.solution} <span>= 21</span>
          </p>
        ) : (
          <>
            <p className="solution-box__none">Tidak ada solusi</p>
            <p className="solution-box__hint">
              Empat kartu ini tidak bisa menghasilkan 21 dengan + − × ÷.
            </p>
          </>
        )}
      </div>

      <div className="section-head">
        <h3>Poin ronde ini</h3>
        <span className="counter">Total di kanan</span>
      </div>

      <ul className="outcome-list">
        {result.outcomes.map((outcome) => {
          const player = playerById.get(outcome.playerId)
          const name = player?.name ?? 'Pemain'
          const total = player?.score ?? 0
          const skippedRound = outcome.result === 'skipped' && result.solution === null
          const statusLabel =
            outcome.result === 'correct'
              ? 'Benar'
              : outcome.result === 'wrong'
                ? 'Salah'
                : skippedRound
                  ? 'Dilewati'
                  : 'Tidak menekan'
          const deltaLabel = formatDelta(outcome.delta)
          const meta =
            outcome.pressOrder !== null
              ? `Menekan ke-${outcome.pressOrder}`
              : skippedRound
                ? 'Ronde tanpa solusi'
                : 'Tidak ikut membuktikan'

          return (
            <li
              key={outcome.playerId}
              className={`outcome-row outcome-row--${outcome.result}`}
            >
              <div className="outcome-row__who">
                <span className="avatar" aria-hidden="true">
                  {name.trim().charAt(0).toUpperCase()}
                </span>
                <div className="outcome-row__text">
                  <p className="outcome-row__name">
                    {name} <span className="status-tag">{statusLabel}</span>
                  </p>
                  <p className="outcome-row__meta">{meta}</p>
                </div>
              </div>
              <div className="outcome-row__score">
                <span className="outcome-row__delta">{deltaLabel}</span>
                <span className="outcome-row__total">Total {formatScore(total)}</span>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="next-box">
        {online === undefined || online.isHost ? (
          <>
            <button
              type="button"
              className="btn btn--primary btn--block btn--large"
              onClick={onNext}
            >
              Lanjut
            </button>
            <p className="hint hint--center">
              {isLastRound
                ? 'Lanjut untuk melihat klasemen akhir.'
                : `Ronde ${result.roundNumber + 1} baru dimulai setelah kamu menekan Lanjut.`}
            </p>
          </>
        ) : (
          <p className="waiting-note">
            {isLastRound
              ? 'Menunggu host membuka klasemen akhir…'
              : `Menunggu host memulai ronde ${result.roundNumber + 1}…`}
          </p>
        )}
      </div>
    </section>
  )
}
