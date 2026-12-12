import type { Arm, Lane, RearEvent, Side } from './threeLaneBattle'
import type { Ability } from './officerAbilities'

export type FieldNumbers = {
  routs?: number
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

// Keep the displayed components and score in the same integer tenths.
export type Contribution = { label: string; points: number }

export function fieldRating(unit: Pick<BattleStatRow, 'arm' | 'numbers' | 'full' | 'survivors' | 'casualty'>,
  won: boolean, flag: boolean) {
  const { arm, numbers: n, survivors, full, casualty } = unit
  const parts: Contribution[] = []
  const duties: Contribution[] = []
  const add = (label: string, tenths: number, duty = true) => {
    if (!Math.round(tenths)) return
    const part = { label, points: Math.round(tenths) / 10 }
    parts.push(part)
    if (duty) duties.push(part)
  }
  add('出阵', 54, false)
  if (won) add('胜局', 8, false)
  const damage = '杀伤' + Math.round(n.damage)
  add(damage, Math.min(28, n.damage / 43), false)
  add('余兵' + survivors, full ? 4 * survivors / full : 0, false)
  if (arm === 'shield') {
    add('承伤' + Math.round(n.taken), Math.min(9, n.taken / 75))
    add('铁壁减损' + Math.round(n.shieldSaved ?? 0), Math.min(4, (n.shieldSaved ?? 0) / 25))
  }
  add('护弓' + n.protected + '轮', Math.min(10, n.protected * 2))
  add('克制' + n.counters + '次', Math.min(8, n.counters * (arm === 'spear' ? 2 : 1)))
  if (arm === 'archer') add('有效齐射' + n.effective + '/' + n.rounds, Math.min(9, n.effective))
  add('侧击' + n.flank + '次', Math.min(12, n.flank * 4))
  if (flag) add('夺旗', 15)
  const loss = casualty === 'captured' ? '被俘' : '重伤'
  if (casualty) add(loss, -13, false)
  const score = Math.min(100, parts.reduce((sum, part) => sum + Math.round(part.points * 10), 0)) / 10
  const highlights = duties.sort((a, b) => b.points - a.points).map(part => part.label)
  if (casualty) highlights.splice(1, 0, loss)
  if (n.damage > 0) highlights.push(damage)
  const comment = highlights.slice(0, 2).join(' · ') || '未录得杀伤或专项贡献'
  return { score, comment, parts }
}
