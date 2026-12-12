import { MathUtils } from 'three'
import { GATE, POINT } from '../core/battleEngineV3Rules'
import type { BattleEvent, Side, ThreeLaneBattle } from '../core/threeLaneBattle'

export type FlagCapture = Extract<BattleEvent, { kind: 'objective' }>

export function laneProgress(game: ThreeLaneBattle) {
  if (game.objective) return (game.decision?.objective?.lanes ?? game.objectiveLines()).map(line => line.progress)
}

export function gatePressure(progress = 0) {
  const amount = Math.abs(progress)
  return amount >= 90 ? 'critical' : amount >= GATE / POINT ? 'siege' : undefined
}

export function bannerName(name: string) {
  return /^(夏侯|诸葛|司马|公孙|皇甫|太史|乐正)/.exec(name)?.[0] ?? name[0]
}

// A full meter can be held at 99. Only the actual flag ruling transfers the camp,
// including the defender's tie-break if both sides cross on the same step.
export function flagAt(camp: Side, time: number, capture?: FlagCapture) {
  if (capture?.phase !== 'flag' || capture.side === camp || time < capture.time) return { side: camp, raise: 1 }
  const age = time - capture.time
  return age < .4
    ? { side: camp, raise: 1 - MathUtils.smoothstep(age, 0, .4) }
    : { side: capture.side, raise: MathUtils.smoothstep(age, .4, 1.15) }
}
