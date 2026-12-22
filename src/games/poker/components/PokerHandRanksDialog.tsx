import { useEffect, useId, useRef } from 'react'

interface PokerHandRanksDialogProps {
  open: boolean
  onClose: () => void
}

const HAND_RANKS = [
  {
    name: 'Royal Flush',
    example: 'A♠ K♠ Q♠ J♠ 10♠',
    description: 'Straight flush dengan As sebagai kartu tertinggi. Kombinasi terkuat.',
  },
  {
    name: 'Straight Flush',
    example: '9♥ 8♥ 7♥ 6♥ 5♥',
    description: 'Lima kartu berurutan dalam satu suit. Bisa juga wheel A-2-3-4-5.',
  },
  {
    name: 'Four of a Kind',
    example: 'Q♣ Q♦ Q♥ Q♠ 7♣',
    description: 'Empat kartu dengan rank sama, ditambah satu kicker tertinggi.',
  },
  {
    name: 'Full House',
    example: 'K♠ K♦ K♣ 4♥ 4♠',
    description: 'Three of a kind ditambah sepasang kartu. Bandingkan trips lalu pair.',
  },
  {
    name: 'Flush',
    example: 'A♦ J♦ 8♦ 6♦ 3♦',
    description: 'Lima kartu satu suit tidak berurutan. Bandingkan dari kartu tertinggi.',
  },
  {
    name: 'Straight',
    example: '10♣ 9♦ 8♠ 7♥ 6♣',
    description: 'Lima kartu berurutan lintas suit. Wheel A-2-3-4-5 dihitung tinggi 5.',
  },
  {
    name: 'Three of a Kind',
    example: '8♠ 8♥ 8♣ A♦ 4♣',
    description: 'Tiga kartu sama, lalu dua kicker tertinggi sebagai penentu.',
  },
  {
    name: 'Two Pair',
    example: 'J♠ J♥ 5♣ 5♦ A♠',
    description: 'Dua pasang kartu, lalu satu kicker tertinggi.',
  },
  {
    name: 'One Pair',
    example: '10♠ 10♥ A♣ 7♦ 3♠',
    description: 'Satu pasang kartu, lalu tiga kicker tertinggi.',
  },
  {
    name: 'High Card',
    example: 'A♣ K♦ 9♠ 5♥ 2♣',
    description: 'Tidak ada kombinasi di atas. Kartu tertinggi menentukan.',
  },
] as const

export default function PokerHandRanksDialog({ open, onClose }: PokerHandRanksDialogProps) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="poker-modal"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="poker-modal__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="poker-modal__head">
          <div>
            <p className="eyebrow">Panduan cepat</p>
            <h2 id={titleId} className="poker-modal__title">
              10 Peringkat Tangan
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="poker-modal__close"
            onClick={onClose}
            aria-label="Tutup panduan peringkat tangan"
          >
            ✕
          </button>
        </div>
        <p className="poker-modal__text">
          Setiap pemain memakai 5 kartu terbaik dari 2 kartu sendiri dan 5 kartu komunitas.
          Urutan dari yang paling kuat:
        </p>
        <ol className="poker-ranks-list">
          {HAND_RANKS.map((rank, index) => (
            <li key={rank.name} className="poker-rank-item">
              <span className="poker-rank-item__num" aria-hidden="true">
                {index + 1}
              </span>
              <div className="poker-rank-item__body">
                <div className="poker-rank-item__top">
                  <strong className="poker-rank-item__name">{rank.name}</strong>
                  <span className="poker-rank-item__example">{rank.example}</span>
                </div>
                <p className="poker-rank-item__desc">{rank.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
