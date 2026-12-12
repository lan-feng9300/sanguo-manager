import { expect, it } from 'vitest'
import { ARM_STATS, ROSTER, type Arm } from '../core/threeLaneBattle'
import { formationRanks, MAX_FRONT_SIZE, MAX_RANK_SIZE, visibleRankSize } from './formationRanks'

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

function dimensions(arm: Arm, full: number, remaining = full) {
  const slots = formationRanks(arm, full).slice(0, visibleRankSize(arm, remaining, full))
  const x = slots.map(slot => slot.x), z = slots.map(slot => slot.z)
  return {
    count: slots.length, front: Math.max(...x),
    depth: Math.max(...x) - Math.min(...x), width: Math.max(...z) - Math.min(...z),
  }
}

it.each(Object.keys(ARM_STATS) as Arm[])('%s 八队分兵与单队大军均扩大阵面，前沿不越过常规接敌线', arm => {
  const regular = dimensions(arm, 800)
  let previous = dimensions(arm, 120)
  for (const full of [625, 1250, 1875, 5000, 10000, 15000]) {
    const current = dimensions(arm, full)
    expect(current.count).toBeGreaterThan(previous.count)
    expect(current.width).toBeGreaterThan(previous.width)
    expect(current.depth).toBeGreaterThan(previous.depth)
    expect(current.front).toBeLessThanOrEqual(regular.front)
    expect(current.width).toBeLessThanOrEqual(4.4)
    const slots = formationRanks(arm, full)
    expect(new Set(slots.map(s => s.x + '/' + s.z)).size).toBe(current.count)
    expect(slots.filter(s => s.rank === 0).length).toBeLessThanOrEqual(MAX_FRONT_SIZE)
    const half = dimensions(arm, full, full / 2)
    expect(half.count).toBe(Math.ceil(current.count / 2))
    expect(half.width).toBeLessThan(current.width)
    expect(visibleRankSize(arm, 1, full)).toBe(1)
    expect(visibleRankSize(arm, 0, full)).toBe(0)
    previous = current
  }
  expect(visibleRankSize(arm, 1, 1)).toBe(1)
  expect(visibleRankSize(arm, 1000, 0)).toBe(0)
  expect(visibleRankSize(arm, 1e7, 1e6)).toBe(previous.count)
  expect(previous.count).toBeLessThanOrEqual(MAX_RANK_SIZE)
  expect(MAX_RANK_SIZE).toBeLessThanOrEqual(90)
})

it('八将按原有兵力占比分兵，五千、一万、一万五千人的可见人数逐档明显增加', () => {
  const army = ROSTER.filter(s => s.side === 'shu')
  expect(army).toHaveLength(8)
  const total = army.reduce((sum, s) => sum + s.maxTroops, 0)
  const counts = [5000, 10000, 15000].map(size => army.reduce((sum, s) => {
    const full = Math.round(s.maxTroops / total * size)
    return sum + visibleRankSize(s.arm, full, full)
  }, 0))
  expect(counts[1]).toBeGreaterThan(counts[0] * 1.5)
  expect(counts[2]).toBeGreaterThan(counts[1] * 1.25)
})
