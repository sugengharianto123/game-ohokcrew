import { useState } from 'react'
import type { Card } from '../logic/deck'
import type { Player } from '../game/types'
import PlayingCard from './PlayingCard'

interface ThinkingScreenProps {
  players: readonly Player[]
  cards: readonly Card[]
  pressOrder: readonly string[]
  unsolvable: boolean
  onPress: (playerId: string) => void
  onCancelPress: () => void
  onFinishThinking: () => void
  onSurrenderAll: () => void
  onSkipRound: () => void
}

export default function ThinkingScreen({
  players,
  cards,
  pressOrder,
  unsolvable,
  onPress,
  onCancelPress,
  onFinishThinking,
  onSurrenderAll,
  onSkipRound,
}: ThinkingScreenProps) {
  const [confirmAll, setConfirmAll] = useState(false)
  const playerName = (id: string) => players.find((player) => player.id === id)?.name ?? 'Pemain'
  const showConfirm = confirmAll && pressOrder.length === 0

  function handlePress(playerId: string) {
    setConfirmAll(false)
    onPress(playerId)
  }

  if (unsolvable) {
    return (
      <section className="screen thinking-screen">
        <div className="screen-head">
          <p className="eyebrow">Tahap mikir</p>
          <h2>Tidak ada solusi</h2>
          <p className="lede">
            Empat kartu di ronde ini tidak bisa menghasilkan <strong>21</strong> dengan + − ×
            ÷. Tidak perlu ada yang menekan.
          </p>
        </div>

        <div className="card-board" data-count={cards.length}>
          {cards.map((card) => (
            <PlayingCard key={card.id} card={card} />
          ))}
        </div>

        <div className="unsolvable-box" role="status">
          <span className="unsolvable-box__tag">Tanpa solusi 21</span>
          <p>
            Lewati ronde ini. Semua pemain otomatis mendapat <strong>0 poin</strong>, lalu
            lanjut ke hasil ronde.
          </p>
          <button
            type="button"
            className="btn btn--primary btn--block btn--large"
            onClick={onSkipRound}
          >
            Lewati Ronde (Semua 0)
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="screen thinking-screen">
      <div className="screen-head">
        <p className="eyebrow">Tahap mikir</p>
        <h2>Sudah ketemu 21?</h2>
        <p className="lede">
          Susun empat kartu ini jadi <strong>21</strong> dengan + − × ÷. Kalau sudah tahu,
          tekan namamu.
        </p>
      </div>

      <div className="card-board" data-count={cards.length}>
        {cards.map((card) => (
          <PlayingCard key={card.id} card={card} />
        ))}
      </div>

      <div className={`order-box ${pressOrder.length > 0 ? 'has-order' : ''}`} aria-live="polite">
        <p className="order-box__label">Urutan menekan</p>
        {pressOrder.length === 0 ? (
          <p className="order-box__empty">Belum ada yang menekan.</p>
        ) : (
          <ol className="order-list">
            {pressOrder.map((id, index) => (
              <li key={id} className="order-chip">
                <span className="order-chip__num">{index + 1}</span>
                <span>{playerName(id)}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="section-head">
        <h3>Tekan namamu</h3>
        <span className="counter">
          {pressOrder.length}/{players.length} sudah
        </span>
      </div>

      <div className="player-grid">
        {players.map((player) => {
          const orderIndex = pressOrder.indexOf(player.id)
          const pressed = orderIndex >= 0
          return (
            <button
              key={player.id}
              type="button"
              className={`player-btn ${pressed ? 'is-pressed' : ''}`}
              onClick={() => handlePress(player.id)}
              disabled={pressed}
              aria-label={
                pressed
                  ? `${player.name}, sudah menekan urutan ${orderIndex + 1}`
                  : `${player.name}, tekan kalau sudah tahu`
              }
            >
              <span className="player-btn__name">{player.name}</span>
              {pressed ? (
                <span className="player-btn__badge" aria-hidden="true">
                  #{orderIndex + 1}
                </span>
              ) : (
                <span className="player-btn__dot" aria-hidden="true" />
              )}
            </button>
          )
        })}
      </div>

      <div className="thinking-controls">
        {pressOrder.length === 0 ? (
          showConfirm ? (
            <div className="confirm-box" role="group" aria-label="Konfirmasi semua nyerah">
              <p>
                Semua pemain dapat <strong>0 poin</strong> dan ronde langsung selesai.
              </p>
              <div className="confirm-box__actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => setConfirmAll(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn--danger-solid"
                  onClick={() => {
                    setConfirmAll(false)
                    onSurrenderAll()
                  }}
                >
                  Ya, nyerah semua
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="btn btn--danger btn--block"
                onClick={() => setConfirmAll(true)}
              >
                Semua nyerah
              </button>
              <p className="hint hint--center">
                Belum ada yang menekan. Semua nyerah memberi 0 poin ke semua pemain.
              </p>
            </>
          )
        ) : (
          <>
            <div className="control-row control-row--think">
              <button type="button" className="btn btn--ghost" onClick={onCancelPress}>
                Batal
              </button>
              <button type="button" className="btn btn--primary" onClick={onFinishThinking}>
                Sudahi mikir
              </button>
            </div>
            <p className="hint hint--center">
              “Batal” untuk salah pencet. “Sudahi mikir” memulai pembuktian dari yang
              terakhir menekan.
            </p>
          </>
        )}
      </div>
    </section>
  )
}
