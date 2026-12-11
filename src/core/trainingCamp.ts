import type { Hero } from './model'
import type { Ability } from './officerAbilities'

export const CAMP_SEATS = 2
export const TRAINING_COST = 80
export const RECOVERY_COST = 100
export const REST_STAMINA = 30
export const RECOVERY_STAMINA = 25
export const RECOVERY_INJURY = 2

export type CampAssignment = { officerId: string; turn: number } &
  ({ kind: 'recovery' } | { kind: 'training'; ability: Ability })

export function recoveryOutlook(officer: Hero, turn: number) {
  const injury = Math.max(0, officer.injured - 1 - RECOVERY_INJURY)
  const stamina = Math.min(100, officer.stamina + REST_STAMINA + RECOVERY_STAMINA)
  return { injury, stamina, returnTurn: turn + 1 + injury,
    returnStamina: Math.min(100, stamina + injury * REST_STAMINA) }
}
