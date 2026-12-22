import type { ProofCard } from '../game/types'
import PlayingCard from './PlayingCard'

interface ProofCardViewProps {
  card: ProofCard
  selected: boolean
  disabled: boolean
  onClick: (cardId: string) => void
}

export default function ProofCardView({
  card,
  selected,
  disabled,
  onClick,
}: ProofCardViewProps) {
  if (card.original !== undefined) {
    return (
      <PlayingCard
        card={card.original}
        interactive
        selected={selected}
        disabled={disabled}
        onClick={() => onClick(card.id)}
      />
    )
  }

  const className = [
    'pcard',
    'pcard--merged',
    'pcard--button',
    selected ? 'is-selected' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const valueLabel =
    card.value.d === 1 ? String(card.value.n) : `${card.value.n} per ${card.value.d}`

  return (
    <button
      type="button"
      className={className}
      onClick={() => onClick(card.id)}
      disabled={disabled}
      aria-pressed={selected}
      aria-label={`Kartu hasil ${valueLabel}, dari ${card.expr}`}
      title={`${card.expr} = ${valueLabel}`}
    >
      <span className="pcard__merged-tag" aria-hidden="true">
        HASIL
      </span>
      <span className="pcard__fraction" aria-hidden="true">
        {card.value.d === 1 ? (
          <span className="pcard__value">{card.value.n}</span>
        ) : (
          <>
            <span className="pcard__numerator">{card.value.n}</span>
            <span className="pcard__fraction-bar" />
            <span className="pcard__denominator">{card.value.d}</span>
          </>
        )}
      </span>
      <span className="pcard__expr" aria-hidden="true">
        {card.expr}
      </span>
    </button>
  )
}
