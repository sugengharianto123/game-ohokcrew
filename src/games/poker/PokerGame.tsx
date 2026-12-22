import { useState } from 'react'
import PokerEntryScreen from './components/PokerEntryScreen'
import PokerGameOverScreen from './components/PokerGameOverScreen'
import PokerLobbyScreen from './components/PokerLobbyScreen'
import PokerTableScreen from './components/PokerTableScreen'
import {
  hasPokerGameParam,
  loadPokerSession,
  readPokerRoomCodeFromUrl,
  setPokerRoomInUrl,
} from './online/session'
import { isPokerOnlineConfigured, usePokerRoom } from './online/usePokerRoom'
import type { PokerSettings } from './types'

interface PokerGameProps {
  onBackToMenu: () => void
}

export default function PokerGame({ onBackToMenu }: PokerGameProps) {
  const online = usePokerRoom()
  const [initialRoomCode] = useState(() => readPokerRoomCodeFromUrl())
  const [attemptingInitialReconnect, setAttemptingInitialReconnect] = useState(() => {
    if (!isPokerOnlineConfigured || !hasPokerGameParam()) return false
    const urlCode = readPokerRoomCodeFromUrl()
    const saved = loadPokerSession()
    return urlCode !== null && saved !== null && saved.roomCode === urlCode
  })

  const snapshot = online.snapshot
  const phase = snapshot?.game.phase ?? null
  const isTable =
    snapshot !== null &&
    phase !== 'lobby' &&
    phase !== 'game_over'
  const showReconnect =
    snapshot === null &&
    (online.status === 'reconnecting' ||
      (online.status === 'idle' && attemptingInitialReconnect))

  function handleStart(settingsToApply: PokerSettings | null) {
    if (settingsToApply !== null) {
      online.send({ type: 'update_settings', settings: settingsToApply })
    }
    online.send({ type: 'start_game' })
  }

  function handleLeave() {
    setAttemptingInitialReconnect(false)
    online.leaveRoom()
  }

  function handleClearError() {
    setAttemptingInitialReconnect(false)
    online.clearError()
  }

  function handleBackToMenu() {
    if (online.snapshot === null) setPokerRoomInUrl(null)
    onBackToMenu()
  }

  function handleCreateRoom(name: string) {
    setAttemptingInitialReconnect(false)
    void online.createRoom(name)
  }

  function handleJoinRoom(roomCode: string, name: string) {
    setAttemptingInitialReconnect(false)
    void online.joinRoom(roomCode, name)
  }

  let content
  if (snapshot !== null) {
    if (snapshot.game.phase === 'lobby') {
      content = (
        <PokerLobbyScreen
          snapshot={snapshot}
          selfMemberId={online.selfMemberId}
          isHost={online.isHost}
          status={online.status}
          onUpdateSettings={(settings) =>
            online.send({ type: 'update_settings', settings })
          }
          onStart={handleStart}
          onLeave={handleLeave}
        />
      )
    } else if (snapshot.game.phase === 'game_over') {
      content = (
        <PokerGameOverScreen
          snapshot={snapshot}
          selfMemberId={online.selfMemberId}
          isHost={online.isHost}
          status={online.status}
          onPlayAgain={() => online.send({ type: 'play_again' })}
          onBackToLobby={() => online.send({ type: 'back_to_lobby' })}
          onLeave={handleLeave}
        />
      )
    } else {
      content = (
        <PokerTableScreen
          snapshot={snapshot}
          selfMemberId={online.selfMemberId}
          isHost={online.isHost}
          status={online.status}
          clockOffsetMs={online.clockOffsetMs}
          onAction={(action) => online.send({ type: 'action', action })}
          onNextHand={() => online.send({ type: 'next_hand' })}
          onBackToLobby={() => online.send({ type: 'back_to_lobby' })}
          onLeave={handleLeave}
        />
      )
    }
  } else if (showReconnect) {
    content = (
      <section className="screen poker-reconnect">
        <span className="poker-reconnect__spinner" aria-hidden="true" />
        <p className="eyebrow">Poker Online</p>
        <h1>Menyambungkan kembali…</h1>
        <p className="lede">
          Mengembalikan kursi, chip, dan kartumu
          {initialRoomCode !== null ? ` di meja ${initialRoomCode}` : ''}.
        </p>
        <button
          type="button"
          className="btn btn--ghost btn--block"
          onClick={() => {
            handleLeave()
            handleBackToMenu()
          }}
        >
          Batalkan &amp; Kembali ke Menu
        </button>
      </section>
    )
  } else {
    content = (
      <PokerEntryScreen
        initialRoomCode={initialRoomCode}
        status={online.status}
        error={online.error}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onClearError={handleClearError}
        onBackToMenu={handleBackToMenu}
      />
    )
  }

  return (
    <div className="app">
      <main className={`shell ${isTable ? 'poker-shell--table' : ''}`}>{content}</main>
      {snapshot !== null && online.error !== null && (
        <div className="poker-toast" role="alert">
          <span>{online.error}</span>
          <button
            type="button"
            className="poker-toast__close"
            onClick={handleClearError}
            aria-label="Tutup pesan kesalahan"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  )
}
