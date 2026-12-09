import { expect, it } from 'vitest'
import type { Arm } from '../core/threeLaneBattle'
import { formationRanks, visibleRankSize } from './formationRanks'

it.each<[Arm, number[]]>([
  ['shield', [6, 6, 6, 6]], ['infantry', [6, 6, 6, 6]], ['spear', [5, 5, 5, 5]],
  ['archer', [6, 6, 6]], ['lightCavalry', [1, 2, 3, 4, 5]], ['spearCavalry', [1, 2, 3, 4, 5]],
])('%s 的满编行列、兵力减员和空队', (arm, files) => {
  const slots = formationRanks(arm)
  expect(files.map((_, i) => slots.filter((slot) => slot.rank === i).length)).toEqual(files)
  expect(new Set(slots.map((slot) => slot.x + '/' + slot.z)).size).toBe(slots.length)
  expect(visibleRankSize(arm, 800, 800)).toBe(slots.length)
  const half = visibleRankSize(arm, 400, 800)
  expect(half).toBe(Math.ceil(slots.length / 2))
  expect(new Set(slots.slice(0, half).map((s) => s.rank)).size).toBe(files.length)
  expect(visibleRankSize(arm, 1, 800)).toBe(1)
  expect(visibleRankSize(arm, 0, 800)).toBe(0)
})
