import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import type { PokerAction } from '../types'
import type { ClientPokerPlayer, ClientPokerState } from '../online/protocol'
import { formatPokerChips } from '../format'

interface PokerActionBarProps {
  game: ClientPokerState
  selfPlayer: ClientPokerPlayer | null
  isHost: boolean
  nowMs: number
  connected: boolean
  onAction: (action: PokerAction) => void
  onNextHand: () => void
}

export default function PokerActionBar({
  game,
  selfPlayer,
  isHost,
  nowMs,
  connected,
  onAction,
  onNextHand,
}: PokerActionBarProps) {
  const legal = game.legalActions
  const amountInputId = useId()
  const minTarget = legal.minBetOrRaiseTo ?? legal.maxBetOrRaiseTo
  const maxTarget = legal.maxBetOrRaiseTo
  const canOpenRaise =
    (legal.canBet || legal.canRaise) && minTarget > 0 && maxTarget >= minTarget
  const [panelOpen, setPanelOpen] = useState(false)
  const [amountText, setAmountText] = useState(() => String(minTarget))

  const turnRemaining =
    game.turnDeadline !== null
      ? Math.max(0, Math.ceil((game.turnDeadline - nowMs) / 1000))
      : null
  const autoNextRemaining =
    game.autoNextHandAt !== null
      ? Math.max(0, Math.ceil((game.autoNextHandAt - nowMs) / 1000))
      : null
  const actor = game.actorIndex >= 0 ? game.players[game.actorIndex] : undefined

  if (game.phase === 'showdown' || game.phase === 'hand_over') {
    return (
      <div className="poker-action-bar" role="region" aria-label="Kontrol hand">
        <div className="poker-action-bar__inner">
          <div className="poker-action-bar__meta poker-action-bar__meta--center">
            <span className="poker-action-bar__turn">
              {game.phase === 'showdown' ? 'Showdown selesai' : 'Hand selesai'}
            </span>
            {autoNextRemaining !== null && (
              <span className="poker-action-bar__timer" aria-hidden="true">
                {autoNextRemaining} dtk
              </span>
            )}
          </div>
          {isHost ? (
            <div className="poker-action-bar__buttons">
              <button
                type="button"
                className="poker-action-btn poker-action-btn--primary"
                disabled={!connected}
                onClick={onNextHand}
              >
                Hand Berikutnya
              </button>
            </div>
          ) : (
            <p className="poker-action-bar__hint poker-action-bar__hint--center">
              Hand berikutnya akan dimulai otomatis…
            </p>
          )}
        </div>
      </div>
    )
  }

  const timerPill =
    turnRemaining !== null && actor !== undefined ? (
      <span
        className={`poker-action-bar__timer ${turnRemaining <= 5 ? 'is-urgent' : ''}`}
        aria-hidden="true"
      >
        {turnRemaining} dtk
      </span>
    ) : null

  if (!legal.isTurn) {
    let message = 'Membuka kartu komunitas…'
    let hint = 'All-in — kartu komunitas dibuka bertahap.'
    if (selfPlayer === null || !selfPlayer.inHand) {
      message = 'Kamu tidak ikut hand ini.'
      hint = 'Tunggu hand berikutnya untuk ikut lagi.'
    } else if (selfPlayer.folded) {
      message = 'Kamu sudah fold.'
      hint = actor !== undefined ? `Menunggu giliran ${actor.name}…` : 'Tunggu hand selesai.'
    } else if (selfPlayer.allIn) {
      message = 'Kamu sudah all-in.'
      hint = 'Kartu komunitas dibuka bertahap sampai showdown.'
    } else if (actor !== undefined) {
      message = `Menunggu giliran ${actor.name}…`
      hint = 'Aksi taruhan muncul otomatis saat giliranmu.'
    }
    return (
      <div className="poker-action-bar" role="region" aria-label="Status giliran">
        <div className="poker-action-bar__inner">
          <div className="poker-action-bar__meta poker-action-bar__meta--center">
            <span className="poker-action-bar__turn">{message}</span>
            {timerPill}
          </div>
          <p className="poker-action-bar__hint poker-action-bar__hint--center">{hint}</p>
        </div>
      </div>
    )
  }

  const totalPot = game.players.reduce((sum, player) => sum + player.committed, 0)

  function clampTarget(value: number): number {
    if (!Number.isFinite(value)) return minTarget
    return Math.min(maxTarget, Math.max(minTarget, Math.round(value)))
  }

  const parsedAmount = amountText.trim() === '' ? Number.NaN : Number(amountText)
  const amountValid =
    Number.isInteger(parsedAmount) && parsedAmount >= minTarget && parsedAmount <= maxTarget
  const sliderValue = amountValid ? parsedAmount : minTarget
  const potAfterCall = totalPot + legal.toCall
  const halfPotTarget = clampTarget(game.currentBet + potAfterCall / 2)
  const potTarget = clampTarget(game.currentBet + potAfterCall)
  const callCost =
    selfPlayer !== null ? Math.min(legal.toCall, selfPlayer.chips) : legal.toCall
  const onlyAllInRoute = legal.isAllInOnly || minTarget === maxTarget

  function setTarget(value: number) {
    setAmountText(String(clampTarget(value)))
  }

  function normalizeAmountInput() {
    const parsed = amountText.trim() === '' ? Number.NaN : Number(amountText)
    if (!Number.isFinite(parsed)) {
      setAmountText(String(minTarget))
      return
    }
    setAmountText(String(clampTarget(parsed)))
  }

  function submitAggressive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!connected || !amountValid) return
    if (parsedAmount >= maxTarget) {
      onAction({ type: 'all_in' })
    } else if (legal.canBet) {
      onAction({ type: 'bet', amount: parsedAmount })
    } else {
      onAction({ type: 'raise', amount: parsedAmount })
    }
  }

  return (
    <div className="poker-action-bar" role="region" aria-label="Kontrol aksi taruhan">
      <div className="poker-action-bar__inner">
        {panelOpen && canOpenRaise ? (
          <form className="poker-raise-panel" onSubmit={submitAggressive} noValidate>
            <div className="poker-raise-panel__head">
              <span>{legal.canBet ? 'Pasang taruhan' : 'Naikkan taruhan'}</span>
              <span className="poker-raise-panel__limit">
                Min {formatPokerChips(minTarget)} · Max {formatPokerChips(maxTarget)}
              </span>
            </div>

            <input
              type="range"
              className="poker-slider"
              min={minTarget}
              max={maxTarget}
              step={1}
              value={sliderValue}
              disabled={!connected}
              aria-label="Geser nominal taruhan"
              onChange={(event) => setTarget(Number(event.target.value))}
            />

            <div className="poker-raise-panel__amount-row">
              <label className="poker-raise-panel__amount-label" htmlFor={amountInputId}>
                Nominal taruhan
              </label>
              <input
                id={amountInputId}
                className="poker-amount-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={amountText}
                disabled={!connected}
                aria-invalid={!amountValid ? true : undefined}
                onChange={(event) => {
                  setAmountText(event.target.value.replace(/\D/g, '').slice(0, 10))
                }}
                onBlur={normalizeAmountInput}
              />
            </div>

            <div className="poker-raise-panel__presets" role="group" aria-label="Preset nominal">
              <button
                type="button"
                className={`poker-preset-btn ${amountValid && parsedAmount === minTarget ? 'is-active' : ''}`}
                disabled={!connected}
                onClick={() => setTarget(minTarget)}
              >
                Min
              </button>
              <button
                type="button"
                className={`poker-preset-btn ${amountValid && parsedAmount === halfPotTarget ? 'is-active' : ''}`}
                disabled={!connected}
                onClick={() => setTarget(halfPotTarget)}
              >
                ½ Pot
              </button>
              <button
                type="button"
                className={`poker-preset-btn ${amountValid && parsedAmount === potTarget ? 'is-active' : ''}`}
                disabled={!connected}
                onClick={() => setTarget(potTarget)}
              >
                Pot
              </button>
              <button
                type="button"
                className={`poker-preset-btn ${amountValid && parsedAmount === maxTarget ? 'is-active' : ''}`}
                disabled={!connected}
                onClick={() => setTarget(maxTarget)}
              >
                All-In
              </button>
            </div>

            <div className="poker-raise-panel__actions">
              <button
                type="button"
                className="poker-action-btn poker-action-btn--fold"
                onClick={() => setPanelOpen(false)}
              >
                Batal
              </button>
              <button
                type="submit"
                className="poker-action-btn poker-action-btn--primary"
                disabled={!connected || !amountValid}
              >
                {legal.canBet ? 'Bet' : 'Raise'}{' '}
                {amountValid ? formatPokerChips(parsedAmount) : ''}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="poker-action-bar__meta">
              <span className="poker-action-bar__turn">Giliranmu</span>
              {timerPill}
              <span className="poker-action-bar__tocall">
                {legal.toCall > 0
                  ? callCost < legal.toCall
                    ? `Call semua sisa chip (${formatPokerChips(callCost)}) → all-in`
                    : `Perlu ${formatPokerChips(legal.toCall)} untuk call`
                  : 'Bisa check gratis'}
              </span>
            </div>
            <div className="poker-action-bar__buttons">
              <button
                type="button"
                className="poker-action-btn poker-action-btn--fold"
                disabled={!connected}
                onClick={() => onAction({ type: 'fold' })}
              >
                Fold
              </button>
              {legal.canCheck && (
                <button
                  type="button"
                  className="poker-action-btn poker-action-btn--call"
                  disabled={!connected}
                  onClick={() => onAction({ type: 'check' })}
                >
                  Check
                </button>
              )}
              {!legal.canCheck && legal.canCall && (
                <button
                  type="button"
                  className="poker-action-btn poker-action-btn--call"
                  disabled={!connected}
                  onClick={() => onAction({ type: 'call' })}
                >
                  <span>Call</span>
                  <span>{formatPokerChips(callCost)}</span>
                </button>
              )}
              {canOpenRaise &&
                (onlyAllInRoute ? (
                  <button
                    type="button"
                    className="poker-action-btn poker-action-btn--primary"
                    disabled={!connected}
                    onClick={() => onAction({ type: 'all_in' })}
                  >
                    All-In
                  </button>
                ) : (
                  <button
                    type="button"
                    className="poker-action-btn poker-action-btn--primary"
                    disabled={!connected}
                    onClick={() => {
                      setAmountText(String(minTarget))
                      setPanelOpen(true)
                    }}
                  >
                    {legal.canBet ? 'Bet' : 'Raise'}
                  </button>
                ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
