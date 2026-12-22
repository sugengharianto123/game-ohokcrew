import { useCallback, useEffect, useReducer, useState } from 'react'
import GameHeader from './components/GameHeader'
import LeaderboardDialog from './components/LeaderboardDialog'
import ProofScreen from './components/ProofScreen'
import ResultScreen from './components/ResultScreen'
import SetupScreen from './components/SetupScreen'
import StandingsScreen from './components/StandingsScreen'
import ThinkingScreen from './components/ThinkingScreen'
import { createRoundDeals } from './game/deals'
import { createInitialState, gameReducer } from './game/reducer'
import { loadGame, saveGame } from './game/storage'
import type { GameState } from './game/types'
import { ROUNDS_PER_GAME } from './logic/deck'

function initGame(): GameState {
  return loadGame() ?? createInitialState()
}

export default function App() {
  const [state, dispatch] = useReducer(gameReducer, undefined, initGame)
  const leaderboardKey = `${state.phase}:${state.roundIndex}`
  // Simpan kunci tahap/ronde saat leaderboard dibuka; otomatis tertutup ketika tahap/ronde berubah.
  const [openLeaderboardKey, setOpenLeaderboardKey] = useState<string | null>(null)
  const leaderboardOpen = openLeaderboardKey === leaderboardKey && state.phase !== 'setup'
  const closeLeaderboard = useCallback(() => setOpenLeaderboardKey(null), [])

  useEffect(() => {
    saveGame(state)
  }, [state])

  const proofPlayerId = state.proof?.queue[state.proof.index]
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [state.phase, state.roundIndex, proofPlayerId])

  const currentDeal = state.remainingRounds[0]

  return (
    <div className="app">
      <main className="shell">
        {state.phase === 'setup' ? (
          <SetupScreen
            onStart={(names) =>
              dispatch({ type: 'START_GAME', names, rounds: createRoundDeals() })
            }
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
          phase={state.phase}
          players={state.players}
          outcomes={state.outcomes}
          roundIndex={state.roundIndex}
          onClose={closeLeaderboard}
        />
      )}
    </div>
  )
}
