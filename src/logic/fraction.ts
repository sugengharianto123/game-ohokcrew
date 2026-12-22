/**
 * Pecahan rasional dengan pembilang & penyebut bilangan bulat.
 * Selalu disimpan dalam bentuk paling sederhana dengan penyebut positif.
 * Tidak memakai floating point sama sekali.
 */
export interface Fraction {
  readonly n: number
  readonly d: number
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y !== 0) {
    const remainder = x % y
    x = y
    y = remainder
  }
  return x
}

/** Membuat pecahan n/d yang sudah disederhanakan. d tidak boleh 0. */
export function fraction(n: number, d = 1): Fraction {
  if (!Number.isInteger(n) || !Number.isInteger(d)) {
    throw new TypeError('Pecahan hanya menerima bilangan bulat')
  }
  if (d === 0) {
    throw new RangeError('Penyebut tidak boleh nol')
  }
  if (d < 0) {
    n = -n
    d = -d
  }
  if (n === 0) {
    return { n: 0, d: 1 }
  }
  const divisor = gcd(n, d)
  return { n: n / divisor, d: d / divisor }
}

export function add(a: Fraction, b: Fraction): Fraction {
  return fraction(a.n * b.d + b.n * a.d, a.d * b.d)
}

export function subtract(a: Fraction, b: Fraction): Fraction {
  return fraction(a.n * b.d - b.n * a.d, a.d * b.d)
}

export function multiply(a: Fraction, b: Fraction): Fraction {
  return fraction(a.n * b.n, a.d * b.d)
}

/** Pembagian; mengembalikan null jika pembagi nol. */
export function divide(a: Fraction, b: Fraction): Fraction | null {
  if (b.n === 0) {
    return null
  }
  return fraction(a.n * b.d, a.d * b.n)
}

export function equals(a: Fraction, b: Fraction): boolean {
  return a.n * b.d === b.n * a.d
}

export function equalsInteger(a: Fraction, value: number): boolean {
  return a.d === 1 && a.n === value
}

export function isZero(a: Fraction): boolean {
  return a.n === 0
}

export function fractionToString(a: Fraction): string {
  return a.d === 1 ? String(a.n) : `${a.n}/${a.d}`
}
