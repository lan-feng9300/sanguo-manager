import type { Hero } from './model'
import { learningRate, type Ability } from './officerAbilities'
import { quoteScenario, quoteTrainingTier } from './economy'

export const CAMP_SEATS = 2
export const RECOVERY_COST = quoteScenario('recovery')
export const REST_STAMINA = 30
export const RECOVERY_STAMINA = 25
export const RECOVERY_INJURY = 2

const TRAINING_RULES = [
  { label: '入门', duration: 1, gain: 4.5, ceiling: 70 },
  { label: '进阶', duration: 2, gain: 5.2, ceiling: 85 },
  { label: '精研', duration: 3, gain: 5.9, ceiling: 95 },
  { label: '高阶', duration: 4, gain: 6.6, ceiling: 100 },
] as const

export function trainingTier(value: number) {
  return value >= 95 ? 3 : value >= 85 ? 2 : value >= 70 ? 1 : 0
}

export type CampActivity = { kind: 'recovery' } | { kind: 'training'; ability: Ability; gain?: number; originId?: string }
export type CampAssignment = { officerId: string; turn: number; dueTurn: number; cost: number } & CampActivity

export type TrainingChange = { officerId: string; ability: Ability; before: number; after: number }
export type TrainingImpact = { metricBefore: number; metricAfter: number; scoreBefore: number; scoreAfter: number }
export type TrainingResult = TrainingChange & {
  name: string; ratingBefore: number; ratingAfter: number; originId?: string; team?: TrainingImpact
}

export function recoveryOutlook(officer: Hero, turn: number) {
  const injury = Math.max(0, officer.injured - 1 - RECOVERY_INJURY)
  const stamina = Math.min(100, officer.stamina + REST_STAMINA + RECOVERY_STAMINA)
  return { injury, stamina, returnTurn: turn + 1 + injury,
    returnStamina: Math.min(100, stamina + injury * REST_STAMINA) }
}

export function courseOutlook(officer: Hero, current: number, limit: number, turn: number) {
  const tier = trainingTier(current)
  const rule = TRAINING_RULES[tier]
  const expected = Math.max(current, Math.min(limit, rule.ceiling, Math.round((current + rule.gain * learningRate(officer.age)) * 10) / 10))
  return { tier, label: rule.label, ceiling: rule.ceiling, duration: rule.duration, cost: quoteTrainingTier(tier),
    gain: Math.round((expected - current) * 10) / 10, current, limit, dueTurn: turn + rule.duration, expected }
}
