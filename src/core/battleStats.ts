import type { Arm, Lane, Side } from './threeLaneBattle'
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
}

export type FieldFact = {
  time: number
  lane: Lane
  actor: string
  target?: string
  kind: 'cover' | 'exposed' | 'suppressed' | 'flank' | 'fatigue' | 'counter' | 'hold' | 'halt'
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
  startStamina: number
  endStamina: number
  numbers: FieldNumbers
  lanes: Partial<Record<Lane, FieldNumbers>>
}

export type BattleStats = {
  units: BattleStatRow[]
  strategy: number
  covers: Cover[]
  facts: FieldFact[]
}

export type FieldPractice = { ability: Ability; amount: number }

export function practiceFrom(n: FieldNumbers, arm: Arm): Ability | undefined {
  if (n.protected >= 2 || n.taken >= 160 && arm === 'shield') return 'protection'
  if (n.flank > 0) return 'mobility'
  if (n.counters >= 2) return 'composure'
  if (n.fatigue >= 6) return 'endurance'
  if (n.effective >= 2 || n.damage >= 120) return 'siege'
}
