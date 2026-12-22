import { SUIT_SYMBOL, isRedSuit, rankLabel } from '../logic/deck'
import type { Card, Suit } from '../logic/deck'

const SUIT_NAME: Record<Suit, string> = {
  spades: 'sekop',
  hearts: 'hati',
  diamonds: 'wajik',
  clubs: 'keriting',
}

function cardAriaLabel(card: Card): string {
  return `Kartu ${rankLabel(card.rank)} ${SUIT_NAME[card.suit]}`
}

interface PlayingCardProps {
  card: Card
  selected?: boolean
  disabled?: boolean
  interactive?: boolean
  onClick?: () => void
}

export default function PlayingCard({
  card,
  selected = false,
  disabled = false,
  interactive = false,
  onClick,
}: PlayingCardProps) {
  const className = [
    'pcard',
    'pcard--face',
    isRedSuit(card.suit) ? 'is-red' : 'is-black',
    selected ? 'is-selected' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const face = (
    <>
      <span className="pcard__corner pcard__corner--tl" aria-hidden="true">
        <span className="pcard__rank">{rankLabel(card.rank)}</span>
        <span className="pcard__pip">{SUIT_SYMBOL[card.suit]}</span>
      </span>
      <span className="pcard__center" aria-hidden="true">
        {SUIT_SYMBOL[card.suit]}
      </span>
      <span className="pcard__corner pcard__corner--br" aria-hidden="true">
        <span className="pcard__rank">{rankLabel(card.rank)}</span>
        <span className="pcard__pip">{SUIT_SYMBOL[card.suit]}</span>
      </span>
    </>
  )

  if (interactive) {
    return (
      <button
        type="button"
        className={`${className} pcard--button`}
        onClick={onClick}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={cardAriaLabel(card)}
      >
        {face}
      </button>
    )
  }

  return (
    <div className={className} role="img" aria-label={cardAriaLabel(card)}>
      {face}
    </div>
  )
}
