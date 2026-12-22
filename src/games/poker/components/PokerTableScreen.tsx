import { useCallback, useEffect, useMemo, useState } from 'react'
import { evaluate7Cards } from '../logic/evaluator'
import { buildSidePots } from '../logic/pots'
import type { ClientPokerPlayer, PokerRoomSnapshot } from '../online/protocol'
import type { PokerOnlineStatus } from '../online/usePokerRoom'
import { isBettingPhase } from '../types'
import type { PokerAction } from '../types'
import { formatPokerChips } from '../format'
import PokerActionBar from './PokerActionBar'
import PokerCard from './PokerCard'
import PokerHandRanksDialog from './PokerHandRanksDialog'

interface PokerTableScreenProps {
  snapshot: PokerRoomSnapshot
  selfMemberId: string | null
  isHost: boolean
  status: PokerOnlineStatus
  clockOffsetMs: number
  onAction: (action: PokerAction) => void
  onNextHand: () => void
  onBackToLobby: () => void
  onLeave: () => void
}

interface SeatPosition {
  readonly left: number
  readonly top: number
}

/**
 * Posisi kursi relatif terhadap pemain sendiri (kursi 0 = bawah tengah).
 * Urutan searah jarum jam dari bawah ke kiri, atas, lalu kanan.
 */
const SEAT_LAYOUTS: Record<number, readonly SeatPosition[]> = {
  2: [
    { left: 50, top: 90 },
    { left: 50, top: 16 },
  ],
  3: [
    { left: 50, top: 90 },
    { left: 12, top: 34 },
    { left: 88, top: 34 },
  ],
  4: [
    { left: 50, top: 90 },
    { left: 12, top: 50 },
    { left: 50, top: 16 },
    { left: 88, top: 50 },
  ],
  5: [
    { left: 50, top: 90 },
    { left: 12, top: 58 },
    { left: 27, top: 19 },
    { left: 73, top: 19 },
    { left: 88, top: 58 },
  ],
  6: [
    { left: 50, top: 90 },
    { left: 12, top: 62 },
    { left: 16, top: 28 },
    { left: 50, top: 14 },
    { left: 84, top: 28 },
    { left: 88, top: 62 },
  ],
  7: [
    { left: 50, top: 90 },
    { left: 12, top: 64 },
    { left: 15, top: 34 },
    { left: 37, top: 15 },
    { left: 63, top: 15 },
    { left: 85, top: 34 },
    { left: 88, top: 64 },
  ],
  8: [
    { left: 50, top: 90 },
    { left: 12, top: 70 },
    { left: 11, top: 48 },
    { left: 16, top: 25 },
    { left: 50, top: 14 },
    { left: 84, top: 25 },
    { left: 89, top: 48 },
    { left: 88, top: 70 },
  ],
  9: [
    { left: 50, top: 90 },
    { left: 12, top: 71 },
    { left: 11, top: 48 },
    { left: 15, top: 25 },
    { left: 38, top: 14 },
    { left: 62, top: 14 },
    { left: 85, top: 25 },
    { left: 89, top: 48 },
    { left: 88, top: 71 },
  ],
}

function getSeatLayout(playerCount: number): readonly SeatPosition[] {
  return SEAT_LAYOUTS[playerCount] ?? SEAT_LAYOUTS[9] ?? [{ left: 50, top: 50 }]
}

function nextInHandSeat(players: readonly ClientPokerPlayer[], fromIndex: number): number {
  const count = players.length
  for (let offset = 1; offset <= count; offset += 1) {
    const index = (fromIndex + offset) % count
    const candidate = players[index]
    if (candidate !== undefined && candidate.inHand) return index
  }
  return -1
}

export default function PokerTableScreen({
  snapshot,
  selfMemberId,
  isHost,
  status,
  clockOffsetMs,
  onAction,
  onNextHand,
  onBackToLobby,
  onLeave,
}: PokerTableScreenProps) {
  const game = snapshot.game
  const [tick, setTick] = useState(() => Date.now())
  const [guideOpen, setGuideOpen] = useState(false)
  const [confirmEnd, setConfirmEnd] = useState(false)

  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [])

  const closeGuide = useCallback(() => setGuideOpen(false), [])

  const nowMs = tick + clockOffsetMs
  const connected = status === 'connected'
  const handResult = game.handResult
  const turnRemaining =
    game.turnDeadline === null
      ? null
      : Math.max(0, Math.ceil((game.turnDeadline - nowMs) / 1000))

  const connectedById = useMemo(() => {
    const map = new Map<string, boolean>()
    for (const member of snapshot.members) {
      map.set(member.memberId, member.connected)
    }
    return map
  }, [snapshot.members])

  const livePots = useMemo(() => {
    if (handResult !== null) return []
    return buildSidePots(
      game.players.map((player) => ({
        playerId: player.id,
        committed: player.committed,
        folded: player.folded || !player.inHand,
      })),
    )
  }, [game.players, handResult])

  const displayPots =
    handResult !== null
      ? handResult.pots.map((pot) => pot.amount)
      : livePots.map((pot) => pot.amount)
  const totalPot =
    handResult !== null
      ? handResult.totalPot
      : game.players.reduce((sum, player) => sum + player.committed, 0)

  const payoutByPlayer = useMemo(() => {
    const map = new Map<string, number>()
    if (handResult === null) return map
    for (const payout of handResult.payouts) {
      map.set(payout.playerId, (map.get(payout.playerId) ?? 0) + payout.amount)
    }
    return map
  }, [handResult])

  const hero =
    selfMemberId === null
      ? null
      : (game.players.find((player) => player.id === selfMemberId) ?? null)
  const heroCards = hero?.holeCards ?? []
  const heroHasCards = hero !== null && heroCards.length === 2
  const isHeroWinner = hero !== null && handResult?.winnerIds.includes(hero.id) === true

  let heroMainText: string
  if (hero === null) {
    heroMainText = 'Menonton meja'
  } else if (!hero.inHand) {
    heroMainText = 'Tidak ikut hand ini'
  } else if (hero.folded) {
    heroMainText = 'Kamu sudah fold'
  } else if (handResult !== null) {
    if (handResult.reason === 'fold' && handResult.winnerIds.includes(hero.id)) {
      heroMainText = 'Menang tanpa showdown'
    } else {
      const resultHand = handResult.hands.find((item) => item.playerId === hero.id)
      heroMainText =
        resultHand?.label ??
        (handResult.winnerIds.includes(hero.id) ? 'Menang!' : 'Hand selesai')
    }
  } else if (heroHasCards && game.communityCards.length >= 3) {
    heroMainText = evaluate7Cards([...heroCards, ...game.communityCards]).label
  } else if (hero.allIn) {
    heroMainText = 'All-In — menunggu kartu'
  } else if (game.phase === 'preflop' && heroHasCards) {
    heroMainText = 'Menunggu flop'
  } else {
    heroMainText = heroHasCards ? 'Kartu hole' : 'Menunggu giliran'
  }

  let resultTitle = ''
  let resultSub = ''
  let resultIcon = '★'
  if (handResult !== null) {
    const playerName = (id: string): string =>
      game.players.find((player) => player.id === id)?.name ?? 'Pemain'
    const winnerNames = handResult.winnerIds.map(playerName).join(', ')
    if (handResult.reason === 'fold') {
      resultIcon = '✓'
      resultTitle = winnerNames.length > 0 ? `${winnerNames} menang` : 'Hand selesai'
      resultSub = `Tanpa showdown · ${formatPokerChips(handResult.totalPot)} chip`
    } else {
      const details = handResult.winnerIds
        .map((id) => {
          const hand = handResult.hands.find((item) => item.playerId === id)
          return hand === undefined ? playerName(id) : `${playerName(id)} (${hand.label})`
        })
        .join(' · ')
      resultTitle = 'Showdown selesai'
      resultSub = `${details} · ${formatPokerChips(handResult.totalPot)} chip`
    }
  }

  const inHandCount = game.players.filter((player) => player.inHand).length
  const dealerIndex = game.dealerIndex
  let smallBlindIndex = -1
  let bigBlindIndex = -1
  if (inHandCount === 2 && game.players[dealerIndex]?.inHand === true) {
    smallBlindIndex = dealerIndex
    bigBlindIndex = nextInHandSeat(game.players, dealerIndex)
  } else if (inHandCount >= 3 && game.players[dealerIndex]?.inHand === true) {
    smallBlindIndex = nextInHandSeat(game.players, dealerIndex)
    if (smallBlindIndex >= 0) {
      bigBlindIndex = nextInHandSeat(game.players, smallBlindIndex)
    }
  }

  const rawSeats = game.players.map((player, seatIndex) => ({ player, seatIndex }))
  const selfSeatIndex =
    selfMemberId === null
      ? -1
      : game.players.findIndex((player) => player.id === selfMemberId)
  const orderedSeats =
    selfSeatIndex > 0
      ? [...rawSeats.slice(selfSeatIndex), ...rawSeats.slice(0, selfSeatIndex)]
      : rawSeats
  const seatLayout = getSeatLayout(game.players.length)

  return (
    <section className="poker-table-screen">
      <header className="poker-header">
        <div className="poker-header__top">
          <div className="brand">
            <span className="brand__suits" aria-hidden="true">
              <span>♠</span>
              <span>♥</span>
              <span>♦</span>
              <span>♣</span>
            </span>
            <span className="brand__title">
              Po<b>ker</b>
            </span>
          </div>
          <span
            className="meta-pill meta-pill--room"
            aria-label={`Kode meja ${snapshot.roomCode}`}
          >
            {snapshot.roomCode}
          </span>
        </div>

        <div className="poker-header__meta">
          <div className="poker-header__pills">
            <span className="meta-pill meta-pill--gold">Hand #{game.handNumber}</span>
            <span className="meta-pill">
              Blind {formatPokerChips(game.smallBlind)}/{formatPokerChips(game.bigBlind)}
            </span>
          </div>
          <div className="poker-header__actions">
            <button
              type="button"
              className="btn btn--gold poker-mini-btn"
              onClick={() => setGuideOpen(true)}
              aria-haspopup="dialog"
            >
              Panduan
            </button>
            {isHost && (
              <button
                type="button"
                className="btn btn--danger poker-mini-btn"
                onClick={() => setConfirmEnd((prev) => !prev)}
                disabled={!connected}
              >
                Akhiri
              </button>
            )}
            <button
              type="button"
              className="btn btn--ghost poker-mini-btn"
              onClick={onLeave}
            >
              Keluar
            </button>
          </div>
        </div>

        {status === 'reconnecting' && (
          <p className="poker-reconnect-banner" role="status">
            Menyambungkan ulang ke server…
          </p>
        )}

        {confirmEnd && isHost && (
          <div
            className="confirm-box room-end-confirm"
            role="group"
            aria-label="Konfirmasi akhiri meja"
          >
            <p>Akhiri meja sekarang dan kembalikan semua pemain ke lobi?</p>
            <div className="confirm-box__actions">
              <button
                type="button"
                className="btn btn--ghost btn--compact"
                onClick={() => setConfirmEnd(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn--danger-solid btn--compact"
                disabled={!connected}
                onClick={() => {
                  setConfirmEnd(false)
                  onBackToLobby()
                }}
              >
                Ya, ke lobi
              </button>
            </div>
          </div>
        )}
      </header>

      <div className="poker-table-stage" role="group" aria-label="Meja poker">
        <div className="poker-felt">
          <div className="poker-felt__center">
            <div
              className="poker-pot"
              aria-label={`Total pot ${formatPokerChips(totalPot)} chip`}
            >
              <span className="poker-pot__label">Pot</span>
              <strong className="poker-pot__value">{formatPokerChips(totalPot)}</strong>
            </div>

            {displayPots.length > 1 && (
              <div className="poker-sidepots" aria-label="Rincian main pot dan side pot">
                {displayPots.map((amount, index) => (
                  <span key={index} className="poker-sidepot">
                    {index === 0 ? 'Main' : `Side ${index}`} {formatPokerChips(amount)}
                  </span>
                ))}
              </div>
            )}

            <div className="poker-community" aria-label="Kartu komunitas">
              {Array.from({ length: 5 }, (_, index) => {
                const card = game.communityCards[index] ?? null
                return (
                  <div key={card?.id ?? `slot-${index}`} className="poker-community__slot">
                    <PokerCard card={card} variant="community" />
                  </div>
                )
              })}
            </div>

            {isBettingPhase(game.phase) &&
              game.actorIndex < 0 &&
              game.communityCards.length < 5 && (
                <span className="poker-runout-note" role="status">
                  Membuka kartu komunitas…
                </span>
              )}
          </div>
        </div>

        {orderedSeats.map(({ player, seatIndex }, orderIndex) => {
          const position = seatLayout[orderIndex] ?? { left: 50, top: 50 }
          const isSelf = player.id === selfMemberId
          const isSeatHost = player.id === snapshot.hostMemberId
          const isConnected = connectedById.get(player.id) ?? true
          const isActor = isBettingPhase(game.phase) && game.actorIndex === seatIndex
          const isWinner = handResult?.winnerIds.includes(player.id) === true
          const won = payoutByPlayer.get(player.id) ?? 0

          const badges: string[] = []
          if (seatIndex === dealerIndex) badges.push('D')
          if (seatIndex === smallBlindIndex) badges.push('SB')
          if (seatIndex === bigBlindIndex) badges.push('BB')

          const classes = ['poker-seat']
          if (isSelf) classes.push('poker-seat--self')
          if (isActor) classes.push('is-actor')
          if (player.folded) classes.push('is-folded')
          if (!player.inHand) classes.push('is-out')
          if (player.allIn) classes.push('is-allin')
          if (isWinner) classes.push('is-winner')

          let seatTag: { text: string; kind: 'winner' | 'allin' | 'offline' } | null = null
          if (isWinner) {
            seatTag = {
              text: won > 0 ? `+${formatPokerChips(won)}` : 'Menang',
              kind: 'winner',
            }
          } else if (!isConnected) {
            seatTag = { text: 'Offline', kind: 'offline' }
          } else if (player.allIn) {
            seatTag = { text: 'All-In', kind: 'allin' }
          }

          return (
            <div
              key={player.id}
              className={classes.join(' ')}
              style={{ left: `${position.left}%`, top: `${position.top}%` }}
              role="group"
              aria-label={`${player.name}, ${formatPokerChips(player.chips)} chip${isWinner ? ', pemenang' : ''}`}
            >
              {badges.length > 0 && (
                <div
                  className="poker-seat__badges"
                  aria-label={`Posisi ${badges.join(', ')}`}
                >
                  {badges.map((badge) => (
                    <span
                      key={badge}
                      className={`poker-seat__badge ${badge === 'D' ? 'is-dealer' : 'is-blind'}`}
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              )}

              {isActor && turnRemaining !== null && (
                <span
                  className={`poker-seat__timer ${turnRemaining <= 5 ? 'is-urgent' : ''}`}
                  aria-label={`Sisa waktu ${turnRemaining} detik`}
                >
                  {turnRemaining}s
                </span>
              )}

              <div className="poker-seat__pod">
                {!isSelf && (
                  <div className="poker-seat__cards">
                    {player.holeCards !== null && player.holeCards.length > 0 ? (
                      player.holeCards.map((card) => (
                        <PokerCard
                          key={card.id}
                          card={card}
                          variant="tiny"
                          highlighted={isWinner}
                          dimmed={player.folded}
                        />
                      ))
                    ) : player.inHand && !player.folded ? (
                      <>
                        <PokerCard faceDown variant="tiny" />
                        <PokerCard faceDown variant="tiny" />
                      </>
                    ) : (
                      <span className="poker-seat__folded">
                        {player.inHand ? 'Fold' : 'Out'}
                      </span>
                    )}
                  </div>
                )}

                <div className="poker-seat__name-row">
                  <span
                    className={`poker-seat__dot ${isConnected ? 'is-online' : 'is-offline'}`}
                    aria-hidden="true"
                  />
                  <span className="poker-seat__name">{player.name}</span>
                  {isSeatHost && (
                    <span className="poker-seat__host" title="Host" aria-label="Host">
                      ♛
                    </span>
                  )}
                </div>

                <span className="poker-seat__chips">{formatPokerChips(player.chips)}</span>
              </div>

              {seatTag !== null && (
                <span className={`poker-seat__tag poker-seat__tag--${seatTag.kind}`}>
                  {seatTag.text}
                </span>
              )}
            </div>
          )
        })}
      </div>

      {handResult !== null && (
        <div
          className={`poker-result-banner ${handResult.reason === 'fold' ? 'poker-result-banner--fold' : ''}`}
          role="status"
        >
          <span className="poker-result-banner__icon" aria-hidden="true">
            {resultIcon}
          </span>
          <div className="poker-result-banner__body">
            <strong className="poker-result-banner__title">{resultTitle}</strong>
            <span className="poker-result-banner__sub">{resultSub}</span>
          </div>
        </div>
      )}

      <div className="poker-hero" aria-label="Kartu kamu">
        <div className="poker-hero__cards">
          {heroHasCards ? (
            heroCards.map((card) => (
              <PokerCard
                key={card.id}
                card={card}
                variant="hero"
                highlighted={isHeroWinner}
                dimmed={hero?.folded === true}
              />
            ))
          ) : (
            <>
              <PokerCard variant="hero" placeholder />
              <PokerCard variant="hero" placeholder />
            </>
          )}
        </div>
        <div className="poker-hero__info">
          <span className="poker-hero__eyebrow">Kartu Kamu</span>
          <strong className="poker-hero__hand">{heroMainText}</strong>
          {hero !== null && (
            <span className="poker-hero__stack">
              {hero.name} · {formatPokerChips(hero.chips)} chip
            </span>
          )}
        </div>
      </div>

      <PokerActionBar
        key={`${game.handNumber}:${game.phase}:${game.actorIndex}:${game.currentBet}:${game.legalActions.minBetOrRaiseTo ?? 'none'}:${game.legalActions.maxBetOrRaiseTo}`}
        game={game}
        selfPlayer={hero}
        isHost={isHost}
        nowMs={nowMs}
        connected={connected}
        onAction={onAction}
        onNextHand={onNextHand}
      />

      <PokerHandRanksDialog open={guideOpen} onClose={closeGuide} />
    </section>
  )
}
