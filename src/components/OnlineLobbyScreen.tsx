import { useState } from 'react'
import { MAX_ROOM_PLAYERS, MIN_ROOM_PLAYERS } from '../online/protocol'
import type { RoomSnapshot } from '../online/protocol'

interface OnlineLobbyScreenProps {
  snapshot: RoomSnapshot
  selfMemberId: string | null
  isHost: boolean
  connectionStatus: string
  onStart: () => void
  onLeave: () => void
}

export default function OnlineLobbyScreen({
  snapshot,
  selfMemberId,
  isHost,
  connectionStatus,
  onStart,
  onLeave,
}: OnlineLobbyScreenProps) {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const canStart = snapshot.members.length >= MIN_ROOM_PLAYERS

  function copyText(text: string, kind: 'code' | 'link') {
    if (navigator.clipboard?.writeText) {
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
  }

  const inviteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${snapshot.roomCode}`
      : `?room=${snapshot.roomCode}`

  return (
    <section className="screen online-lobby">
      <div className="screen-head">
        <p className="eyebrow">Lobi online</p>
        <h2>Bagikan kode room</h2>
        <p className="lede">
          Teman-teman bisa bergabung dari HP masing-masing memakai kode atau tautan ini.
        </p>
      </div>

      <div className="panel room-code-card">
        <p className="room-code-card__label">Kode Room</p>
        <p className="room-code-card__value" aria-label={`Kode room ${snapshot.roomCode}`}>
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
        {connectionStatus === 'reconnecting' && (
          <p className="online-status-note">Menyambungkan ulang ke server…</p>
        )}
      </div>

      <div className="panel online-lobby__players">
        <div className="panel__head">
          <h2>Pemain</h2>
          <span className="counter">
            {snapshot.members.length}/{MAX_ROOM_PLAYERS}
          </span>
        </div>

        <ol className="setup-list" aria-label="Daftar pemain di room">
          {snapshot.members.map((member, index) => {
            const isMemberHost = member.memberId === snapshot.hostMemberId
            const isSelf = member.memberId === selfMemberId
            return (
              <li key={member.memberId} className="setup-player online-lobby__player">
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

        <div className="online-lobby__actions">
          {isHost ? (
            <>
              <button
                type="button"
                className="btn btn--primary btn--block btn--large"
                onClick={onStart}
                disabled={!canStart}
              >
                Mulai Main
              </button>
              {!canStart && (
                <p className="hint hint--center">
                  Butuh minimal {MIN_ROOM_PLAYERS} pemain untuk mulai.
                </p>
              )}
            </>
          ) : (
            <p className="waiting-note">Menunggu host memulai permainan…</p>
          )}

          <button
            type="button"
            className="btn btn--ghost btn--block online-leave-btn"
            onClick={onLeave}
          >
            Keluar Room
          </button>
        </div>
      </div>
    </section>
  )
}
