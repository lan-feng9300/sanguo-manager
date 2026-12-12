import type { Ability } from '../core/officerAbilities'

export type Exercise = Ability | 'recovery'
export type Drill = { exercise: Exercise; name?: string; archer?: boolean }
export const DRILL_NAMES: Record<Exercise, string> = {
  siege: '破阵操练', protection: '结阵固守', mobility: '急行驰援', composure: '临阵定心', endurance: '负重行军', recovery: '营帐康复',
}

// Each half of the yard has a closed track. The tangent gives the heading, even on the far bend.
export function trackPose(t: number, riding: boolean, index: number) {
  const rate = riding ? .82 : .51
  const angle = rate * t - index * (riding ? .91 : .56)
  const width = riding ? 3.24 : 3
  const depth = 3.18
  const dx = width * Math.cos(angle), dz = -depth * Math.sin(angle)
  return { x: width * Math.sin(angle), z: depth * Math.cos(angle), yaw: Math.atan2(dx, dz),
    speed: rate * Math.hypot(dx, dz) }
}

export function yardDrills(assignments: Drill[], seat: number | null, preview?: Drill) {
  return [0, 1].map((i): Drill => assignments[i] ?? (i === seat ? preview : undefined)
    ?? { exercise: i === 0 ? 'mobility' : 'protection' })
}
