import type { Faction } from './model'

export type GarrisonUnit = { troops: number; ceiling: number; captured?: true; injuredUntil?: number }
export type Garrison = { owner: Faction; units: Record<string, GarrisonUnit>; pool: number; lastBattle: number }
export type TroopMovement = { turn: number; from: string; to: string; troops: number; kind: 'dispatch' | 'arrival' | 'assignment' }

export function garrisonTotal(garrison: Garrison) {
  return garrison.pool + Object.values(garrison.units).reduce((sum, unit) => sum + unit.troops, 0)
}

export function garrisonUnitReady(unit: GarrisonUnit, turn: number) {
  return !unit.captured && (unit.injuredUntil ?? 0) <= turn
}
