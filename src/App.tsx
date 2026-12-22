import { useMemo, useState } from 'react'
import GameMenuScreen from './components/GameMenuScreen'
import { loadGame } from './game/storage'
import type { GameId } from './games/catalog'
import PokerPlaceholderScreen from './games/poker/PokerPlaceholderScreen'
import RolikuranGame from './games/rolikuran/RolikuranGame'
import { readRoomCodeFromUrl } from './online/session'

type View = 'menu' | GameId

function initialView(): View {
  // Tautan undangan ?room=KODE langsung membuka Rolikuran mode online.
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
    return (
      <PokerPlaceholderScreen
        onBack={() => setView('menu')}
        onPlayRolikuran={() => setView('rolikuran')}
      />
    )
  }

  return (
    <div className="app">
      <main className="shell">
        <GameMenuScreen onSelect={setView} resumeGameId={resumeGameId} />
      </main>
    </div>
  )
}
