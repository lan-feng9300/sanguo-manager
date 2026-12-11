import { expect, it } from 'vitest'
import { ROSTER, ThreeLaneBattle, onField, DEFAULT_FORMATION } from './threeLaneBattle'

const match = (seed = 316) => new ThreeLaneBattle(seed, DEFAULT_FORMATION, {}, {
  officers: ROSTER, city: '宛城', enemyName: '魏', morale: 100,
  advisor: { id: 'liang', name: '诸葛亮', strategy: 82 },
  objective: { scale: 'regular', defender: 'wei', castleDefense: 0.08 },
})

it('逐拍验证双方五席上限，包括转援中的队伍', () => {
  for (const seed of [1, 316, 2026]) {
    const battle = match(seed)
    for (let step = 0; step < 2160 && !battle.winner && !battle.pursuit; step++) {
      battle.step()
      for (const side of ['shu', 'wei'] as const) {
        expect(battle.squads.filter((unit) => unit.side === side && onField(unit)).length).toBeLessThanOrEqual(5)
      }
    }

  }
})

it('敌军满五席时两支预备队留营，空出一席只出一队且行军即占席', () => {
  const battle = match()
  for (const unit of battle.squads) {
    unit.nextAttack = Infinity
    unit.nextSkill = Infinity
  }
  const active = () => battle.squads.filter((unit) => unit.side === 'wei' && onField(unit))
  const runUntil = (time: number) => {
    while (battle.elapsed < time && !battle.winner && !battle.pursuit) battle.step()
  }

  runUntil(36)
  expect(active()).toHaveLength(5)
  expect(battle.unit('xu-huang')?.state).toBe('reserve')
  expect(battle.unit('yu-jin')?.state).toBe('reserve')

  battle.unit('cao-ren')!.state = 'defeated'
  runUntil(38.03)
  expect(battle.unit('xu-huang')?.state).toBe('marching')
  expect(active()).toHaveLength(5)
  runUntil(40)
  expect(battle.unit('yu-jin')?.state).toBe('reserve')

  battle.unit('xiahou-yuan')!.state = 'defeated'
  runUntil(44)
  expect(battle.events.flatMap((event) => event.kind === 'march' ? [event.unitId] : [])).toEqual(['xu-huang', 'yu-jin'])
  expect(active()).toHaveLength(5)
})

it('徐晃先占用全军空席，抵达左翼后才挡线', () => {
  const battle = match()
  for (const unit of battle.squads) {
    unit.nextAttack = Infinity
    unit.nextSkill = Infinity
  }
  battle.unit('xiahou-yuan')!.state = 'defeated'
  while (battle.elapsed < 18) battle.step()
  expect(battle.unit('cao-ren')?.lane).toBe('top')
  expect(battle.unit('dian-wei')?.lane).toBe('top')
  expect(battle.unit('xu-huang')).toMatchObject({ state: 'marching', lane: 'top' })
  expect(battle.objectiveLines()[0].holders).not.toContain('xu-huang')
  while (battle.unit('xu-huang')?.state === 'marching') battle.step()
  expect(battle.unit('xu-huang')).toMatchObject({ state: 'frontline', lane: 'top' })
})
