import { describe, expect, it } from 'vitest'
import {
  PokerEngineError,
  advancePokerRunout,
  applyPokerAction,
  applyPokerTimeout,
  computeStartingStack,
  createPokerLobby,
  defaultBlinds,
  getLegalActions,
  getPokerStartError,
  startNextHand,
  startPokerGame,
  syncLobbyPlayers,
  updatePokerSettings,
} from './engine'
import type { PokerPlayerState, PokerSettings, PokerState } from '../types'

const BASE_SETTINGS: PokerSettings = {
  totalChips: 3000,
  smallBlind: 100,
  bigBlind: 200,
  turnSeconds: 30,
}

const PLAYERS = [
  { id: 'p1', name: 'Ani' },
  { id: 'p2', name: 'Budi' },
  { id: 'p3', name: 'Citra' },
  { id: 'p4', name: 'Dodi' },
]

function fixedRandom(): number {
  return 0
}

function makeLobby(playerCount = 3, settings = BASE_SETTINGS): PokerState {
  const players = PLAYERS.slice(0, playerCount)
  return createPokerLobby(settings, players)
}

function makeCraftedState(
  chips: readonly number[],
  options: {
    settings?: PokerSettings
    dealerIndex?: number
    handNumber?: number
  } = {},
): PokerState {
  const settings = options.settings ?? BASE_SETTINGS
  const lobby = createPokerLobby(settings, PLAYERS.slice(0, chips.length))
  return {
    ...lobby,
    phase: 'hand_over',
    handNumber: options.handNumber ?? 1,
    dealerIndex: options.dealerIndex ?? 0,
    autoNextHandAt: null,
    players: lobby.players.map((player, index) => ({
      ...player,
      chips: chips[index] ?? 0,
      inHand: true,
    })),
  }
}

function expectErrorCode(fn: () => unknown, code: string): void {
  try {
    fn()
    throw new Error('Seharusnya melempar error.')
  } catch (error) {
    expect(error).toBeInstanceOf(PokerEngineError)
    expect((error as PokerEngineError).code).toBe(code)
  }
}

describe('pengaturan poker', () => {
  it('computeStartingStack membagi rata dan mengabaikan sisa', () => {
    expect(computeStartingStack(20_000, 4)).toBe(5_000)
    expect(computeStartingStack(20_000, 3)).toBe(6_666)
    expect(computeStartingStack(1_000, 0)).toBe(0)
  })

  it('defaultBlinds menghasilkan angka rapi SB ~1% dan BB = 2x SB', () => {
    expect(defaultBlinds(5_000)).toEqual({ smallBlind: 50, bigBlind: 100 })
    expect(defaultBlinds(1_000)).toEqual({ smallBlind: 10, bigBlind: 20 })
    expect(defaultBlinds(250)).toEqual({ smallBlind: 2, bigBlind: 4 })
    expect(defaultBlinds(50)).toEqual({ smallBlind: 1, bigBlind: 2 })
  })

  it('validasi settings dan minimal 5 big blind per pemain', () => {
    expect(getPokerStartError(BASE_SETTINGS, 3)).toBeNull()
    expect(getPokerStartError(BASE_SETTINGS, 1)).not.toBeNull()
    expect(getPokerStartError(BASE_SETTINGS, 10)).not.toBeNull()
    expect(
      getPokerStartError(
        { totalChips: 2_000, smallBlind: 100, bigBlind: 300, turnSeconds: 30 },
        2,
      ),
    ).not.toBeNull()
    expect(
      getPokerStartError(
        { totalChips: 500, smallBlind: 100, bigBlind: 200, turnSeconds: 30 },
        2,
      ),
    ).not.toBeNull()
    expect(
      getPokerStartError(
        { totalChips: 3_000, smallBlind: 100, bigBlind: 200, turnSeconds: 25 as 30 },
        3,
      ),
    ).not.toBeNull()
  })

  it('lobi bisa sinkron pemain dan mengubah pengaturan hanya di lobi', () => {
    const lobby = makeLobby(2)
    const synced = syncLobbyPlayers(lobby, PLAYERS.slice(0, 3))
    expect(synced.players).toHaveLength(3)
    const updated = updatePokerSettings(synced, { ...BASE_SETTINGS, turnSeconds: 20 })
    expect(updated.settings.turnSeconds).toBe(20)
    const started = startPokerGame(updated, 1_000, fixedRandom)
    expectErrorCode(
      () => updatePokerSettings(started, { ...BASE_SETTINGS, turnSeconds: 45 }),
      'INVALID_PHASE',
    )
  })
})

describe('mulai game & blind', () => {
  it('membagi chip sama persis dan membagikan 2 hole card tertutup', () => {
    const lobby = makeLobby(3, {
      totalChips: 10_000,
      smallBlind: 50,
      bigBlind: 100,
      turnSeconds: 30,
    })
    const state = startPokerGame(lobby, 1_000, fixedRandom)
    expect(state.phase).toBe('preflop')
    expect(state.handNumber).toBe(1)
    expect(state.players.map((player) => player.chips)).toEqual([3333, 3283, 3233])
    for (const player of state.players) {
      expect(player.holeCards).toHaveLength(2)
      expect(player.inHand).toBe(true)
      expect(player.folded).toBe(false)
    }
    expect(state.communityCards).toEqual([])
    expect(state.burnCards).toEqual([])
    expect(state.deck).toHaveLength(46)
    expect(state.turnDeadline).toBe(31_000)
  })

  it('3 pemain: dealer, SB, BB, dan UTG bertindak pertama', () => {
    const state = startPokerGame(makeLobby(3), 1_000, fixedRandom)
    // random 0 -> dealer index 0; SB=1; BB=2; UTG=0.
    expect(state.dealerIndex).toBe(0)
    expect(state.players[1]?.chips).toBe(900)
    expect(state.players[1]?.streetBet).toBe(100)
    expect(state.players[2]?.chips).toBe(800)
    expect(state.players[2]?.streetBet).toBe(200)
    expect(state.players[0]?.chips).toBe(1000)
    expect(state.currentBet).toBe(200)
    expect(state.actorIndex).toBe(0)
  })

  it('heads-up: dealer = SB dan bertindak pertama preflop, BB pertama postflop', () => {
    const settings: PokerSettings = {
      totalChips: 2_000,
      smallBlind: 100,
      bigBlind: 200,
      turnSeconds: 30,
    }
    const started = startPokerGame(makeLobby(2, settings), 1_000, fixedRandom)
    expect(started.dealerIndex).toBe(0)
    expect(started.players[0]?.streetBet).toBe(100)
    expect(started.players[1]?.streetBet).toBe(200)
    expect(started.actorIndex).toBe(0)

    const called = applyPokerAction(started, 'p1', { type: 'call' }, 1_100)
    expect(called.actorIndex).toBe(1)
    const checked = applyPokerAction(called, 'p2', { type: 'check' }, 1_200)
    expect(checked.phase).toBe('flop')
    expect(checked.communityCards).toHaveLength(3)
    expect(checked.actorIndex).toBe(1)
    expect(checked.turnDeadline).toBe(1_200 + 30_000)
  })

  it('rotasi dealer bergeser searah jarum jam ke pemain dengan chip > 0', () => {
    const started = startPokerGame(makeLobby(3), 1_000, fixedRandom)
    const afterFold1 = applyPokerAction(started, 'p1', { type: 'fold' }, 1_100)
    const afterFold2 = applyPokerAction(afterFold1, 'p2', { type: 'fold' }, 1_200)
    expect(afterFold2.phase).toBe('hand_over')
    expect(afterFold2.players[2]?.chips).toBe(1_100)
    expect(afterFold2.players[1]?.chips).toBe(900)
    expect(afterFold2.players[0]?.chips).toBe(1_000)
    expect(afterFold2.handResult?.reason).toBe('fold')
    expect(afterFold2.handResult?.winnerIds).toEqual(['p3'])

    const next = startNextHand(afterFold2, 9_200, fixedRandom)
    expect(next.handNumber).toBe(2)
    expect(next.dealerIndex).toBe(1)
    expect(next.players[2]?.streetBet).toBe(100)
    expect(next.players[0]?.streetBet).toBe(200)
    expect(next.actorIndex).toBe(1)
  })

  it('short-stack blind otomatis all-in dan currentBet tetap nominal big blind', () => {
    // Rotasi dealer dari index 2 -> dealer index 0; SB index 1 hanya punya 50 chip.
    const crafted = makeCraftedState([500, 50, 500], { dealerIndex: 2 })
    const state = startNextHand(crafted, 1_000, fixedRandom)
    expect(state.dealerIndex).toBe(0)
    expect(state.players[1]?.allIn).toBe(true)
    expect(state.players[1]?.chips).toBe(0)
    expect(state.players[1]?.streetBet).toBe(50)
    expect(state.players[1]?.committed).toBe(50)
    expect(state.players[2]?.chips).toBe(300)
    expect(state.players[2]?.streetBet).toBe(200)
    expect(state.currentBet).toBe(200)
    expect(state.actorIndex).toBe(0)

    const called = applyPokerAction(state, 'p1', { type: 'call' }, 1_100)
    expect(called.actorIndex).toBe(2)
    const checked = applyPokerAction(called, 'p3', { type: 'check' }, 1_200)
    expect(checked.phase).toBe('flop')
    // SB all-in dilewati, BB bertindak pertama postflop.
    expect(checked.actorIndex).toBe(2)
  })

  it('heads-up dealer short stack all-in saat posting SB -> langsung runout', () => {
    // Rotasi dealer dari index 1 -> dealer index 0 (hanya punya 50 chip).
    const crafted = makeCraftedState([50, 500], {
      settings: { totalChips: 2_000, smallBlind: 100, bigBlind: 200, turnSeconds: 30 },
      dealerIndex: 1,
    })
    const state = startNextHand(crafted, 1_000, fixedRandom)
    expect(state.dealerIndex).toBe(0)
    expect(state.players[0]?.allIn).toBe(true)
    expect(state.players[0]?.streetBet).toBe(50)
    expect(state.currentBet).toBe(200)
    expect(state.actorIndex).toBe(-1)
    expect(state.turnDeadline).toBeNull()
    expect(state.runoutStepAt).toBe(1_000 + 1_200)
  })
})

describe('aturan taruhan no-limit', () => {
  it('fold preflop heads-up: BB menang tanpa membuka kartu', () => {
    const settings: PokerSettings = {
      totalChips: 2_000,
      smallBlind: 100,
      bigBlind: 200,
      turnSeconds: 30,
    }
    const state = startPokerGame(makeLobby(2, settings), 1_000, fixedRandom)
    const over = applyPokerAction(state, 'p1', { type: 'fold' }, 1_100)
    expect(over.phase).toBe('hand_over')
    expect(over.players[0]?.chips).toBe(900)
    expect(over.players[1]?.chips).toBe(1_100)
    expect(over.handResult?.reason).toBe('fold')
    expect(over.handResult?.hands).toEqual([])
    expect(over.handResult?.totalPot).toBe(200)
    expect(over.handResult?.refunds).toEqual([{ playerId: 'p2', amount: 100 }])
    expect(over.autoNextHandAt).toBe(1_100 + 8_000)
  })

  it('check hanya boleh saat toCall 0 dan call menyamai currentBet', () => {
    const state = startPokerGame(makeLobby(3), 1_000, fixedRandom)
    expect(getLegalActions(state, 'p1').canCheck).toBe(false)
    expect(getLegalActions(state, 'p1').toCall).toBe(200)
    expectErrorCode(() => applyPokerAction(state, 'p1', { type: 'check' }, 1_100), 'INVALID_ACTION')
    const called = applyPokerAction(state, 'p1', { type: 'call' }, 1_100)
    expect(called.players[0]?.chips).toBe(800)
    expect(called.players[0]?.streetBet).toBe(200)
    expect(called.players[0]?.committed).toBe(200)
    expect(called.actorIndex).toBe(1)
  })

  it('menolak aksi dari pemain yang bukan gilirannya', () => {
    const state = startPokerGame(makeLobby(3), 1_000, fixedRandom)
    expectErrorCode(() => applyPokerAction(state, 'p2', { type: 'call' }, 1_100), 'NOT_YOUR_TURN')
    expectErrorCode(
      () => applyPokerAction(state, 'p1', { type: 'bet', amount: 300 }, 1_100),
      'INVALID_ACTION',
    )
    expectErrorCode(
      () => applyPokerAction(state, 'p1', { type: 'raise', amount: 300.5 }, 1_100),
      'INVALID_ACTION',
    )
  })

  it('bet minimum big blind, raise minimum mengikuti lastFullRaiseSize', () => {
    const settings: PokerSettings = {
      totalChips: 2_000,
      smallBlind: 100,
      bigBlind: 200,
      turnSeconds: 30,
    }
    const started = startPokerGame(makeLobby(2, settings), 1_000, fixedRandom)
    const called = applyPokerAction(started, 'p1', { type: 'call' }, 1_100)
    const flop = applyPokerAction(called, 'p2', { type: 'check' }, 1_200)
    const bb = flop.actorIndex === 1 ? 'p2' : 'p1'
    expect(bb).toBe('p2')
    expect(getLegalActions(flop, bb).minBetOrRaiseTo).toBe(200)
    expectErrorCode(
      () => applyPokerAction(flop, bb, { type: 'bet', amount: 100 }, 1_300),
      'INVALID_ACTION',
    )
    const bet = applyPokerAction(flop, bb, { type: 'bet', amount: 200 }, 1_300)
    expect(bet.currentBet).toBe(200)
    expect(bet.lastFullRaiseSize).toBe(200)
    const other = bet.actorIndex === 0 ? 'p1' : 'p2'
    expect(getLegalActions(bet, other).minBetOrRaiseTo).toBe(400)
    expectErrorCode(
      () => applyPokerAction(bet, other, { type: 'raise', amount: 350 }, 1_400),
      'INVALID_ACTION',
    )
    const raised = applyPokerAction(bet, other, { type: 'raise', amount: 400 }, 1_400)
    expect(raised.currentBet).toBe(400)
    expect(raised.lastFullRaiseSize).toBe(200)
  })

  it('incomplete all-in raise menaikkan currentBet tanpa membuka ulang raise', () => {
    // Dealer rotate 2 -> 0; SB index 1 punya 250 chip; UTG index 0.
    const crafted = makeCraftedState([1000, 250, 1000], { dealerIndex: 2 })
    const started = startNextHand(crafted, 1_000, fixedRandom)
    const called = applyPokerAction(started, 'p1', { type: 'call' }, 1_100)
    expect(called.actorIndex).toBe(1)

    const sbLegal = getLegalActions(called, 'p2')
    expect(sbLegal.isAllInOnly).toBe(true)
    expect(sbLegal.minBetOrRaiseTo).toBe(250)
    expect(sbLegal.maxBetOrRaiseTo).toBe(250)
    const allIn = applyPokerAction(called, 'p2', { type: 'all_in' }, 1_200)
    expect(allIn.currentBet).toBe(250)
    expect(allIn.lastFullRaiseSize).toBe(200)
    expect(allIn.lastFullRaiseSeq).toBe(0)
    expect(allIn.raiseSeq).toBe(1)
    expect(allIn.players[1]?.allIn).toBe(true)

    const bbLegal = getLegalActions(allIn, 'p3')
    expect(bbLegal.canRaise).toBe(true)
    expect(bbLegal.canCall).toBe(true)
    expect(bbLegal.toCall).toBe(50)
    expect(bbLegal.minBetOrRaiseTo).toBe(450)
    const bbCall = applyPokerAction(allIn, 'p3', { type: 'call' }, 1_300)
    expect(bbCall.actorIndex).toBe(0)

    const utgLegal = getLegalActions(bbCall, 'p1')
    expect(utgLegal.canCall).toBe(true)
    expect(utgLegal.canCheck).toBe(false)
    expect(utgLegal.toCall).toBe(50)
    expect(utgLegal.canRaise).toBe(false)
    expect(utgLegal.canAllIn).toBe(false)
    expectErrorCode(
      () => applyPokerAction(bbCall, 'p1', { type: 'raise', amount: 450 }, 1_400),
      'INVALID_ACTION',
    )
    expectErrorCode(
      () => applyPokerAction(bbCall, 'p1', { type: 'all_in' }, 1_400),
      'INVALID_ACTION',
    )
    const flop = applyPokerAction(bbCall, 'p1', { type: 'call' }, 1_400)
    expect(flop.phase).toBe('flop')
    expect(flop.players[0]?.committed).toBe(250)
    expect(flop.players[1]?.committed).toBe(250)
    expect(flop.players[2]?.committed).toBe(250)
  })

  it('pemain yang belum bertindak tetap boleh raise penuh setelah incomplete all-in', () => {
    const crafted = makeCraftedState([1000, 250, 1000], { dealerIndex: 2 })
    const started = startNextHand(crafted, 1_000, fixedRandom)
    const called = applyPokerAction(started, 'p1', { type: 'call' }, 1_100)
    const allIn = applyPokerAction(called, 'p2', { type: 'all_in' }, 1_200)
    const raised = applyPokerAction(allIn, 'p3', { type: 'raise', amount: 450 }, 1_300)
    expect(raised.raiseSeq).toBe(2)
    expect(raised.lastFullRaiseSeq).toBe(2)
    expect(raised.lastFullRaiseSize).toBe(200)
    expect(raised.actorIndex).toBe(0)
    const utgLegal = getLegalActions(raised, 'p1')
    expect(utgLegal.canRaise).toBe(true)
    expect(utgLegal.minBetOrRaiseTo).toBe(650)
    expect(utgLegal.toCall).toBe(250)
  })

  it('semua pemain all-in dengan nominal berbeda membentuk side pot yang benar', () => {
    const settings: PokerSettings = {
      totalChips: 6_000,
      smallBlind: 100,
      bigBlind: 200,
      turnSeconds: 30,
    }
    const base = createPokerLobby(settings, PLAYERS)
    const crafted: PokerState = {
      ...base,
      phase: 'hand_over',
      handNumber: 1,
      dealerIndex: 2,
      players: base.players.map((player, index) => ({
        ...player,
        chips: [500, 1_000, 1_500, 3_000][index] ?? 0,
        inHand: true,
      })),
    }
    const started = startNextHand(crafted, 1_000, fixedRandom)
    // Rotasi dealer 2 -> 3; SB p1 (500); BB p2 (1000); UTG p3 (1500); CO p4 (3000).
    expect(started.dealerIndex).toBe(3)
    expect(started.actorIndex).toBe(2)
    const p3Call = applyPokerAction(started, 'p3', { type: 'call' }, 1_100)
    const p4Call = applyPokerAction(p3Call, 'p4', { type: 'call' }, 1_200)
    const p1AllIn = applyPokerAction(p4Call, 'p1', { type: 'all_in' }, 1_300)
    const p2AllIn = applyPokerAction(p1AllIn, 'p2', { type: 'all_in' }, 1_400)
    const p3AllIn = applyPokerAction(p2AllIn, 'p3', { type: 'all_in' }, 1_500)
    const p4CallAllIn = applyPokerAction(p3AllIn, 'p4', { type: 'call' }, 1_600)
    expect(p4CallAllIn.actorIndex).toBe(-1)
    expect(p4CallAllIn.runoutStepAt).toBe(1_600 + 1_200)
    let state = p4CallAllIn
    for (let i = 0; i < 4; i += 1) {
      state = advancePokerRunout(state, (state.runoutStepAt ?? 0) + 1_200)
    }
    expect(state.handResult?.reason).toBe('showdown')
    expect(state.handResult?.totalPot).toBe(4_500)
    expect(state.handResult?.refunds).toEqual([])
    const pots = state.handResult?.pots ?? []
    expect(pots).toHaveLength(3)
    expect(pots[0]).toEqual(
      expect.objectContaining({ amount: 2_000, eligiblePlayerIds: ['p1', 'p2', 'p3', 'p4'] }),
    )
    expect(pots[1]).toEqual(
      expect.objectContaining({ amount: 1_500, eligiblePlayerIds: ['p2', 'p3', 'p4'] }),
    )
    expect(pots[2]).toEqual(
      expect.objectContaining({ amount: 1_000, eligiblePlayerIds: ['p3', 'p4'] }),
    )
    const totalChipsAfter = state.players.reduce((sum, player) => sum + player.chips, 0)
    expect(totalChipsAfter).toBe(6_000)
  })
})

describe('timeout dan runout otomatis', () => {
  it('timeout saat toCall > 0 otomatis fold', () => {
    const state = startPokerGame(makeLobby(3), 1_000, fixedRandom)
    const before = applyPokerTimeout(state, state.turnDeadline ?? 0)
    expect(before.players[0]?.folded).toBe(true)
    expect(before.actorIndex).toBe(1)
    const early = applyPokerTimeout(state, (state.turnDeadline ?? 0) - 1)
    expect(early).toBe(state)
  })

  it('timeout saat toCall 0 otomatis check', () => {
    const settings: PokerSettings = {
      totalChips: 2_000,
      smallBlind: 100,
      bigBlind: 200,
      turnSeconds: 30,
    }
    const started = startPokerGame(makeLobby(2, settings), 1_000, fixedRandom)
    const called = applyPokerAction(started, 'p1', { type: 'call' }, 1_100)
    const flop = applyPokerAction(called, 'p2', { type: 'check' }, 1_200)
    expect(flop.actorIndex).toBe(1)
    const autoChecked = applyPokerTimeout(flop, flop.turnDeadline ?? 0)
    expect(autoChecked.phase).toBe('flop')
    expect(autoChecked.actorIndex).toBe(0)
    expect(autoChecked.players[1]?.actedThisStreet).toBe(true)
    const totalChips =
      autoChecked.players.reduce((sum, player) => sum + player.chips + player.committed, 0)
    expect(totalChips).toBe(2_000)
  })

  it('all-in heads-up: runout flop, turn, river bertahap lalu showdown / game over', () => {
    const settings: PokerSettings = {
      totalChips: 2_000,
      smallBlind: 100,
      bigBlind: 200,
      turnSeconds: 30,
    }
    const started = startPokerGame(makeLobby(2, settings), 1_000, fixedRandom)
    const shoved = applyPokerAction(started, 'p1', { type: 'all_in' }, 1_100)
    expect(shoved.actorIndex).toBe(1)
    expect(getLegalActions(shoved, 'p2').toCall).toBe(800)
    const called = applyPokerAction(shoved, 'p2', { type: 'call' }, 1_200)
    expect(called.actorIndex).toBe(-1)
    expect(called.turnDeadline).toBeNull()
    expect(called.runoutStepAt).toBe(1_200 + 1_200)

    const flop = advancePokerRunout(called, 2_400)
    expect(flop.phase).toBe('flop')
    expect(flop.communityCards).toHaveLength(3)
    expect(flop.burnCards).toHaveLength(1)
    const turn = advancePokerRunout(flop, 3_600)
    expect(turn.phase).toBe('turn')
    expect(turn.communityCards).toHaveLength(4)
    expect(turn.burnCards).toHaveLength(2)
    const river = advancePokerRunout(turn, 4_800)
    expect(river.phase).toBe('river')
    expect(river.communityCards).toHaveLength(5)
    expect(river.burnCards).toHaveLength(3)
    const showdown = advancePokerRunout(river, 6_000)
    expect(showdown.handResult?.reason).toBe('showdown')
    expect(showdown.handResult?.hands).toHaveLength(2)
    expect(showdown.handResult?.totalPot).toBe(2_000)
    expect(showdown.phase).toBe('game_over')
    expect(showdown.autoNextHandAt).toBeNull()
    const chips = showdown.players.map((player) => player.chips).sort((a, b) => a - b)
    expect(chips).toEqual([0, 2_000])
    expect(
      showdown.players.every((player: PokerPlayerState) => player.chips === 0 || player.chips === 2_000),
    ).toBe(true)
  })
})
