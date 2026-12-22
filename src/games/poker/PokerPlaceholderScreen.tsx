import GameIcon from '../../components/GameIcon'

interface PokerPlaceholderScreenProps {
  onBack: () => void
  onPlayRolikuran: () => void
}

export default function PokerPlaceholderScreen({
  onBack,
  onPlayRolikuran,
}: PokerPlaceholderScreenProps) {
  return (
    <div className="app">
      <main className="shell">
        <section className="screen soon-screen">
          <button type="button" className="back-link" onClick={onBack}>
            <span aria-hidden="true">←</span> Menu
          </button>

          <header className="soon-hero">
            <span className="soon-hero__icon">
              <GameIcon id="poker" />
            </span>
            <p className="eyebrow">Game berikutnya</p>
            <h2 className="soon-hero__title">Poker</h2>
            <span className="soon-badge">Segera hadir</span>
            <p className="lede">
              Meja poker sedang disiapkan. Nanti game ini punya alur sendiri dan bisa dipilih
              dari menu utama.
            </p>
          </header>

          <div className="panel soon-panel">
            <p className="soon-panel__note">
              Sementara menunggu meja poker siap, main <strong>Rolikuran</strong> dulu, yuk.
            </p>
            <div className="soon-actions">
              <button
                type="button"
                className="btn btn--primary btn--block btn--large"
                onClick={onPlayRolikuran}
              >
                Main Rolikuran
              </button>
              <button type="button" className="btn btn--ghost btn--block" onClick={onBack}>
                Kembali ke Menu
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
