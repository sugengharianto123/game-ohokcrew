import type { GameId } from '../games/catalog'

interface GameIconProps {
  id: GameId
}

export default function GameIcon({ id }: GameIconProps) {
  if (id === 'poker') return <PokerIcon />
  return <RolikuranIcon />
}

function RolikuranIcon() {
  return (
    <svg viewBox="0 0 160 160" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="rolikuran-icon-bg" cx="50%" cy="28%" r="82%">
          <stop offset="0%" stopColor="#1f725c" />
          <stop offset="55%" stopColor="#0f4437" />
          <stop offset="100%" stopColor="#082921" />
        </radialGradient>
      </defs>
      <rect
        x="4"
        y="4"
        width="152"
        height="152"
        rx="34"
        fill="url(#rolikuran-icon-bg)"
        stroke="rgba(232, 185, 86, 0.5)"
        strokeWidth="2"
      />

      <g transform="rotate(-17 58 86)">
        <rect x="30" y="44" width="56" height="80" rx="10" fill="#f2e8d2" stroke="#c9b78e" strokeWidth="2" />
        <text x="40" y="67" fontFamily="Georgia, serif" fontSize="20" fontWeight="700" fill="#12211d">
          7
        </text>
        <text x="40" y="85" fontFamily="Georgia, serif" fontSize="16" fill="#12211d">
          ♠
        </text>
      </g>

      <g transform="rotate(17 102 86)">
        <rect x="74" y="44" width="56" height="80" rx="10" fill="#f2e8d2" stroke="#c9b78e" strokeWidth="2" />
        <text
          x="120"
          y="67"
          textAnchor="end"
          fontFamily="Georgia, serif"
          fontSize="20"
          fontWeight="700"
          fill="#b93f33"
        >
          4
        </text>
        <text x="120" y="85" textAnchor="end" fontFamily="Georgia, serif" fontSize="16" fill="#b93f33">
          ♥
        </text>
      </g>

      <circle cx="80" cy="99" r="31" fill="#071c19" stroke="#e8b956" strokeWidth="3" />
      <text
        x="80"
        y="110"
        textAnchor="middle"
        fontFamily="Georgia, serif"
        fontSize="31"
        fontWeight="700"
        fontStyle="italic"
        fill="#f6d488"
      >
        21
      </text>
    </svg>
  )
}

function PokerIcon() {
  return (
    <svg viewBox="0 0 160 160" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="poker-icon-bg" cx="50%" cy="28%" r="82%">
          <stop offset="0%" stopColor="#8a3544" />
          <stop offset="55%" stopColor="#4f1b2a" />
          <stop offset="100%" stopColor="#2b0e18" />
        </radialGradient>
      </defs>
      <rect
        x="4"
        y="4"
        width="152"
        height="152"
        rx="34"
        fill="url(#poker-icon-bg)"
        stroke="rgba(255, 157, 144, 0.45)"
        strokeWidth="2"
      />

      <g transform="rotate(-15 60 82)">
        <rect x="31" y="40" width="58" height="84" rx="10" fill="#f7f0e1" stroke="#d9c7a3" strokeWidth="2" />
        <text x="43" y="65" fontFamily="Georgia, serif" fontSize="22" fontWeight="700" fill="#12211d">
          A
        </text>
        <text x="43" y="84" fontFamily="Georgia, serif" fontSize="17" fill="#12211d">
          ♠
        </text>
      </g>

      <g transform="rotate(14 100 82)">
        <rect x="71" y="40" width="58" height="84" rx="10" fill="#f7f0e1" stroke="#d9c7a3" strokeWidth="2" />
        <text
          x="117"
          y="65"
          textAnchor="end"
          fontFamily="Georgia, serif"
          fontSize="22"
          fontWeight="700"
          fill="#b93f33"
        >
          K
        </text>
        <text x="117" y="84" textAnchor="end" fontFamily="Georgia, serif" fontSize="17" fill="#b93f33">
          ♥
        </text>
      </g>

      <g transform="translate(113 113)">
        <circle r="24" fill="#e8b956" stroke="#071c19" strokeWidth="3" />
        <circle r="16" fill="none" stroke="#fff4d6" strokeWidth="4" strokeDasharray="6 5" />
        <circle r="8" fill="#a9761f" />
      </g>
    </svg>
  )
}
