import { useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import GameHeader from '../../components/GameHeader'
import LeaderboardDialog from '../../components/LeaderboardDialog'
import OnlineLobbyScreen from '../../components/OnlineLobbyScreen'
import ProofScreen from '../../components/ProofScreen'
import ResultScreen from '../../components/ResultScreen'
import SetupScreen from '../../components/SetupScreen'
import StandingsScreen from '../../components/StandingsScreen'
import ThinkingScreen from '../../components/ThinkingScreen'
import { createRoundDeals } from '../../game/deals'
import { createInitialState, gameReducer } from '../../game/reducer'
import type { GameAction } from '../../game/reducer'
import { loadGame, saveGame } from '../../game/storage'
import type { GameState } from '../../game/types'
import { ROUNDS_PER_GAME } from '../../logic/deck'
import { readRoomCodeFromUrl } from '../../online/session'
import { useOnlineRoom } from '../../online/useOnlineRoom'

interface RolikuranGameProps {
  onBackToMenu: () => void
}

function initGame(): GameState {
  return loadGame() ?? createInitialState()
}

export default function RolikuranGame({ onBackToMenu }: RolikuranGameProps) {
  const [state, dispatch] = useReducer(gameReducer, undefined, initGame)
  const online = useOnlineRoom()
  const onlineSnap = online.snapshot
  const isOnline = onlineSnap !== null
  const [initialRoomCode] = useState(() => readRoomCodeFromUrl())

  const activePhase = onlineSnap !== null ? onlineSnap.game.phase : state.phase
  const activeRoundIndex = onlineSnap !== null ? onlineSnap.game.roundIndex : state.roundIndex
  const activePlayers = onlineSnap !== null ? onlineSnap.game.players : state.players
  const activeOutcomes = onlineSnap !== null ? onlineSnap.game.outcomes : state.outcomes
  const activeProof = onlineSnap !== null ? onlineSnap.game.proof : state.proof
  const leaderboardKey = `${activePhase}:${activeRoundIndex}`

  // Simpan kunci tahap/ronde saat leaderboard dibuka; otomatis tertutup ketika tahap/ronde berubah.
  const [openLeaderboardKey, setOpenLeaderboardKey] = useState<string | null>(null)
  const leaderboardOpen = openLeaderboardKey === leaderboardKey && activePhase !== 'setup'
  const closeLeaderboard = useCallback(() => setOpenLeaderboardKey(null), [])

  // Hanya simpan state lokal (jangan timpa dengan state online).
  useEffect(() => {
    if (!isOnline) {
      saveGame(state)
    }
  }, [isOnline, state])

  const proofPlayerId = activeProof?.queue[activeProof.index]
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [activePhase, activeRoundIndex, proofPlayerId])

  const connectedPlayerIds = useMemo(() => {
    const set = new Set<string>()
    if (online.snapshot !== null) {
      for (const member of online.snapshot.members) {
        if (member.connected && member.seatPlayerId !== null) {
          set.add(member.seatPlayerId)
        }
      }
    }
    return set
  }, [online.snapshot])

  const onlineDispatch = useCallback(
    (action: GameAction) => {
      switch (action.type) {
        case 'START_PROOF':
          online.send({ type: 'start_proof' })
          break
        case 'TAP_CARD':
          online.send({ type: 'tap_card', cardId: action.cardId })
          break
        case 'SELECT_OPERATOR':
          online.send({ type: 'select_operator', operator: action.operator })
          break
        case 'UNDO':
          online.send({ type: 'undo' })
          break
        case 'RESET_PROOF':
          online.send({ type: 'reset_proof' })
          break
        case 'SURRENDER_PROOF':
          online.send({ type: 'surrender_proof' })
          break
        case 'NEXT_PROVER':
          online.send({ type: 'next_prover' })
          break
        case 'SKIP_ROUND':
          online.send({ type: 'skip_round' })
          break
        default:
          break
      }
    },
    [online],
  )

  if (isOnline && online.snapshot !== null) {
    const snap = online.snapshot
    const game = snap.game
    const onlineCount = snap.members.filter((m) => m.connected).length
    const isMyTurn =
      game.phase === 'proof' &&
      game.proof !== null &&
      online.selfPlayerId !== null &&
      game.proof.queue[game.proof.index] === online.selfPlayerId

    return (
      <div className="app">
        <main className="shell">
          {game.phase === 'setup' ? (
            <OnlineLobbyScreen
              snapshot={snap}
              selfMemberId={online.selfMemberId}
              isHost={online.isHost}
              connectionStatus={online.status}
              onStart={() => online.send({ type: 'start_game' })}
              onLeave={online.leaveRoom}
            />
          ) : (
            <>
              <GameHeader
                phase={game.phase}
                roundIndex={game.roundIndex}
                onOpenLeaderboard={() => setOpenLeaderboardKey(leaderboardKey)}
                roomBadge={{
                  roomCode: snap.roomCode,
                  onlineCount,
                  onLeave: online.leaveRoom,
                  onBackToLobby: online.isHost
                    ? () => online.send({ type: 'back_to_lobby' })
                    : undefined,
                }}
              />

              {game.phase === 'thinking' && game.currentCards !== null && (
                <ThinkingScreen
                  players={game.players}
                  cards={game.currentCards}
                  pressOrder={game.pressOrder}
                  unsolvable={game.unsolvable}
                  onPress={() => online.send({ type: 'buzz' })}
                  onCancelPress={() => {}}
                  onFinishThinking={() => online.send({ type: 'finish_thinking' })}
                  onSurrenderAll={() => online.send({ type: 'surrender_all' })}
                  onSkipRound={() => online.send({ type: 'skip_round' })}
                  online={{
                    selfPlayerId: online.selfPlayerId,
                    isHost: online.isHost,
                    connectedPlayerIds,
                    onBuzz: () => online.send({ type: 'buzz' }),
                  }}
                />
              )}

              {game.phase === 'proof' && game.proof !== null && (
                <ProofScreen
                  proof={game.proof}
                  players={game.players}
                  unsolvable={game.unsolvable}
                  onSkipRound={() => online.send({ type: 'skip_round' })}
                  dispatch={onlineDispatch}
                  online={{
                    isMyTurn,
                    isHost: online.isHost,
                    clockOffsetMs: online.clockOffsetMs,
                  }}
                />
              )}

              {game.phase === 'result' && game.lastResult !== null && (
                <ResultScreen
                  result={game.lastResult}
                  players={game.players}
                  totalRounds={ROUNDS_PER_GAME}
                  onNext={() => online.send({ type: 'next_round' })}
                  online={{ isHost: online.isHost }}
                />
              )}

              {game.phase === 'standings' && (
                <StandingsScreen
                  players={game.players}
                  onPlayAgain={() => online.send({ type: 'play_again' })}
                  onNewPlayers={() => online.send({ type: 'back_to_lobby' })}
                  online={{
                    isHost: online.isHost,
                    onLeaveRoom: online.leaveRoom,
                  }}
                />
              )}
            </>
          )}
        </main>

        {leaderboardOpen && (
          <LeaderboardDialog
            phase={game.phase}
            players={game.players}
            outcomes={game.outcomes}
            roundIndex={game.roundIndex}
            onClose={closeLeaderboard}
          />
        )}
      </div>
    )
  }

  const currentDeal = state.remainingRounds[0]

  return (
    <div className="app">
      <main className="shell">
        {state.phase === 'setup' ? (
          <SetupScreen
            onBackToMenu={onBackToMenu}
            onStart={(names) =>
              dispatch({ type: 'START_GAME', names, rounds: createRoundDeals() })
            }
            online={{
              initialRoomCode,
              status: online.status,
              error: online.error,
              onCreateRoom: (name) => {
                void online.createRoom(name)
              },
              onJoinRoom: (roomCode, name) => {
                void online.joinRoom(roomCode, name)
              },
              onClearError: online.clearError,
            }}
          />
        ) : (
          <>
            <GameHeader
              phase={state.phase}
              roundIndex={state.roundIndex}
              onOpenLeaderboard={() => setOpenLeaderboardKey(leaderboardKey)}
            />

            {state.phase === 'thinking' && currentDeal !== undefined && (
              <ThinkingScreen
                players={state.players}
                cards={currentDeal.cards}
                pressOrder={state.pressOrder}
                unsolvable={currentDeal.solution === null}
                onPress={(playerId) => dispatch({ type: 'PRESS_PLAYER', playerId })}
                onCancelPress={() => dispatch({ type: 'CANCEL_LAST_PRESS' })}
                onFinishThinking={() => dispatch({ type: 'FINISH_THINKING' })}
                onSurrenderAll={() => dispatch({ type: 'SURRENDER_ALL' })}
                onSkipRound={() => dispatch({ type: 'SKIP_ROUND' })}
              />
            )}

            {state.phase === 'proof' && state.proof !== null && (
              <ProofScreen
                proof={state.proof}
                players={state.players}
                unsolvable={currentDeal?.solution === null}
                onSkipRound={() => dispatch({ type: 'SKIP_ROUND' })}
                dispatch={dispatch}
              />
            )}

            {state.phase === 'result' && state.lastResult !== null && (
              <ResultScreen
                result={state.lastResult}
                players={state.players}
                totalRounds={ROUNDS_PER_GAME}
                onNext={() => dispatch({ type: 'NEXT_ROUND' })}
              />
            )}

            {state.phase === 'standings' && (
              <StandingsScreen
                players={state.players}
                onPlayAgain={() =>
                  dispatch({ type: 'PLAY_AGAIN', rounds: createRoundDeals() })
                }
                onNewPlayers={() => dispatch({ type: 'BACK_TO_SETUP' })}
              />
            )}
          </>
        )}
      </main>

      {leaderboardOpen && (
        <LeaderboardDialog
          phase={activePhase}
          players={activePlayers}
          outcomes={activeOutcomes}
          roundIndex={activeRoundIndex}
          onClose={closeLeaderboard}
        />
      )}
    </div>
  )
}
