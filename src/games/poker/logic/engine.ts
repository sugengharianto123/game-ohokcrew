import { createDeck, shuffle } from '../../../logic/deck'
import type { Card } from '../../../logic/deck'
import {
  AUTO_NEXT_HAND_DELAY_MS,
  DEFAULT_POKER_SETTINGS,
  MAX_POKER_PLAYERS,
  MIN_POKER_PLAYERS,
  POKER_TOTAL_CHIPS_MAX,
  POKER_TOTAL_CHIPS_MIN,
  POKER_TURN_OPTIONS,
  RUNOUT_STEP_MS,
  isBettingPhase,
} from '../types'
import type {
  PokerAction,
  PokerHandEvaluation,
  PokerHandResult,
  PokerLegalActions,
  PokerPlayerState,
  PokerPotPayout,
  PokerSettings,
  PokerState,
} from '../types'
import { evaluate7Cards } from './evaluator'
import type { HandScore } from './evaluator'
import { distributePots } from './pots'
import type { PotContribution } from './pots'

export type PokerEngineErrorCode =
  | 'INVALID_ACTION'
  | 'NOT_YOUR_TURN'
  | 'INVALID_PHASE'
  | 'INVALID_SETTINGS'
  | 'NOT_ENOUGH_PLAYERS'

export class PokerEngineError extends Error {
  readonly code: PokerEngineErrorCode

  constructor(code: PokerEngineErrorCode, message: string) {
    super(message)
    this.name = 'PokerEngineError'
    this.code = code
  }
}

export interface LobbyPlayerInput {
  readonly id: string
  readonly name: string
}

function createEmptyPlayer(id: string, name: string, chips = 0): PokerPlayerState {
  return {
    id,
    name,
    chips,
    holeCards: [],
    inHand: false,
    folded: false,
    allIn: false,
    committed: 0,
    streetBet: 0,
    actedThisStreet: false,
    actedAtRaiseSeq: -1,
  }
}

export function computeStartingStack(totalChips: number, playerCount: number): number {
  if (!Number.isFinite(totalChips) || playerCount <= 0) return 0
  return Math.floor(totalChips / playerCount)
}

function niceNumber(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 1) return 1
  const exponent = Math.floor(Math.log10(raw))
  const base = 10 ** exponent
  const candidates = [1, 2, 5, 10].map((multiplier) => multiplier * base)
  let best = candidates[0] as number
  let bestDistance = Math.abs(best - raw)
  for (const candidate of candidates.slice(1)) {
    const distance = Math.abs(candidate - raw)
    if (distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }
  return Math.max(1, Math.round(best))
}

/** Blind rapi otomatis dari stack awal: SB ~1% stack, BB = 2 x SB. */
export function defaultBlinds(startingStack: number): { smallBlind: number; bigBlind: number } {
  const smallBlind = niceNumber(startingStack * 0.01)
  return { smallBlind, bigBlind: smallBlind * 2 }
}

export function validatePokerSettings(settings: PokerSettings): string | null {
  const { totalChips, smallBlind, bigBlind, turnSeconds } = settings
  if (
    !Number.isInteger(totalChips) ||
    totalChips < POKER_TOTAL_CHIPS_MIN ||
    totalChips > POKER_TOTAL_CHIPS_MAX
  ) {
    return `Total chip harus ${POKER_TOTAL_CHIPS_MIN.toLocaleString('id-ID')} sampai ${POKER_TOTAL_CHIPS_MAX.toLocaleString('id-ID')}.`
  }
  if (!Number.isInteger(smallBlind) || smallBlind < 1) {
    return 'Small blind minimal 1.'
  }
  if (!Number.isInteger(bigBlind) || bigBlind <= smallBlind) {
    return 'Big blind harus lebih besar dari small blind.'
  }
  if (!(POKER_TURN_OPTIONS as readonly number[]).includes(turnSeconds)) {
    return 'Waktu giliran tidak valid.'
  }
  return null
}

export function getPokerStartError(settings: PokerSettings, playerCount: number): string | null {
  const settingsError = validatePokerSettings(settings)
  if (settingsError !== null) return settingsError
  if (playerCount < MIN_POKER_PLAYERS || playerCount > MAX_POKER_PLAYERS) {
    return `Pemain harus ${MIN_POKER_PLAYERS}–${MAX_POKER_PLAYERS} orang.`
  }
  const startingStack = computeStartingStack(settings.totalChips, playerCount)
  const minimum = settings.bigBlind * 5
  if (startingStack < minimum) {
    return `Chip per pemain (${startingStack.toLocaleString('id-ID')}) minimal 5× big blind (${minimum.toLocaleString('id-ID')}).`
  }
  return null
}

export function createPokerLobby(
  settings: PokerSettings = DEFAULT_POKER_SETTINGS,
  players: readonly LobbyPlayerInput[] = [],
): PokerState {
  return {
    phase: 'lobby',
    settings,
    players: players.map((player) => createEmptyPlayer(player.id, player.name)),
    dealerIndex: 0,
    handNumber: 0,
    smallBlind: settings.smallBlind,
    bigBlind: settings.bigBlind,
    deck: [],
    burnCards: [],
    communityCards: [],
    currentBet: 0,
    lastFullRaiseSize: settings.bigBlind,
    raiseSeq: 0,
    lastFullRaiseSeq: 0,
    actorIndex: -1,
    turnDeadline: null,
    runoutStepAt: null,
    autoNextHandAt: null,
    handResult: null,
  }
}

export function syncLobbyPlayers(
  state: PokerState,
  players: readonly LobbyPlayerInput[],
): PokerState {
  if (state.phase !== 'lobby') return state
  return {
    ...state,
    players: players.map((player) => createEmptyPlayer(player.id, player.name)),
  }
}

export function updatePokerSettings(state: PokerState, settings: PokerSettings): PokerState {
  if (state.phase !== 'lobby') {
    throw new PokerEngineError('INVALID_PHASE', 'Pengaturan hanya bisa diubah di lobi.')
  }
  const error = validatePokerSettings(settings)
  if (error !== null) {
    throw new PokerEngineError('INVALID_SETTINGS', error)
  }
  return {
    ...state,
    settings,
    smallBlind: settings.smallBlind,
    bigBlind: settings.bigBlind,
    lastFullRaiseSize: settings.bigBlind,
  }
}

function nextClockwise<T>(
  items: readonly T[],
  fromIndex: number,
  predicate: (item: T) => boolean,
): number {
  const count = items.length
  if (count === 0) return -1
  for (let offset = 1; offset <= count; offset += 1) {
    const index = (((fromIndex + offset) % count) + count) % count
    const item = items[index]
    if (item !== undefined && predicate(item)) return index
  }
  return -1
}

function firstClockwise<T>(
  items: readonly T[],
  startIndex: number,
  predicate: (item: T) => boolean,
): number {
  const count = items.length
  if (count === 0) return -1
  for (let offset = 0; offset < count; offset += 1) {
    const index = (((startIndex + offset) % count) + count) % count
    const item = items[index]
    if (item !== undefined && predicate(item)) return index
  }
  return -1
}

function drawCards(deck: readonly Card[], count: number): { cards: Card[]; deck: Card[] } {
  const remaining = deck.slice()
  const cards: Card[] = []
  for (let i = 0; i < count; i += 1) {
    const card = remaining.pop()
    if (card !== undefined) cards.push(card)
  }
  return { cards, deck: remaining }
}

function burnOne(deck: readonly Card[]): { card: Card | null; deck: Card[] } {
  const result = drawCards(deck, 1)
  return { card: result.cards[0] ?? null, deck: result.deck }
}

export function startPokerGame(
  state: PokerState,
  now: number = Date.now(),
  random: () => number = Math.random,
): PokerState {
  if (state.phase !== 'lobby') {
    throw new PokerEngineError('INVALID_PHASE', 'Permainan sudah berjalan.')
  }
  const startError = getPokerStartError(state.settings, state.players.length)
  if (startError !== null) {
    const code: PokerEngineErrorCode =
      state.players.length < MIN_POKER_PLAYERS || state.players.length > MAX_POKER_PLAYERS
        ? 'NOT_ENOUGH_PLAYERS'
        : 'INVALID_SETTINGS'
    throw new PokerEngineError(code, startError)
  }
  const startingStack = computeStartingStack(state.settings.totalChips, state.players.length)
  const players = state.players.map((player) => ({
    ...createEmptyPlayer(player.id, player.name, startingStack),
    inHand: true,
  }))
  const dealerIndex = Math.min(
    players.length - 1,
    Math.max(0, Math.floor(random() * players.length)),
  )
  const prepared: PokerState = {
    ...state,
    phase: 'preflop',
    players,
    dealerIndex,
    handNumber: 0,
    smallBlind: state.settings.smallBlind,
    bigBlind: state.settings.bigBlind,
    deck: [],
    burnCards: [],
    communityCards: [],
    currentBet: 0,
    lastFullRaiseSize: state.settings.bigBlind,
    raiseSeq: 0,
    lastFullRaiseSeq: 0,
    actorIndex: -1,
    turnDeadline: null,
    runoutStepAt: null,
    autoNextHandAt: null,
    handResult: null,
  }
  return startNextHand(prepared, now, random)
}

export function getLegalActions(state: PokerState, playerId: string): PokerLegalActions {
  const closed: PokerLegalActions = {
    isTurn: false,
    canFold: false,
    canCheck: false,
    canCall: false,
    canBet: false,
    canRaise: false,
    canAllIn: false,
    toCall: 0,
    minBetOrRaiseTo: null,
    maxBetOrRaiseTo: 0,
    isAllInOnly: false,
  }
  if (!isBettingPhase(state.phase) || state.actorIndex < 0) return closed
  const player = state.players[state.actorIndex]
  if (player === undefined || player.id !== playerId) return closed
  if (!player.inHand || player.folded || player.allIn) return closed

  const toCall = Math.max(0, state.currentBet - player.streetBet)
  const chips = player.chips
  const opponentCanRespond = state.players.some(
    (other) => other.id !== player.id && other.inHand && !other.folded && !other.allIn,
  )
  const barredByIncompleteRaise =
    state.raiseSeq > state.lastFullRaiseSeq && player.actedAtRaiseSeq >= state.lastFullRaiseSeq
  const canRaiseAllowed = !barredByIncompleteRaise && opponentCanRespond
  const maxTarget = player.streetBet + chips
  const minFullTarget =
    state.currentBet === 0
      ? state.bigBlind
      : state.currentBet + state.lastFullRaiseSize

  let canBet = false
  let canRaise = false
  let canAllIn = false
  let minBetOrRaiseTo: number | null = null

  if (state.currentBet === 0) {
    if (chips > 0 && canRaiseAllowed) {
      canBet = true
      minBetOrRaiseTo = Math.min(minFullTarget, maxTarget)
      canAllIn = true
    }
  } else if (chips > 0 && canRaiseAllowed && chips > toCall) {
    canRaise = true
    minBetOrRaiseTo = Math.min(minFullTarget, maxTarget)
    canAllIn = true
  }

  const aggressiveOnlyAllIn =
    (canBet || canRaise) && minBetOrRaiseTo !== null && minBetOrRaiseTo === maxTarget && maxTarget < minFullTarget

  return {
    isTurn: true,
    canFold: true,
    canCheck: toCall === 0,
    canCall: toCall > 0,
    canBet,
    canRaise,
    canAllIn,
    toCall,
    minBetOrRaiseTo,
    maxBetOrRaiseTo: maxTarget,
    isAllInOnly: aggressiveOnlyAllIn,
  }
}

function contributionList(players: readonly PokerPlayerState[]): PotContribution[] {
  return players
    .filter((player) => player.committed > 0)
    .map((player) => ({
      playerId: player.id,
      committed: player.committed,
      folded: !player.inHand || player.folded,
    }))
}

function applyPayouts(
  players: readonly PokerPlayerState[],
  payouts: readonly PokerPotPayout[],
): PokerPlayerState[] {
  return players.map((player) => {
    const total = payouts
      .filter((payout) => payout.playerId === player.id)
      .reduce((sum, payout) => sum + payout.amount, 0)
    return total > 0 ? { ...player, chips: player.chips + total } : player
  })
}

function uniqueIds(ids: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const id of ids) {
    if (!seen.has(id)) {
      seen.add(id)
      result.push(id)
    }
  }
  return result
}

function finishFold(state: PokerState, winnerId: string, now: number): PokerState {
  const dealerPlayerId = state.players[state.dealerIndex]?.id ?? ''
  const distributed = distributePots(contributionList(state.players), {
    dealerPlayerId,
    seatOrder: state.players.map((player) => player.id),
    scores: null,
    forcedWinnerId: winnerId,
  })
  const players = applyPayouts(state.players, distributed.payouts)
  const handResult: PokerHandResult = {
    handNumber: state.handNumber,
    reason: 'fold',
    communityCards: state.communityCards,
    totalPot: distributed.totalPot,
    pots: distributed.pots,
    payouts: distributed.payouts,
    refunds: distributed.refunds,
    hands: [],
    winnerIds: [winnerId],
  }
  return finalizeHand(players, state, handResult, now)
}

function resolveShowdown(state: PokerState, now: number): PokerState {
  const contestants = state.players.filter((player) => player.inHand && !player.folded)
  const scores = new Map<string, HandScore>()
  const hands: PokerHandEvaluation[] = []
  for (const player of contestants) {
    const seven = [...player.holeCards, ...state.communityCards]
    const score = evaluate7Cards(seven)
    scores.set(player.id, score)
    hands.push({ playerId: player.id, label: score.label, category: score.category })
  }
  const dealerPlayerId = state.players[state.dealerIndex]?.id ?? ''
  const distributed = distributePots(contributionList(state.players), {
    dealerPlayerId,
    seatOrder: state.players.map((player) => player.id),
    scores,
  })
  const players = applyPayouts(state.players, distributed.payouts)
  const winnerIds = uniqueIds(distributed.pots.flatMap((pot) => pot.winnerIds))
  const handResult: PokerHandResult = {
    handNumber: state.handNumber,
    reason: 'showdown',
    communityCards: state.communityCards,
    totalPot: distributed.totalPot,
    pots: distributed.pots,
    payouts: distributed.payouts,
    refunds: distributed.refunds,
    hands,
    winnerIds,
  }
  return finalizeHand(players, state, handResult, now)
}

function finalizeHand(
  players: readonly PokerPlayerState[],
  state: PokerState,
  handResult: PokerHandResult,
  now: number,
): PokerState {
  const survivors = players.filter((player) => player.chips > 0).length
  const isGameOver = survivors <= 1
  return {
    ...state,
    phase: isGameOver ? 'game_over' : handResult.reason === 'showdown' ? 'showdown' : 'hand_over',
    players,
    currentBet: 0,
    actorIndex: -1,
    turnDeadline: null,
    runoutStepAt: null,
    autoNextHandAt: isGameOver ? null : now + AUTO_NEXT_HAND_DELAY_MS,
    handResult,
  }
}

function setActor(state: PokerState, actorIndex: number, now: number): PokerState {
  const seconds = state.settings.turnSeconds
  return {
    ...state,
    actorIndex,
    turnDeadline: now + seconds * 1000,
    runoutStepAt: null,
  }
}

function scheduleRunoutOrShowdown(state: PokerState, now: number): PokerState {
  if (state.communityCards.length >= 5) {
    return resolveShowdown(state, now)
  }
  return {
    ...state,
    actorIndex: -1,
    turnDeadline: null,
    runoutStepAt: now + RUNOUT_STEP_MS,
  }
}

function advanceStreet(state: PokerState, now: number): PokerState {
  let phase: PokerState['phase']
  let nextCommunity: Card[]
  let nextBurn: Card[]
  let nextDeck: Card[]

  if (state.phase === 'preflop') {
    phase = 'flop'
    const burned = burnOne(state.deck)
    const dealt = drawCards(burned.deck, 3)
    nextDeck = dealt.deck
    nextBurn = burned.card === null ? state.burnCards.slice() : [...state.burnCards, burned.card]
    nextCommunity = [...state.communityCards, ...dealt.cards]
  } else if (state.phase === 'flop') {
    phase = 'turn'
    const burned = burnOne(state.deck)
    const dealt = drawCards(burned.deck, 1)
    nextDeck = dealt.deck
    nextBurn = burned.card === null ? state.burnCards.slice() : [...state.burnCards, burned.card]
    nextCommunity = [...state.communityCards, ...dealt.cards]
  } else if (state.phase === 'turn') {
    phase = 'river'
    const burned = burnOne(state.deck)
    const dealt = drawCards(burned.deck, 1)
    nextDeck = dealt.deck
    nextBurn = burned.card === null ? state.burnCards.slice() : [...state.burnCards, burned.card]
    nextCommunity = [...state.communityCards, ...dealt.cards]
  } else {
    return state.phase === 'river' ? resolveShowdown(state, now) : state
  }

  const players = state.players.map((player) => ({
    ...player,
    streetBet: 0,
    actedThisStreet: false,
    actedAtRaiseSeq: -1,
  }))
  const prepared: PokerState = {
    ...state,
    phase,
    players,
    deck: nextDeck,
    burnCards: nextBurn,
    communityCards: nextCommunity,
    currentBet: 0,
    lastFullRaiseSize: state.bigBlind,
    raiseSeq: 0,
    lastFullRaiseSeq: 0,
    actorIndex: -1,
    turnDeadline: null,
    runoutStepAt: null,
  }
  const nextActor = nextClockwise(
    prepared.players,
    prepared.dealerIndex,
    (player) => player.inHand && !player.folded && !player.allIn,
  )
  return progressBetting(prepared, now, nextActor)
}

function progressBetting(
  state: PokerState,
  now: number,
  preferredActor?: number,
): PokerState {
  const nonFolded = state.players
    .map((player, index) => ({ player, index }))
    .filter(({ player }) => player.inHand && !player.folded)
  if (nonFolded.length === 1) {
    const winner = nonFolded[0]
    if (winner === undefined) return state
    return finishFold(state, winner.player.id, now)
  }

  const bettingPlayers = nonFolded.filter(
    ({ player }) => !player.allIn && player.chips > 0,
  )
  if (bettingPlayers.length === 0) {
    return scheduleRunoutOrShowdown(state, now)
  }
  if (bettingPlayers.length === 1) {
    const only = bettingPlayers[0]
    if (only === undefined) return state
    if (only.player.streetBet >= state.currentBet) {
      return scheduleRunoutOrShowdown(state, now)
    }
    return setActor(state, only.index, now)
  }

  const allActed = bettingPlayers.every(({ player }) => player.actedThisStreet)
  if (allActed) {
    if (state.phase === 'river') return resolveShowdown(state, now)
    return advanceStreet(state, now)
  }

  if (preferredActor !== undefined && preferredActor >= 0) {
    const preferred = state.players[preferredActor]
    if (
      preferred !== undefined &&
      preferred.inHand &&
      !preferred.folded &&
      !preferred.allIn &&
      !preferred.actedThisStreet &&
      preferred.chips > 0
    ) {
      return setActor(state, preferredActor, now)
    }
  }

  const start = preferredActor !== undefined && preferredActor >= 0 ? preferredActor : state.actorIndex
  const actorIndex = nextClockwise(
    state.players,
    start,
    (player) => player.inHand && !player.folded && !player.allIn && player.chips > 0 && !player.actedThisStreet,
  )
  if (actorIndex < 0) {
    if (state.phase === 'river') return resolveShowdown(state, now)
    return advanceStreet(state, now)
  }
  return setActor(state, actorIndex, now)
}

export function startNextHand(
  state: PokerState,
  now: number = Date.now(),
  random: () => number = Math.random,
): PokerState {
  const isFirstHand = state.handNumber === 0
  if (!isFirstHand && state.phase !== 'showdown' && state.phase !== 'hand_over') {
    throw new PokerEngineError('INVALID_PHASE', 'Hand baru hanya bisa dimulai setelah hand selesai.')
  }

  const chipIndices = state.players
    .map((player, index) => ({ player, index }))
    .filter(({ player }) => player.chips > 0)
    .map(({ index }) => index)
  if (chipIndices.length < 2) {
    return {
      ...state,
      phase: 'game_over',
      actorIndex: -1,
      turnDeadline: null,
      runoutStepAt: null,
      autoNextHandAt: null,
    }
  }

  const handNumber = state.handNumber + 1
  let dealerIndex: number
  if (isFirstHand) {
    dealerIndex = chipIndices.includes(state.dealerIndex) ? state.dealerIndex : (chipIndices[0] as number)
  } else {
    dealerIndex = nextClockwise(state.players, state.dealerIndex, (player) => player.chips > 0)
  }

  const smallBlind = state.settings.smallBlind
  const bigBlind = state.settings.bigBlind
  const shuffledDeck = shuffle(createDeck(), random)
  let deck = shuffledDeck

  const players: PokerPlayerState[] = state.players.map((player) => ({
    ...player,
    holeCards: [],
    inHand: player.chips > 0,
    folded: false,
    allIn: false,
    committed: 0,
    streetBet: 0,
    actedThisStreet: false,
    actedAtRaiseSeq: -1,
  }))

  const activeOrder: number[] = []
  const dealerSeat = dealerIndex
  for (let offset = 1; offset <= players.length; offset += 1) {
    const index = (dealerSeat + offset) % players.length
    if (players[index]?.chips !== undefined && (players[index] as PokerPlayerState).chips > 0) {
      activeOrder.push(index)
    }
  }

  // Bagikan 2 kartu tertutup, satu putaran penuh ke tiap pemain aktif.
  for (let round = 0; round < 2; round += 1) {
    for (const index of activeOrder) {
      const drawn = drawCards(deck, 1)
      deck = drawn.deck
      const card = drawn.cards[0]
      const player = players[index]
      if (card !== undefined && player !== undefined) {
        players[index] = { ...player, holeCards: [...player.holeCards, card] }
      }
    }
  }

  const activeCount = activeOrder.length
  let smallBlindIndex: number
  let bigBlindIndex: number
  let firstActorIndex: number
  if (activeCount === 2) {
    smallBlindIndex = dealerIndex
    bigBlindIndex = nextClockwise(players, dealerIndex, (player) => player.chips > 0)
    firstActorIndex = dealerIndex
  } else {
    smallBlindIndex = nextClockwise(players, dealerIndex, (player) => player.chips > 0)
    bigBlindIndex = nextClockwise(players, smallBlindIndex, (player) => player.chips > 0)
    firstActorIndex = nextClockwise(players, bigBlindIndex, (player) => player.chips > 0)
  }

  const postBlind = (index: number, amount: number): void => {
    const player = players[index]
    if (player === undefined) return
    const paid = Math.min(player.chips, amount)
    const chips = player.chips - paid
    players[index] = {
      ...player,
      chips,
      committed: player.committed + paid,
      streetBet: player.streetBet + paid,
      allIn: chips === 0,
    }
  }
  postBlind(smallBlindIndex, smallBlind)
  postBlind(bigBlindIndex, bigBlind)

  const nextState: PokerState = {
    ...state,
    phase: 'preflop',
    players,
    dealerIndex,
    handNumber,
    smallBlind,
    bigBlind,
    deck,
    burnCards: [],
    communityCards: [],
    currentBet: bigBlind,
    lastFullRaiseSize: bigBlind,
    raiseSeq: 0,
    lastFullRaiseSeq: 0,
    actorIndex: -1,
    turnDeadline: null,
    runoutStepAt: null,
    autoNextHandAt: null,
    handResult: null,
  }

  const firstEligible = firstClockwise(
    players,
    firstActorIndex,
    (player) => player.inHand && !player.folded,
  )
  if (firstEligible >= 0) {
    return progressBetting(nextState, now, firstEligible)
  }
  return progressBetting(nextState, now)
}

function clonePlayers(players: readonly PokerPlayerState[]): PokerPlayerState[] {
  return players.map((player) => ({ ...player, holeCards: player.holeCards.slice() }))
}

function hasOpponentWhoCanCall(
  players: readonly PokerPlayerState[],
  playerId: string,
): boolean {
  return players.some(
    (other) => other.id !== playerId && other.inHand && !other.folded && !other.allIn,
  )
}

function applyAggressiveAction(
  state: PokerState,
  actorIndex: number,
  target: number,
  now: number,
): PokerState {
  const actor = state.players[actorIndex]
  if (actor === undefined) {
    throw new PokerEngineError('INVALID_ACTION', 'Pemain tidak ditemukan.')
  }
  const pay = target - actor.streetBet
  if (pay <= 0 || pay > actor.chips) {
    throw new PokerEngineError('INVALID_ACTION', 'Nominal taruhan tidak valid.')
  }

  const oldCurrentBet = state.currentBet
  const increment = target - oldCurrentBet
  const newRaiseSeq = state.raiseSeq + 1
  const isFullRaise = increment >= state.lastFullRaiseSize
  const actorChipsAfter = actor.chips - pay

  const players = clonePlayers(state.players).map((player, index) => {
    if (index === actorIndex) {
      return {
        ...player,
        chips: actorChipsAfter,
        streetBet: target,
        committed: player.committed + pay,
        allIn: actorChipsAfter === 0,
        actedThisStreet: true,
        actedAtRaiseSeq: newRaiseSeq,
      }
    }
    if (player.inHand && !player.folded && !player.allIn) {
      return { ...player, actedThisStreet: false }
    }
    return player
  })

  const nextState: PokerState = {
    ...state,
    players,
    currentBet: Math.max(oldCurrentBet, target),
    raiseSeq: newRaiseSeq,
    lastFullRaiseSize: isFullRaise ? increment : state.lastFullRaiseSize,
    lastFullRaiseSeq: isFullRaise ? newRaiseSeq : state.lastFullRaiseSeq,
  }
  return progressBetting(nextState, now)
}

function applyCallOrAllInCall(
  state: PokerState,
  actorIndex: number,
  now: number,
  allInOnly = false,
): PokerState {
  const actor = state.players[actorIndex]
  if (actor === undefined) throw new PokerEngineError('INVALID_PHASE', 'Pemain tidak ditemukan.')
  const toCall = Math.max(0, state.currentBet - actor.streetBet)
  if (toCall <= 0) {
    throw new PokerEngineError('INVALID_ACTION', 'Tidak ada taruhan untuk dipanggil.')
  }
  const paid = Math.min(actor.chips, toCall)
  if (paid <= 0) throw new PokerEngineError('INVALID_ACTION', 'Chip habis.')
  if (allInOnly && paid !== actor.chips) {
    throw new PokerEngineError('INVALID_ACTION', 'Aksi all-in harus memasang seluruh chip.')
  }
  const chips = actor.chips - paid
  const players = clonePlayers(state.players)
  players[actorIndex] = {
    ...actor,
    chips,
    committed: actor.committed + paid,
    streetBet: actor.streetBet + paid,
    allIn: chips === 0,
    actedThisStreet: true,
    actedAtRaiseSeq: state.raiseSeq,
  }
  return progressBetting({ ...state, players }, now)
}

function validateAmount(amount: number): number {
  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < 0) {
    throw new PokerEngineError('INVALID_ACTION', 'Nominal taruhan tidak valid.')
  }
  return amount
}

export function applyPokerAction(
  state: PokerState,
  playerId: string,
  action: PokerAction,
  now: number = Date.now(),
): PokerState {
  if (!isBettingPhase(state.phase)) {
    throw new PokerEngineError('INVALID_PHASE', 'Tidak sedang dalam fase taruhan.')
  }
  const actorIndex = state.actorIndex
  const actor = actorIndex >= 0 ? state.players[actorIndex] : undefined
  if (actor === undefined || actor.id !== playerId) {
    throw new PokerEngineError('NOT_YOUR_TURN', 'Bukan giliran pemain ini.')
  }
  if (!actor.inHand || actor.folded || actor.allIn) {
    throw new PokerEngineError('INVALID_ACTION', 'Pemain tidak bisa bertindak.')
  }
  const legal = getLegalActions(state, playerId)
  if (!legal.isTurn) throw new PokerEngineError('INVALID_ACTION', 'Giliran tidak valid.')

  switch (action.type) {
    case 'fold': {
      const players = clonePlayers(state.players)
      players[actorIndex] = { ...actor, folded: true, actedThisStreet: true }
      return progressBetting({ ...state, players }, now)
    }
    case 'check': {
      if (!legal.canCheck) {
        throw new PokerEngineError('INVALID_ACTION', 'Tidak bisa check saat masih ada taruhan.')
      }
      const players = clonePlayers(state.players)
      players[actorIndex] = {
        ...actor,
        actedThisStreet: true,
        actedAtRaiseSeq: state.raiseSeq,
      }
      return progressBetting({ ...state, players }, now)
    }
    case 'call': {
      if (!legal.canCall) {
        throw new PokerEngineError('INVALID_ACTION', 'Tidak ada taruhan untuk dipanggil.')
      }
      return applyCallOrAllInCall(state, actorIndex, now)
    }
    case 'all_in': {
      if (actor.chips <= 0) {
        throw new PokerEngineError('INVALID_ACTION', 'Tidak punya chip untuk all-in.')
      }
      const target = actor.streetBet + actor.chips
      if (state.currentBet === 0) {
        if (state.raiseSeq > state.lastFullRaiseSeq && actor.actedAtRaiseSeq >= state.lastFullRaiseSeq) {
          throw new PokerEngineError('INVALID_ACTION', 'Tidak bisa raise setelah all-in pendek.')
        }
        if (!hasOpponentWhoCanCall(state.players, playerId)) {
          throw new PokerEngineError('INVALID_ACTION', 'Tidak ada lawan yang bisa membayar.')
        }
        const players = clonePlayers(state.players)
        players[actorIndex] = { ...actor, actedThisStreet: true }
        return applyAggressiveAction({ ...state, players }, actorIndex, target, now)
      }
      if (target <= state.currentBet) {
        if (legal.toCall <= 0) {
          throw new PokerEngineError('INVALID_ACTION', 'Tidak ada taruhan untuk dipanggil.')
        }
        return applyCallOrAllInCall(state, actorIndex, now, true)
      }
      if (!legal.canAllIn || !legal.canRaise) {
        throw new PokerEngineError('INVALID_ACTION', 'All-in untuk raise tidak diizinkan.')
      }
      const players = clonePlayers(state.players)
      players[actorIndex] = { ...actor, actedThisStreet: true }
      return applyAggressiveAction({ ...state, players }, actorIndex, target, now)
    }
    case 'bet': {
      if (!legal.canBet) {
        throw new PokerEngineError('INVALID_ACTION', 'Tidak bisa bet saat ini.')
      }
      const amount = validateAmount(action.amount)
      if (amount <= 0) {
        throw new PokerEngineError('INVALID_ACTION', 'Nominal bet harus lebih dari 0.')
      }
      const pay = amount - actor.streetBet
      if (pay <= 0 || pay > actor.chips) {
        throw new PokerEngineError('INVALID_ACTION', 'Nominal bet melebihi chip.')
      }
      if (amount < state.bigBlind && pay !== actor.chips) {
        throw new PokerEngineError('INVALID_ACTION', 'Bet minimal sebesar big blind.')
      }
      if (!hasOpponentWhoCanCall(state.players, playerId)) {
        throw new PokerEngineError('INVALID_ACTION', 'Tidak ada lawan yang bisa membayar.')
      }
      return applyAggressiveAction(state, actorIndex, amount, now)
    }
    case 'raise': {
      if (!legal.canRaise) {
        throw new PokerEngineError('INVALID_ACTION', 'Tidak bisa raise saat ini.')
      }
      const amount = validateAmount(action.amount)
      if (amount <= state.currentBet) {
        throw new PokerEngineError('INVALID_ACTION', 'Raise harus melebihi taruhan saat ini.')
      }
      const pay = amount - actor.streetBet
      if (pay <= 0 || pay > actor.chips) {
        throw new PokerEngineError('INVALID_ACTION', 'Nominal raise melebihi chip.')
      }
      const minRaiseTo = state.currentBet + state.lastFullRaiseSize
      if (amount < minRaiseTo && pay !== actor.chips) {
        throw new PokerEngineError('INVALID_ACTION', 'Raise di bawah minimum.')
      }
      if (!hasOpponentWhoCanCall(state.players, playerId)) {
        throw new PokerEngineError('INVALID_ACTION', 'Tidak ada lawan yang bisa membayar.')
      }
      return applyAggressiveAction(state, actorIndex, amount, now)
    }
    default:
      throw new PokerEngineError('INVALID_ACTION', 'Aksi tidak dikenal.')
  }
}

export function applyPokerTimeout(
  state: PokerState,
  now: number = Date.now(),
): PokerState {
  if (!isBettingPhase(state.phase) || state.turnDeadline === null || now < state.turnDeadline) {
    return state
  }
  const actor = state.actorIndex >= 0 ? state.players[state.actorIndex] : undefined
  if (actor === undefined) return state
  const legal = getLegalActions(state, actor.id)
  if (!legal.isTurn) return state
  return applyPokerAction(state, actor.id, legal.canCheck ? { type: 'check' } : { type: 'fold' }, now)
}

export function advancePokerRunout(state: PokerState, now: number = Date.now()): PokerState {
  if (state.runoutStepAt === null || now < state.runoutStepAt) return state
  if (state.communityCards.length === 0) {
    const burned = burnOne(state.deck)
    const dealt = drawCards(burned.deck, 3)
    return {
      ...state,
      phase: 'flop',
      deck: dealt.deck,
      burnCards: burned.card === null ? state.burnCards : [...state.burnCards, burned.card],
      communityCards: [...state.communityCards, ...dealt.cards],
      actorIndex: -1,
      turnDeadline: null,
      runoutStepAt: now + RUNOUT_STEP_MS,
    }
  }
  if (state.communityCards.length === 3) {
    const burned = burnOne(state.deck)
    const dealt = drawCards(burned.deck, 1)
    return {
      ...state,
      phase: 'turn',
      deck: dealt.deck,
      burnCards: burned.card === null ? state.burnCards : [...state.burnCards, burned.card],
      communityCards: [...state.communityCards, ...dealt.cards],
      actorIndex: -1,
      turnDeadline: null,
      runoutStepAt: now + RUNOUT_STEP_MS,
    }
  }
  if (state.communityCards.length === 4) {
    const burned = burnOne(state.deck)
    const dealt = drawCards(burned.deck, 1)
    return {
      ...state,
      phase: 'river',
      deck: dealt.deck,
      burnCards: burned.card === null ? state.burnCards : [...state.burnCards, burned.card],
      communityCards: [...state.communityCards, ...dealt.cards],
      actorIndex: -1,
      turnDeadline: null,
      runoutStepAt: now + RUNOUT_STEP_MS,
    }
  }
  if (state.communityCards.length === 5) {
    return resolveShowdown(state, now)
  }
  return state
}
