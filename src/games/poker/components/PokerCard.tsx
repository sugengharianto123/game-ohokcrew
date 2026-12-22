import PlayingCard from '../../../components/PlayingCard'
import type { Card } from '../../../logic/deck'

export type PokerCardVariant = 'tiny' | 'mini' | 'community' | 'hero'

interface PokerCardProps {
  card?: Card | null
  faceDown?: boolean
  variant?: PokerCardVariant
  dimmed?: boolean
  highlighted?: boolean
  placeholder?: boolean
}

/** Wrapper kartu poker di atas PlayingCard + kartu tertutup/placeholder. */
export default function PokerCard({
  card = null,
  faceDown = false,
  variant = 'community',
  dimmed = false,
  highlighted = false,
  placeholder = false,
}: PokerCardProps) {
  const classes = ['poker-card', `poker-card--${variant}`]
  if (dimmed) classes.push('is-dimmed')
  if (highlighted) classes.push('is-winning')
  const className = classes.join(' ')

  if (placeholder || (card === null && !faceDown)) {
    return <div className={`${className} poker-card--empty`} aria-hidden="true" />
  }

  if (faceDown || card === null) {
    return (
      <div className={className} role="img" aria-label="Kartu tertutup">
        <div className="poker-card__back" aria-hidden="true">
          <span className="poker-card__back-emblem">♠</span>
        </div>
      </div>
    )
  }

  return (
    <div className={className}>
      <PlayingCard card={card} />
    </div>
  )
}
