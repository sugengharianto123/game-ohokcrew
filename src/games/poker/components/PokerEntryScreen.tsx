import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import {
  MAX_POKER_NAME_LENGTH,
  isValidPokerRoomCode,
  normalizePokerName,
  validatePokerName,
} from '../online/protocol'
import { isPokerOnlineConfigured } from '../online/usePokerRoom'
import type { PokerOnlineStatus } from '../online/usePokerRoom'

interface PokerEntryScreenProps {
  initialRoomCode: string | null
  status: PokerOnlineStatus
  error: string | null
  onCreateRoom: (name: string) => void
  onJoinRoom: (roomCode: string, name: string) => void
  onClearError: () => void
  onBackToMenu: () => void
}

export default function PokerEntryScreen({
  initialRoomCode,
  status,
  error,
  onCreateRoom,
  onJoinRoom,
  onClearError,
  onBackToMenu,
}: PokerEntryScreenProps) {
  const [action, setAction] = useState<'create' | 'join'>(
    initialRoomCode !== null ? 'join' : 'create',
  )
  const [name, setName] = useState('')
  const [roomCode, setRoomCode] = useState(initialRoomCode ?? '')
  const [formError, setFormError] = useState<string | null>(null)
  const nameId = useId()
  const roomCodeId = useId()
  const errorId = useId()

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine
  const isBusy = status === 'connecting' || status === 'reconnecting'
  const displayedError = formError ?? error

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isBusy) return
    const normalizedName = normalizePokerName(name)
    const nameError = validatePokerName(normalizedName, [])
    if (nameError !== null) {
      setFormError(nameError)
      return
    }
    if (action === 'join') {
      const code = roomCode.trim().toUpperCase()
      if (!isValidPokerRoomCode(code)) {
        setFormError('Kode meja harus 5 karakter (tanpa 0, O, 1, I).')
        return
      }
      setFormError(null)
      if (error !== null) onClearError()
      onJoinRoom(code, normalizedName)
      return
    }
    setFormError(null)
    if (error !== null) onClearError()
    onCreateRoom(normalizedName)
  }

  function selectAction(next: 'create' | 'join') {
    setAction(next)
    setFormError(null)
    if (error !== null) onClearError()
  }

  return (
    <section className="poker-entry">
      <button type="button" className="back-link" onClick={onBackToMenu}>
        <span aria-hidden="true">←</span> Menu
      </button>

      <header className="poker-entry__hero">
        <div className="hero__suits" aria-hidden="true">
          <span>♠</span>
          <span>♥</span>
          <span>♦</span>
          <span>♣</span>
        </div>
        <p className="eyebrow">Texas Hold’em</p>
        <h1 className="poker-entry__title">
          Poker <span>Online</span>
        </h1>
        <p className="lede poker-entry__lede">
          Main bareng teman dari HP masing-masing. Host bagi chip rata, kartu tetap rahasia, dan
          meja otomatis bersih setelah 2 jam tidak aktif.
        </p>
      </header>

      <div className="panel poker-entry__panel">
        {!isPokerOnlineConfigured ? (
          <p className="poker-notice">
            Mode online belum dikonfigurasi pada build ini. Poker hanya bisa dimainkan online,
            jadi server meja belum tersedia.
          </p>
        ) : isOffline ? (
          <p className="poker-notice">
            Kamu sedang offline. Sambungkan internet dulu untuk membuat atau bergabung ke meja.
          </p>
        ) : (
          <>
            <div className="poker-entry__tabs" role="tablist" aria-label="Pilih aksi meja">
              <button
                type="button"
                role="tab"
                aria-selected={action === 'create'}
                className={`poker-entry__tab ${action === 'create' ? 'is-active' : ''}`}
                onClick={() => selectAction('create')}
              >
                Buat Meja
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={action === 'join'}
                className={`poker-entry__tab ${action === 'join' ? 'is-active' : ''}`}
                onClick={() => selectAction('join')}
              >
                Gabung Meja
              </button>
            </div>

            <form className="poker-entry__form" onSubmit={handleSubmit} noValidate>
              {action === 'join' && (
                <div className="poker-field">
                  <label className="field-label" htmlFor={roomCodeId}>
                    Kode meja (5 karakter)
                  </label>
                  <input
                    id={roomCodeId}
                    className="text-input room-code-input"
                    type="text"
                    value={roomCode}
                    onChange={(event) => {
                      setRoomCode(
                        event.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9]/g, '')
                          .slice(0, 5),
                      )
                      if (formError !== null) setFormError(null)
                      if (error !== null) onClearError()
                    }}
                    placeholder="K7M4P"
                    maxLength={5}
                    autoComplete="off"
                    autoCapitalize="characters"
                    enterKeyHint="next"
                  />
                </div>
              )}

              <div className="poker-field">
                <label className="field-label" htmlFor={nameId}>
                  Nama kamu
                </label>
                <input
                  id={nameId}
                  className="text-input"
                  type="text"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    if (formError !== null) setFormError(null)
                    if (error !== null) onClearError()
                  }}
                  placeholder="Contoh: Ani"
                  maxLength={MAX_POKER_NAME_LENGTH}
                  autoComplete="off"
                  autoCapitalize="words"
                  enterKeyHint="go"
                  aria-invalid={displayedError !== null ? true : undefined}
                  aria-describedby={displayedError !== null ? errorId : undefined}
                />
              </div>

              {displayedError !== null && (
                <p id={errorId} className="form-error poker-entry__error" role="alert">
                  {displayedError}
                </p>
              )}

              <button
                type="submit"
                className="btn btn--primary btn--block btn--large"
                disabled={isBusy}
              >
                {isBusy
                  ? 'Menghubungkan…'
                  : action === 'create'
                    ? 'Buat Meja'
                    : 'Gabung Meja'}
              </button>
            </form>
          </>
        )}

        <ul className="poker-entry__notes">
          <li>Hanya mode online — tidak ada mode 1 perangkat.</li>
          <li>Chip virtual dibagi rata ke 2–9 pemain oleh host.</li>
          <li>Bagikan kode atau tautan meja ke teman-teman.</li>
        </ul>
      </div>
    </section>
  )
}
