import type { Side, Stance } from './threeLaneBattle'

export const STEP = 0.25
export const POINT = 1_000_000
export const GATE = 70 * POINT
export const FLAG = 100 * POINT
export const LIMIT = 288
export const SCALES = { small: 1500, regular: 2500, large: 3500 } as const
export const SIDES = ['shu', 'wei'] as const
export const direction = (side: Side) => side === 'shu' ? 1 : -1
export const opponent = (side: Side): Side => side === 'shu' ? 'wei' : 'shu'
export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
export const fixed = (value: number) => Math.sign(value) * Math.round(Math.abs(value) * POINT)
export const ORDERS = {
  push: { o: 1, d: 1, u: 1, stamina: 1 },
  guard: { o: 0.55, d: 1.3, u: 0.9, stamina: 0.55 },
  attack: { o: 1.30, d: 0.8, u: 1.45, stamina: 1.7 },
} satisfies Record<Stance, { o: number; d: number; u: number; stamina: number }>

export type V3Power = { o: number; d: number; u: number }

export function pushRate(ours: V3Power, theirs: V3Power, orders: Record<Side, Stance>, scale: number, speed: number) {
  const delta = ours.u - theirs.u
  if (delta === 0) return 0
  const side = delta > 0 ? 'shu' : 'wei'
  if (orders[side] === 'guard') return 0
  const defense = delta > 0 ? theirs.d : ours.d
  return speed * clamp(delta / (scale + defense), -0.28, 0.28) * (defense === 0 ? 1.25 : 1)
}

export function outputWave(seed: number, step: number, lane: number, stream: number) {
  let value = seed ^ Math.imul(step + 1, 0x9e3779b1) ^ Math.imul(lane + 1, 0x85ebca6b) ^ Math.imul(stream + 1, 0xc2b2ae35)
  value = Math.imul(value ^ value >>> 16, 0x7feb352d)
  value = Math.imul(value ^ value >>> 15, 0x846ca68b)
  return 0.98 + 0.04 * ((value ^ value >>> 16) >>> 0) / 0xffffffff
}

export type Crossing = { side: Side; distance: number; advance: number }

// Compare the exact fixed-point fractions before converting to the displayed clock.
export function compareCrossings(a: Crossing, b: Crossing, defender: Side) {
  const difference = BigInt(a.distance) * BigInt(b.advance) - BigInt(b.distance) * BigInt(a.advance)
  if (difference !== 0n) return difference < 0n ? -1 : 1
  return Number(b.side === defender) - Number(a.side === defender)
}

export function progressDecision(positions: readonly number[], defender: Side) {
  const scores = SIDES.map((side) => {
    const progress = positions.map((x) => Math.max(0, direction(side) * x)).sort((a, b) => b - a)
    return [progress[0], progress[1], progress.reduce((a, b) => a + b, 0)]
  })
  const index = scores[0].findIndex((score, i) => score !== scores[1][i])
  return index === -1 ? { winner: defender, tie: true }
    : { winner: scores[0][index] > scores[1][index] ? 'shu' as const : 'wei' as const, tie: false }
}
