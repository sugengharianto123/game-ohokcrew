import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { MAX_PLAYERS, MIN_PLAYERS } from '../game/reducer'

interface SetupScreenProps {
  onStart: (names: string[]) => void
}

const MAX_NAME_LENGTH = 16

export default function SetupScreen({ onStart }: SetupScreenProps) {
  const [names, setNames] = useState<string[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const errorId = useId()

  function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft.trim().replace(/\s+/g, ' ')

    if (name.length === 0) {
      setError('Tulis nama dulu, ya.')
      inputRef.current?.focus()
      return
    }
    if (name.length > MAX_NAME_LENGTH) {
      setError(`Nama maksimal ${MAX_NAME_LENGTH} karakter.`)
      return
    }
    if (names.length >= MAX_PLAYERS) {
      setError(`Maksimal ${MAX_PLAYERS} pemain.`)
      return
    }
    if (
      names.some(
        (existing) => existing.toLocaleLowerCase('id-ID') === name.toLocaleLowerCase('id-ID'),
      )
    ) {
      setError('Nama itu sudah ada di daftar.')
      return
    }

    setNames((previous) => [...previous, name])
    setDraft('')
    setError(null)
    inputRef.current?.focus()
  }

  function handleRemove(index: number) {
    setNames((previous) => previous.filter((_, itemIndex) => itemIndex !== index))
    setError(null)
  }

  const canStart = names.length >= MIN_PLAYERS

  return (
    <section className="setup">
      <header className="hero">
        <div className="hero__suits" aria-hidden="true">
          <span>♠</span>
          <span>♥</span>
          <span>♦</span>
          <span>♣</span>
        </div>
        <h1 className="hero__title">
          Kejar <span>21</span>
        </h1>
        <p className="hero__tagline">Empat kartu. Satu target. Satu HP di tengah meja.</p>
      </header>

      <div className="panel setup-panel">
        <div className="panel__head">
          <h2>Siapa yang main?</h2>
          <span className="counter">
            {names.length}/{MAX_PLAYERS}
          </span>
        </div>
        <p className="muted">
          Masukkan 2–8 nama. Nama tetap dipakai saat Main Lagi.
        </p>

        <form className="name-form" onSubmit={handleAdd} noValidate>
          <label className="sr-only" htmlFor={inputId}>
            Nama pemain
          </label>
          <input
            id={inputId}
            ref={inputRef}
            className="text-input"
            type="text"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              if (error !== null) setError(null)
            }}
            placeholder="Contoh: Ani"
            maxLength={24}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
            aria-invalid={error !== null ? true : undefined}
            aria-describedby={error !== null ? errorId : undefined}
          />
          <button type="submit" className="btn btn--gold btn--compact">
            Tambah
          </button>
        </form>
        {error !== null && (
          <p id={errorId} className="form-error" role="alert">
            {error}
          </p>
        )}

        {names.length === 0 ? (
          <div className="empty-list">
            <span aria-hidden="true">♣</span>
            <p>Belum ada pemain. Tambahkan minimal 2 nama.</p>
          </div>
        ) : (
          <ol className="setup-list" aria-label="Daftar pemain">
            {names.map((name, index) => (
              <li key={`${name}-${index}`} className="setup-player">
                <span className="setup-player__num" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="setup-player__name">{name}</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => handleRemove(index)}
                  aria-label={`Hapus ${name}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>
        )}

        <button
          type="button"
          className="btn btn--primary btn--block btn--large"
          onClick={() => onStart(names)}
          disabled={!canStart}
        >
          Mulai Main
        </button>
        {!canStart && (
          <p className="hint hint--center">
            Butuh minimal {MIN_PLAYERS} pemain untuk mulai.
          </p>
        )}
      </div>

      <details className="rules">
        <summary>Cara main singkat</summary>
        <div className="rules__body">
          <p>
            Targetnya tepat <strong>21</strong> dari 4 kartu. As = 11, J/Q/K = 10.
            Pakai setiap kartu sekali dengan <strong>+ − × ÷</strong>; pecahan boleh.
          </p>
          <ol>
            <li>
              <strong>Mikir.</strong> Yang sudah tahu menekan namanya. Urutan menekan
              menentukan poin. Tahap selesai otomatis saat tinggal satu orang belum
              menekan.
            </li>
            <li>
              <strong>Pembuktian.</strong> Dimulai dari yang terakhir menekan. Tekan{' '}
              <em>Mulai</em>, lalu ketuk kartu → pilih operator → ketuk kartu kedua. Ada
              30 detik dan tombol Undo, Ulang, Menyerah.
            </li>
            <li>
              <strong>Skor.</strong> Benar dapat <em>jumlah pemain − urutan menekan</em>.
              Salah −1. Tidak menekan 0.
            </li>
            <li>
              <strong>13 ronde.</strong> Poin tertinggi juara, terendah kalah. Poin sama
              berarti peringkat sama.
            </li>
          </ol>
        </div>
      </details>
    </section>
  )
}
