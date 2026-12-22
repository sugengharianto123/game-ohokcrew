/** Format chip dengan pemisah ribuan Indonesia. */
export function formatPokerChips(value: number): string {
  if (!Number.isFinite(value)) return '0'
  return Math.max(0, Math.trunc(value)).toLocaleString('id-ID')
}
