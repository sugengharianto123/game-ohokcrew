import { useEffect, useId, useRef, useState } from 'react'
import {
  MAX_POKER_ROOM_PLAYERS,
  MIN_POKER_ROOM_PLAYERS,
} from '../online/protocol'
import type { PokerRoomSnapshot } from '../online/protocol'
import { buildPokerInviteUrl } from '../online/session'
import type { PokerOnlineStatus } from '../online/usePokerRoom'
import {
  computeStartingStack,
  defaultBlinds,
  getPokerStartError,
  validatePokerSettings,
} from '../logic/engine'
import {
  POKER_TOTAL_CHIPS_MAX,
  POKER_TOTAL_CHIPS_MIN,
  POKER_TURN_OPTIONS,
} from '../types'
import type { PokerSettings } from '../types'
import { formatPokerChips } from '../format'

interface PokerLobbyScreenProps {
  snapshot: PokerRoomSnapshot
  selfMemberId: string | null
  isHost: boolean
  status: PokerOnlineStatus
  onUpdateSettings: (settings: PokerSettings) => void
  onStart: (settingsToApply: PokerSettings | null) => void
  onLeave: () => void
}

const CHIP_PRESETS = [10_000, 20_000, 50_000, 100_000] as const
const BLIND_PRESETS = [
  { smallBlind: 10, bigBlind: 20 },
  { smallBlind: 25, bigBlind: 50 },
  { smallBlind: 50, bigBlind: 100 },
  { smallBlind: 100, bigBlind: 200 },
  { smallBlind: 250, bigBlind: 500 },
] as const

function isAutoBlindSettings(
  totalChips: number,
  playerCount: number,
  smallBlind: number,
  bigBlind: number,
): boolean {
  // Saat host masih sendiri, cocokkan juga dengan hitungan minimal 2 pemain
  // agar default "Otomatis" langsung aktif sebelum pemain kedua bergabung.
  const counts =
    playerCount >= MIN_POKER_ROOM_PLAYERS
      ? [playerCount]
      : [playerCount, MIN_POKER_ROOM_PLAYERS]
  return counts.some((count) => {
    const auto = defaultBlinds(computeStartingStack(totalChips, Math.max(1, count)))
    return auto.smallBlind === smallBlind && auto.bigBlind === bigBlind
  })
}

function sameSettings(a: PokerSettings, b: PokerSettings): boolean {
  return (
    a.totalChips === b.totalChips &&
    a.smallBlind === b.smallBlind &&
    a.bigBlind === b.bigBlind &&
    a.turnSeconds === b.turnSeconds
  )
}

export default function PokerLobbyScreen({
  snapshot,
  selfMemberId,
  isHost,
  status,
  onUpdateSettings,
  onStart,
  onLeave,
}: PokerLobbyScreenProps) {
  const memberCount = snapshot.members.length
  const serverSettings = snapshot.game.settings
  const serverTotal = serverSettings.totalChips
  const serverSmall = serverSettings.smallBlind
  const serverBig = serverSettings.bigBlind
  const serverTurn = serverSettings.turnSeconds

  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const [totalInput, setTotalInput] = useState(() => String(serverTotal))
  const [blindsAuto, setBlindsAuto] = useState(() =>
    isAutoBlindSettings(serverTotal, memberCount, serverSmall, serverBig),
  )
  const [manualSmall, setManualSmall] = useState(serverSmall)
  const [manualBig, setManualBig] = useState(serverBig)
  const [turnSeconds, setTurnSeconds] = useState(serverTurn)
  const totalInputId = useId()
  const inviteUrl = buildPokerInviteUrl(snapshot.roomCode)

  const serverKey = `${serverTotal}:${serverSmall}:${serverBig}:${serverTurn}`
  const lastServerKeyRef = useRef(serverKey)

  useEffect(() => {
    if (lastServerKeyRef.current === serverKey) return
    lastServerKeyRef.current = serverKey
    setTotalInput(String(serverTotal))
    setManualSmall(serverSmall)
    setManualBig(serverBig)
    setTurnSeconds(serverTurn)
    setBlindsAuto(isAutoBlindSettings(serverTotal, memberCount, serverSmall, serverBig))
  }, [serverKey, serverTotal, serverSmall, serverBig, serverTurn, memberCount])

  function copyText(text: string, kind: 'code' | 'link') {
    if (!navigator.clipboard?.writeText) return
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(kind)
        window.setTimeout(() => setCopied(null), 1800)
      },
      () => {
        // Abaikan jika browser menolak akses clipboard.
      },
    )
  }

  const parsedTotal = totalInput.trim() === '' ? 0 : Number(totalInput)
  const totalChips =
    Number.isFinite(parsedTotal) && Number.isInteger(parsedTotal) ? parsedTotal : 0
  const previewChipsValid =
    totalChips >= POKER_TOTAL_CHIPS_MIN && totalChips <= POKER_TOTAL_CHIPS_MAX
  const stackPreview = computeStartingStack(totalChips, memberCount)
  const autoBlinds = defaultBlinds(stackPreview)
  const smallBlind = blindsAuto ? autoBlinds.smallBlind : manualSmall
  const bigBlind = blindsAuto ? autoBlinds.bigBlind : manualBig
  const draftSettings: PokerSettings = { totalChips, smallBlind, bigBlind, turnSeconds }
  const settingsError = validatePokerSettings(draftSettings)
  const startError = getPokerStartError(draftSettings, memberCount)
  const isDirty = !sameSettings(draftSettings, serverSettings)
  const remainder = previewChipsValid && memberCount > 0 ? totalChips % memberCount : 0
  const connected = status === 'connected'

  const serverStack = computeStartingStack(serverTotal, memberCount)
  const serverRemainder = memberCount > 0 ? serverTotal % memberCount : 0

  return (
    <section className="screen poker-lobby">
      <div className="screen-head poker-lobby__head">
        <p className="eyebrow">Lobi Poker · Texas Hold’em</p>
        <h1>Meja {snapshot.roomCode}</h1>
        <p className="lede">
          Ajak teman bergabung lewat kode atau tautan. Host mengatur chip, blind, dan waktu
          giliran sebelum permainan dimulai.
        </p>
      </div>

      <div className="panel room-code-card poker-lobby__code">
        <p className="room-code-card__label">Kode Meja</p>
        <p className="room-code-card__value" aria-label={`Kode meja ${snapshot.roomCode}`}>
          {snapshot.roomCode}
        </p>
        <div className="room-code-card__actions">
          <button
            type="button"
            className="btn btn--ghost btn--compact"
            onClick={() => copyText(snapshot.roomCode, 'code')}
          >
            {copied === 'code' ? 'Kode disalin' : 'Salin Kode'}
          </button>
          <button
            type="button"
            className="btn btn--gold btn--compact"
            onClick={() => copyText(inviteUrl, 'link')}
          >
            {copied === 'link' ? 'Tautan disalin' : 'Salin Tautan'}
          </button>
        </div>
        {status === 'reconnecting' && (
          <p className="online-status-note">Menyambungkan ulang ke server…</p>
        )}
      </div>

      <div className="panel poker-lobby__panel">
        <div className="panel__head">
          <h2>Pemain</h2>
          <span className="counter">
            {memberCount}/{MAX_POKER_ROOM_PLAYERS}
          </span>
        </div>

        <ol className="setup-list poker-lobby__players" aria-label="Daftar pemain di meja">
          {snapshot.members.map((member, index) => {
            const isMemberHost = member.memberId === snapshot.hostMemberId
            const isSelf = member.memberId === selfMemberId
            return (
              <li key={member.memberId} className="setup-player poker-lobby__player">
                <span className="setup-player__num" aria-hidden="true">
                  {index + 1}
                </span>
                <span className="setup-player__name online-member-name">
                  <span
                    className={`online-dot ${member.connected ? 'is-online' : 'is-offline'}`}
                    aria-label={member.connected ? 'Online' : 'Offline'}
                  />
                  <span>{member.name}</span>
                  {isSelf && <span className="tag tag--muted">Kamu</span>}
                  {isMemberHost && <span className="tag tag--gold">Host</span>}
                </span>
              </li>
            )
          })}
        </ol>

        {memberCount < MIN_POKER_ROOM_PLAYERS && (
          <p className="hint poker-lobby__player-hint">
            Butuh minimal {MIN_POKER_ROOM_PLAYERS} pemain untuk mulai. Bagikan kode meja ke
            temanmu.
          </p>
        )}

        <button
          type="button"
          className="btn btn--ghost btn--block poker-lobby__leave"
          onClick={onLeave}
        >
          Keluar Meja
        </button>
      </div>

      {isHost ? (
        <div className="panel poker-lobby__panel poker-lobby__settings">
          <div className="panel__head">
            <h2>Pengaturan Meja</h2>
            <span className="tag tag--gold">Khusus host</span>
          </div>

          <div className="poker-lobby__settings-body">
            <div className="poker-field">
              <label className="field-label" htmlFor={totalInputId}>
                Total chip meja
              </label>
              <div className="poker-option-grid poker-option-grid--four" role="group" aria-label="Preset total chip">
                {CHIP_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`poker-option-btn ${totalChips === preset ? 'is-active' : ''}`}
                    aria-pressed={totalChips === preset}
                    onClick={() => setTotalInput(String(preset))}
                  >
                    {formatPokerChips(preset)}
                  </button>
                ))}
              </div>
              <input
                id={totalInputId}
                className="text-input poker-lobby__total-input"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={totalInput}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, '').slice(0, 8)
                  setTotalInput(digits)
                }}
                placeholder="Atau tulis angka kustom"
                autoComplete="off"
                aria-describedby={`${totalInputId}-hint`}
              />
              <p id={`${totalInputId}-hint`} className="poker-field__hint">
                Rentang {formatPokerChips(POKER_TOTAL_CHIPS_MIN)}–
                {formatPokerChips(POKER_TOTAL_CHIPS_MAX)} chip.
              </p>
            </div>

            <div className="poker-lobby__preview-card">
              {previewChipsValid ? (
                <>
                  <p className="poker-lobby__preview-main">
                    Total <strong>{formatPokerChips(totalChips)}</strong> ÷ {memberCount}{' '}
                    pemain = <strong>{formatPokerChips(stackPreview)} chip/pemain</strong>
                  </p>
                  {remainder > 0 && (
                    <p className="poker-lobby__remainder">
                      Sisa {remainder} chip diabaikan agar semua pemain mulai dengan jumlah
                      chip persis sama.
                    </p>
                  )}
                  <div className="poker-lobby__blinds-preview">
                    <span>
                      Small Blind <strong>{formatPokerChips(smallBlind)}</strong>
                    </span>
                    <span>
                      Big Blind <strong>{formatPokerChips(bigBlind)}</strong>
                    </span>
                  </div>
                </>
              ) : (
                <p className="poker-lobby__preview-main">
                  Masukkan total chip antara {formatPokerChips(POKER_TOTAL_CHIPS_MIN)} dan{' '}
                  {formatPokerChips(POKER_TOTAL_CHIPS_MAX)}.
                </p>
              )}
            </div>

            <div className="poker-field" role="group" aria-label="Pilihan blind">
              <div className="poker-field__head">
                <span className="field-label">Blind</span>
                <button
                  type="button"
                  className={`poker-option-btn poker-option-btn--small ${blindsAuto ? 'is-active' : ''}`}
                  aria-pressed={blindsAuto}
                  onClick={() => setBlindsAuto(true)}
                >
                  Otomatis
                </button>
              </div>
              <div className="poker-option-grid poker-option-grid--five">
                {BLIND_PRESETS.map((preset) => {
                  const active =
                    !blindsAuto &&
                    manualSmall === preset.smallBlind &&
                    manualBig === preset.bigBlind
                  return (
                    <button
                      key={`${preset.smallBlind}-${preset.bigBlind}`}
                      type="button"
                      className={`poker-option-btn ${active ? 'is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => {
                        setManualSmall(preset.smallBlind)
                        setManualBig(preset.bigBlind)
                        setBlindsAuto(false)
                      }}
                    >
                      {preset.smallBlind}/{preset.bigBlind}
                    </button>
                  )
                })}
              </div>
              <p className="poker-field__hint">
                Otomatis memakai SB ≈ 1% chip per pemain dan BB = 2× SB. Minimal 5× BB per
                pemain.
              </p>
            </div>

            <div className="poker-field" role="group" aria-label="Waktu giliran">
              <span className="field-label">Waktu per giliran</span>
              <div className="poker-option-grid poker-option-grid--five">
                {POKER_TURN_OPTIONS.map((seconds) => (
                  <button
                    key={seconds}
                    type="button"
                    className={`poker-option-btn ${turnSeconds === seconds ? 'is-active' : ''}`}
                    aria-pressed={turnSeconds === seconds}
                    onClick={() => setTurnSeconds(seconds)}
                  >
                    {seconds} dtk
                  </button>
                ))}
              </div>
            </div>

            {startError !== null ? (
              <p className="poker-lobby__error" role="status">
                {startError}
              </p>
            ) : (
              <p className="poker-lobby__ok">Meja siap dimulai.</p>
            )}
          </div>

          <div className="poker-lobby__actions">
            <button
              type="button"
              className="btn btn--ghost btn--block"
              disabled={!connected || !isDirty || settingsError !== null}
              onClick={() => onUpdateSettings(draftSettings)}
            >
              {isDirty ? 'Simpan Pengaturan' : 'Pengaturan Tersimpan'}
            </button>
            <button
              type="button"
              className="btn btn--primary btn--block btn--large"
              disabled={!connected || startError !== null}
              onClick={() => onStart(isDirty ? draftSettings : null)}
            >
              {isDirty ? 'Simpan & Mulai Main' : 'Mulai Main'}
            </button>
          </div>
        </div>
      ) : (
        <div className="panel poker-lobby__panel">
          <div className="panel__head">
            <h2>Pengaturan Meja</h2>
            <span className="tag tag--muted">Diatur host</span>
          </div>
          <div className="poker-lobby__preview-card poker-lobby__preview-card--standalone">
            <p className="poker-lobby__preview-main">
              Total <strong>{formatPokerChips(serverTotal)}</strong> ÷ {memberCount} pemain ={' '}
              <strong>{formatPokerChips(serverStack)} chip/pemain</strong>
            </p>
            {serverRemainder > 0 && memberCount > 0 && (
              <p className="poker-lobby__remainder">
                Sisa {serverRemainder} chip diabaikan agar semua pemain mulai sama.
              </p>
            )}
            <div className="poker-lobby__blinds-preview">
              <span>
                Small Blind <strong>{formatPokerChips(serverSmall)}</strong>
              </span>
              <span>
                Big Blind <strong>{formatPokerChips(serverBig)}</strong>
              </span>
              <span>
                Waktu <strong>{serverTurn} dtk</strong>
              </span>
            </div>
          </div>
          <p className="poker-waiting">Menunggu host memulai permainan…</p>
        </div>
      )}
    </section>
  )
}
