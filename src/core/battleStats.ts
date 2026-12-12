import type { Arm, Lane, RearEvent, Side } from './threeLaneBattle'
import type { Ability } from './officerAbilities'

export type FieldNumbers = {
  damage: number
  taken: number
  rounds: number
  effective: number
  ranged: number
  covered: number
  disrupted: number
  protected: number
  flank: number
  flankMorale: number
  counters: number
  fatigue: number
  impactTaken?: number
  shieldSaved?: number
}

export function fieldNumbers(): FieldNumbers {
  return { damage: 0, taken: 0, rounds: 0, effective: 0, ranged: 0, covered: 0, disrupted: 0, protected: 0,
    flank: 0, flankMorale: 0, counters: 0, fatigue: 0 }
}

export type Cover = {
  guard: string
  archer: string
  lane: Lane
  rounds: number
  damage: number
  firstAt: number
  seconds?: number
}

export type FieldFact = {
  time: number
  lane: Lane
  actor: string
  target?: string
  kind: 'cover' | 'exposed' | 'suppressed' | 'flank' | 'fatigue' | 'counter' | 'hold' | 'halt' | 'support' | 'fire' | 'fog'
  text: string
}

export type BattleStatRow = {
  id: string
  name: string
  side: Side
  arm: Arm
  deployed: boolean
  full: number
  survivors: number
  casualty?: 'injured' | 'captured'
  startStamina: number
  endStamina: number
  ironWallLevel?: IronWallLevel
  numbers: FieldNumbers
  lanes: Partial<Record<Lane, FieldNumbers>>
}

export type BattleStats = {
  rearOrders?: RearEvent[]
  units: BattleStatRow[]
  strategy: number
  fog?: { missedShots: number; weakenedCharges: number }
  covers: Cover[]
  facts: FieldFact[]
}

export type FieldPractice = { ability: Ability; amount: number }

export const IRON_WALL_REQUIREMENTS = { protection: 91, coveredRounds: 3, impacts: 2 } as const
export type IronWallProgress = { coveredRounds: number; impacts: number; learned?: true }

export const IRON_WALL_LEVELS = [
  { protection: IRON_WALL_REQUIREMENTS.protection, damageTaken: 0.34 },
  { protection: 92, damageTaken: 0.26 },
  { protection: 98, damageTaken: 0.18 },
] as const
export type IronWallLevel = 1 | 2 | 3

export function ironWallRank(protection: number): IronWallLevel {
  return protection >= IRON_WALL_LEVELS[2].protection ? 3 : protection >= IRON_WALL_LEVELS[1].protection ? 2 : 1
}

export function ironWallReduction(level: IronWallLevel) {
  return Math.round(100 * (1 - IRON_WALL_LEVELS[level - 1].damageTaken))
}

export function practiceFrom(n: FieldNumbers, arm: Arm): Ability | undefined {
  if (n.protected >= 2 || n.taken >= 160 && arm === 'shield') return 'protection'
  if (n.flank > 0) return 'mobility'
  if (n.counters >= 2) return 'composure'
  if (n.fatigue >= 6) return 'endurance'
  if (n.effective >= 2 || n.damage >= 120) return 'siege'
}
