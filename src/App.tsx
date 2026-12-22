import { useMemo, useState } from 'react'
import GameMenuScreen from './components/GameMenuScreen'
import { loadGame } from './game/storage'
import type { GameId } from './games/catalog'
import PokerGame from './games/poker/PokerGame'
import { hasPokerGameParam } from './games/poker/online/session'
import RolikuranGame from './games/rolikuran/RolikuranGame'
import { readRoomCodeFromUrl } from './online/session'

type View = 'menu' | GameId

function initialView(): View {
  // ?game=poker membuka Poker; tautan lama ?room=KODE tetap membuka Rolikuran.
  if (hasPokerGameParam()) return 'poker'
  return readRoomCodeFromUrl() !== null ? 'rolikuran' : 'menu'
}

export default function App() {
  const [view, setView] = useState<View>(initialView)

  const resumeGameId = useMemo<GameId | null>(() => {
    if (view !== 'menu') return null
    return loadGame() !== null ? 'rolikuran' : null
  }, [view])

  if (view === 'rolikuran') {
    return <RolikuranGame onBackToMenu={() => setView('menu')} />
  }

  if (view === 'poker') {
    return <PokerGame onBackToMenu={() => setView('menu')} />
  }

  return (
    <div className="app">
      <main className="shell">
        <GameMenuScreen onSelect={setView} resumeGameId={resumeGameId} />
      </main>
    </div>
  )
}
