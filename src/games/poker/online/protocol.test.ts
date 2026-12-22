import { describe, expect, it } from 'vitest'
import { createPokerLobby, startPokerGame } from '../logic/engine'
import type { Card, Suit } from '../../../logic/deck'
import type { PokerSettings } from '../types'
import {
  MAX_POKER_NAME_LENGTH,
  generatePokerRoomCode,
  isValidPokerAction,
  isValidPokerRoomCode,
  normalizePokerName,
  parsePokerSettings,
  sanitizePokerStateForMember,
  validatePokerName,
} from './protocol'

const SETTINGS: PokerSettings = {
  totalChips: 3000,
  smallBlind: 100,
  bigBlind: 200,
  turnSeconds: 30,
}

function makeCard(rank: number, suit: Suit): Card {
  return { id: `${suit}-${rank}`, suit, rank, value: 0 }
}

const HOLE = [
  makeCard(1, 'spades'),
  makeCard(13, 'spades'),
]

describe('protokol poker: validasi & util', () => {
  it('generatePokerRoomCode menghasilkan kode 5 karakter yang valid', () => {
    const code = generatePokerRoomCode()
    expect(code).toHaveLength(5)
    expect(isValidPokerRoomCode(code)).toBe(true)
    expect(isValidPokerRoomCode('ABCDO')).toBe(false)
    expect(isValidPokerRoomCode('ABCD1')).toBe(false)
    expect(generatePokerRoomCode(() => 0.99)).toHaveLength(5)
  })

  it('normalisasi dan validasi nama', () => {
    expect(normalizePokerName('  Ani   Budi  ')).toBe('Ani Budi')
    expect(validatePokerName('   ', [])).not.toBeNull()
    expect(validatePokerName('a'.repeat(MAX_POKER_NAME_LENGTH + 1), [])).not.toBeNull()
    expect(validatePokerName('ani', ['Ani'])).not.toBeNull()
    expect(validatePokerName('Budi', ['Ani'])).toBeNull()
  })

  it('parsePokerSettings hanya menerima angka yang sah', () => {
    expect(parsePokerSettings({ ...SETTINGS })).toEqual(SETTINGS)
    expect(parsePokerSettings({ ...SETTINGS, totalChips: 999 })).toBeNull()
    expect(parsePokerSettings({ ...SETTINGS, totalChips: 1000.5 })).toBeNull()
    expect(parsePokerSettings({ ...SETTINGS, bigBlind: 50 })).toBeNull()
    expect(parsePokerSettings({ ...SETTINGS, turnSeconds: 31 })).toBeNull()
    expect(parsePokerSettings({ ...SETTINGS, totalChips: '3000' })).toBeNull()
    expect(parsePokerSettings(null)).toBeNull()
  })

  it('isValidPokerAction memeriksa bentuk aksi dan nominal', () => {
    expect(isValidPokerAction({ type: 'fold' })).toBe(true)
    expect(isValidPokerAction({ type: 'check' })).toBe(true)
    expect(isValidPokerAction({ type: 'call' })).toBe(true)
    expect(isValidPokerAction({ type: 'all_in' })).toBe(true)
    expect(isValidPokerAction({ type: 'bet', amount: 200 })).toBe(true)
    expect(isValidPokerAction({ type: 'raise', amount: 400.5 })).toBe(false)
    expect(isValidPokerAction({ type: 'raise', amount: -1 })).toBe(false)
    expect(isValidPokerAction({ type: 'raise', amount: Number.NaN })).toBe(false)
    expect(isValidPokerAction({ type: 'bet' })).toBe(false)
    expect(isValidPokerAction({ type: 'unknown' })).toBe(false)
    expect(isValidPokerAction(null)).toBe(false)
  })
})

describe('sanitasi snapshot per pemain', () => {
  it('tidak pernah mengirim deck, burnCards, atau holeCards lawan saat hand berjalan', () => {
    const lobby = createPokerLobby(SETTINGS, [
      { id: 'm1', name: 'Ani' },
      { id: 'm2', name: 'Budi' },
      { id: 'm3', name: 'Citra' },
    ])
    const started = startPokerGame(lobby, 1_000, () => 0)
    const state = { ...started, burnCards: [makeCard(2, 'clubs')] }
    const client = sanitizePokerStateForMember(state, 'm1')

    expect('deck' in client).toBe(false)
    expect('burnCards' in client).toBe(false)
    const serialized = JSON.stringify(client)
    expect(serialized.includes('"deck"')).toBe(false)
    expect(serialized.includes('"burnCards"')).toBe(false)

    expect(client.players[0]?.holeCards).toHaveLength(2)
    expect(client.players[0]?.holeCards).toEqual(state.players[0]?.holeCards)
    expect(client.players[1]?.holeCards).toBeNull()
    expect(client.players[2]?.holeCards).toBeNull()
    expect(client.players[1]?.hasCards).toBe(true)
  })

  it('legalActions dihitung untuk viewer dan hanya aktif saat gilirannya', () => {
    const lobby = createPokerLobby(SETTINGS, [
      { id: 'm1', name: 'Ani' },
      { id: 'm2', name: 'Budi' },
      { id: 'm3', name: 'Citra' },
    ])
    const state = startPokerGame(lobby, 1_000, () => 0)
    const viewerActive = sanitizePokerStateForMember(state, 'm1')
    expect(viewerActive.legalActions.isTurn).toBe(true)
    expect(viewerActive.legalActions.toCall).toBe(200)
    expect(viewerActive.legalActions.canCall).toBe(true)

    const viewerWaiting = sanitizePokerStateForMember(state, 'm2')
    expect(viewerWaiting.legalActions.isTurn).toBe(false)
    expect(viewerWaiting.legalActions.toCall).toBe(0)
    expect(viewerWaiting.legalActions.canFold).toBe(false)
  })

  it('saat showdown hanya membuka holeCards pemain non-fold yang ikut showdown', () => {
    const lobby = createPokerLobby(SETTINGS, [
      { id: 'm1', name: 'Ani' },
      { id: 'm2', name: 'Budi' },
      { id: 'm3', name: 'Citra' },
    ])
    const base = startPokerGame(lobby, 1_000, () => 0)
    const showdownState = {
      ...base,
      phase: 'showdown' as const,
      communityCards: [
        makeCard(2, 'hearts'),
        makeCard(7, 'diamonds'),
        makeCard(9, 'clubs'),
        makeCard(11, 'spades'),
        makeCard(12, 'hearts'),
      ],
      players: base.players.map((player, index) => ({
        ...player,
        holeCards: [HOLE[0] as Card, HOLE[1] as Card],
        folded: index === 2,
      })),
    }
    const viewer = sanitizePokerStateForMember(showdownState, 'm1')
    expect(viewer.players[0]?.holeCards).toHaveLength(2)
    expect(viewer.players[1]?.holeCards).toHaveLength(2)
    expect(viewer.players[2]?.holeCards).toBeNull()
    expect(viewer.players[2]?.folded).toBe(true)
  })

  it('saat hand_over (menang fold) holeCards lawan tetap disembunyikan', () => {
    const lobby = createPokerLobby(SETTINGS, [
      { id: 'm1', name: 'Ani' },
      { id: 'm2', name: 'Budi' },
    ])
    const settings: PokerSettings = {
      totalChips: 2000,
      smallBlind: 100,
      bigBlind: 200,
      turnSeconds: 30,
    }
    const twoPlayerLobby = createPokerLobby(settings, lobby.players)
    const base = startPokerGame(twoPlayerLobby, 1_000, () => 0)
    const handOverState = {
      ...base,
      phase: 'hand_over' as const,
      players: base.players.map((player) => ({
        ...player,
        holeCards: [HOLE[0] as Card, HOLE[1] as Card],
      })),
    }
    const viewer = sanitizePokerStateForMember(handOverState, 'm1')
    expect(viewer.players[0]?.holeCards).toHaveLength(2)
    expect(viewer.players[1]?.holeCards).toBeNull()
  })

  it('game_over dari showdown tidak membuka holeCards lawan (hanya phase showdown)', () => {
    const lobby = createPokerLobby(SETTINGS, [
      { id: 'm1', name: 'Ani' },
      { id: 'm2', name: 'Budi' },
    ])
    const settings: PokerSettings = {
      totalChips: 2000,
      smallBlind: 100,
      bigBlind: 200,
      turnSeconds: 30,
    }
    const base = startPokerGame(createPokerLobby(settings, lobby.players), 1_000, () => 0)
    const finished = {
      ...base,
      phase: 'game_over' as const,
      players: base.players.map((player) => ({
        ...player,
        holeCards: [HOLE[0] as Card, HOLE[1] as Card],
      })),
    }
    const viewer = sanitizePokerStateForMember(finished, 'm1')
    expect(viewer.players[0]?.holeCards).toHaveLength(2)
    expect(viewer.players[1]?.holeCards).toBeNull()
  })
})
