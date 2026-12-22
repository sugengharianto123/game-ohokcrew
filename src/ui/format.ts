/** Tanda minus tipografis agar angka negatif rapi di layar. */
export function formatScore(value: number): string {
  return value < 0 ? `−${Math.abs(value)}` : String(value)
}

/** Selisih poin dengan tanda plus untuk nilai positif. */
export function formatDelta(value: number): string {
  return value > 0 ? `+${value}` : formatScore(value)
}
