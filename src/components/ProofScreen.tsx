import { useEffect, useState } from 'react'
import type { Dispatch } from 'react'
import { PROOF_TIME_MS } from '../game/proof'
import type { GameAction } from '../game/reducer'
import type { Player, ProofState } from '../game/types'
import { fractionToString } from '../logic/fraction'
import { OPERATOR_SYMBOL, OPERATORS } from '../logic/solver'
import type { Operator } from '../logic/solver'
import { formatDelta, formatScore } from '../ui/format'
import PlayingCard from './PlayingCard'
import ProofCardView from './ProofCardView'

const OPERATOR_LABEL: Record<Operator, string> = {
  '+': 'Tambah',
  '-': 'Kurang',
  '*': 'Kali',
  '/': 'Bagi',
}

interface OnlineProofOptions {
  isMyTurn: boolean
  isHost: boolean
  clockOffsetMs: number
}

interface ProofScreenProps {
  proof: ProofState
  players: readonly Player[]
  unsolvable: boolean
  onSkipRound: () => void
  dispatch: Dispatch<GameAction>
  online?: OnlineProofOptions
}

export default function ProofScreen({
  proof,
  players,
  unsolvable,
  onSkipRound,
  dispatch,
  online,
}: ProofScreenProps) {
  const playerId = proof.queue[proof.index]
  const player = players.find((item) => item.id === playerId)
  const playerName = player?.name ?? 'Pemain'
  const playerScore = player?.score ?? 0

  const nextPlayer = proof.index + 1 < proof.queue.length ? proof.queue[proof.index + 1] : undefined
  const nextName = players.find((item) => item.id === nextPlayer)?.name
  const hasNext = nextPlayer !== undefined

  return (
    <section className="screen proof-screen">
      <div className="turn-head">
        <div className="turn-head__who">
          <p className="eyebrow">
            Pembuktian · Giliran {proof.index + 1} dari {proof.queue.length}
          </p>
          <h2>{playerName}</h2>
        </div>
        <div
          className="turn-total"
          aria-label={`Total poin ${playerName} saat ini ${playerScore}`}
        >
          <span>Total</span>
          <strong>{formatScore(playerScore)}</strong>
        </div>
      </div>

      {unsolvable ? (
        <div className="unsolvable-box" role="status">
          <div className="card-board" data-count={proof.initialCards.length}>
            {proof.initialCards.map((card) =>
              card.original !== undefined ? (
                <PlayingCard key={card.id} card={card.original} />
              ) : null,
            )}
          </div>
          <span className="unsolvable-box__tag">Tanpa solusi 21</span>
          <p>
            Kartu ronde ini tidak bisa menghasilkan 21 dengan + − × ÷. Ronde akan dilewati;
            semua pemain otomatis mendapat <strong>0 poin</strong>.
          </p>
          {online === undefined || online.isHost ? (
            <button
              type="button"
              className="btn btn--primary btn--block btn--large"
              onClick={onSkipRound}
            >
              Lewati Ronde (Semua 0)
            </button>
          ) : (
            <p className="waiting-note">Menunggu host melewati ronde…</p>
          )}
        </div>
      ) : (
        <>
          {proof.status === 'ready' && (
            <ProofReady
              proof={proof}
              playerName={playerName}
              dispatch={dispatch}
              online={online}
            />
          )}

          {proof.status === 'active' && (
            <ActiveProof
              key={`${proof.index}-${playerId ?? ''}`}
              proof={proof}
              playerName={playerName}
              dispatch={dispatch}
              online={online}
            />
          )}

          {(proof.status === 'correct' || proof.status === 'wrong') && (
            <ProofOutcome
              proof={proof}
              playerScore={playerScore}
              nextName={nextName}
              hasNext={hasNext}
              dispatch={dispatch}
              online={online}
            />
          )}
        </>
      )}
    </section>
  )
}

interface ProofPartProps {
  proof: ProofState
  playerName?: string
  dispatch: Dispatch<GameAction>
  online?: OnlineProofOptions
}

function ProofReady({ proof, playerName, dispatch, online }: ProofPartProps) {
  const canControl = online === undefined || online.isMyTurn
  return (
    <>
      <div className="card-board" data-count={proof.initialCards.length}>
        {proof.initialCards.map((card) =>
          card.original !== undefined ? (
            <PlayingCard key={card.id} card={card.original} />
          ) : null,
        )}
      </div>

      <div className="ready-box">
        {canControl ? (
          <>
            <p className="lede">
              Tekan <strong>Mulai</strong>, lalu susun empat kartu menjadi <strong>21</strong>{' '}
              dalam <strong>30 detik</strong>. Pakai + − × ÷; pecahan boleh.
            </p>
            <button
              type="button"
              className="btn btn--primary btn--block btn--large"
              onClick={() => dispatch({ type: 'START_PROOF', now: Date.now() })}
            >
              Mulai
            </button>
            <p className="hint hint--center">Pemain lain menunggu giliran.</p>
          </>
        ) : (
          <p className="waiting-note">
            Menunggu <strong>{playerName ?? 'pemain'}</strong> menekan Mulai…
          </p>
        )}
      </div>
    </>
  )
}

function ActiveProof({ proof, playerName, dispatch, online }: ProofPartProps) {
  const clockOffsetMs = online?.clockOffsetMs ?? 0
  const canControl = online === undefined || online.isMyTurn
  const [now, setNow] = useState(() => Date.now() + clockOffsetMs)
  const [confirmSurrender, setConfirmSurrender] = useState(false)

  useEffect(() => {
    const check = () => {
      const current = Date.now() + clockOffsetMs
      setNow(current)
      // Mode online: server Alarm yang menentukan TIMEOUT.
      if (online === undefined && proof.deadline !== null && current >= proof.deadline) {
        dispatch({ type: 'TIMEOUT', now: current })
      }
    }
    check()
    const interval = window.setInterval(check, 200)
    return () => window.clearInterval(interval)
  }, [clockOffsetMs, dispatch, online, proof.deadline])

  const remainingMs =
    proof.deadline === null ? 0 : Math.max(0, proof.deadline - now)
  const seconds = Math.ceil(remainingMs / 1000)
  const progress = Math.min(100, Math.max(0, (remainingMs / PROOF_TIME_MS) * 100))
  const urgent = seconds <= 10

  const locked = proof.cards.length < 2
  const selected = proof.cards.find((card) => card.id === proof.selectedCardId)
  const soleCard = proof.cards.length === 1 ? proof.cards[0] : undefined

  let guidance = 'Ketuk kartu pertama.'
  if (soleCard !== undefined) {
    guidance = `Hasilnya ${fractionToString(soleCard.value)}, bukan 21. Ulangi, Undo, atau menyerah.`
  } else if (selected !== undefined) {
    guidance =
      proof.pendingOp === null
        ? 'Pilih operator.'
        : 'Ketuk kartu kedua untuk menggabungkan.'
  }

  const lastMerged =
    proof.mergeSeq > 0
      ? proof.cards.find((card) => card.id === `lebur-${proof.mergeSeq - 1}`)
      : undefined

  const operatorDisabled = locked || selected === undefined
  const resetDisabled =
    proof.history.length === 0 && proof.selectedCardId === null && proof.pendingOp === null

  return (
    <>
      <div
        className={`timer ${urgent ? 'is-urgent' : ''}`}
        role="timer"
        aria-label={`Sisa waktu ${seconds} detik`}
      >
        <div className="timer__row">
          <span className="timer__label">Sisa waktu</span>
          <span className="timer__value">
            {seconds}
            <small>dtk</small>
          </span>
        </div>
        <div className="timer__bar" aria-hidden="true">
          <span style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="card-board" data-count={proof.cards.length}>
        {proof.cards.map((card) => (
          <ProofCardView
            key={card.id}
            card={card}
            selected={proof.selectedCardId === card.id}
            disabled={locked || !canControl}
            onClick={(cardId) => dispatch({ type: 'TAP_CARD', cardId })}
          />
        ))}
      </div>

      <p
        className={`proof-guidance ${proof.error !== null ? 'is-error' : ''}`}
        aria-live="polite"
      >
        {canControl
          ? (proof.error ?? guidance)
          : `Mode penonton · Menunggu ${playerName ?? 'pemain'} membuktikan…`}
      </p>

      {lastMerged !== undefined && (
        <p className="expr-preview">
          <span>Ekspresi</span>
          <span className="expr-preview__value">{lastMerged.expr}</span>
        </p>
      )}

      {canControl && (
        <>
          <div className="operator-row" role="group" aria-label="Pilih operator">
            {OPERATORS.map((operator) => (
              <button
                key={operator}
                type="button"
                className={`op-btn ${proof.pendingOp === operator ? 'is-active' : ''}`}
                onClick={() => dispatch({ type: 'SELECT_OPERATOR', operator })}
                disabled={operatorDisabled}
                aria-pressed={proof.pendingOp === operator}
                aria-label={OPERATOR_LABEL[operator]}
              >
                {OPERATOR_SYMBOL[operator]}
              </button>
            ))}
          </div>

          {confirmSurrender ? (
            <div className="confirm-box" role="group" aria-label="Konfirmasi menyerah">
              <p>
                Yakin menyerah? Poin ronde ini <strong>−1</strong>.
              </p>
              <div className="confirm-box__actions">
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => setConfirmSurrender(false)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  className="btn btn--danger-solid"
                  onClick={() => dispatch({ type: 'SURRENDER_PROOF' })}
                >
                  Ya, menyerah
                </button>
              </div>
            </div>
          ) : (
            <div className="control-row control-row--three">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => dispatch({ type: 'UNDO' })}
                disabled={proof.history.length === 0}
              >
                Undo
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => dispatch({ type: 'RESET_PROOF' })}
                disabled={resetDisabled}
              >
                Ulang
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => setConfirmSurrender(true)}
              >
                Menyerah
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}

interface ProofOutcomeProps {
  proof: ProofState
  playerScore: number
  nextName: string | undefined
  hasNext: boolean
  dispatch: Dispatch<GameAction>
  online?: OnlineProofOptions
}

function ProofOutcome({
  proof,
  playerScore,
  nextName,
  hasNext,
  dispatch,
  online,
}: ProofOutcomeProps) {
  const info = proof.result
  if (info === null) return null

  const correct = info.result === 'correct'
  const soleCard = proof.cards.length === 1 ? proof.cards[0] : undefined
  const finalExpr = correct && soleCard !== undefined ? soleCard.expr : null
  const deltaLabel = formatDelta(info.delta)

  let title = 'Menyerah'
  let note = 'Kamu berhenti sebelum kartu mencapai 21.'
  if (correct) {
    title = 'Tepat 21!'
    note = ''
  } else if (info.reason === 'timeout') {
    title = 'Waktu habis!'
    note = 'Waktu 30 detik habis sebelum kartu mencapai 21.'
  }

  return (
    <div
      className={`proof-outcome ${correct ? 'is-correct' : 'is-wrong'}`}
      role="status"
      aria-live="assertive"
    >
      <div className="stamp">{correct ? 'BENAR' : 'SALAH'}</div>
      <h3>{title}</h3>
      {finalExpr !== null && (
        <p className="outcome-equation">
          {finalExpr} <span>= 21</span>
        </p>
      )}
      {note !== '' && <p className="outcome-note">{note}</p>}

      <div className="outcome-points">
        <span className="outcome-points__delta">{deltaLabel} poin</span>
        <span className="outcome-points__total">
          Total {formatScore(playerScore)} poin
        </span>
      </div>

      {online === undefined || online.isHost ? (
        <>
          <button
            type="button"
            className="btn btn--primary btn--block btn--large"
            onClick={() => dispatch({ type: 'NEXT_PROVER' })}
          >
            Lanjut
          </button>
          <p className="hint hint--center">
            {hasNext
              ? `Berikutnya: ${nextName ?? 'pemain berikutnya'}`
              : 'Semua giliran selesai. Lanjut untuk melihat hasil ronde.'}
          </p>
        </>
      ) : (
        <p className="waiting-note">Menunggu host melanjutkan…</p>
      )}
    </div>
  )
}
