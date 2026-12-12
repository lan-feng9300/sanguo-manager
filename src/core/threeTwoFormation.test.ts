import { describe, expect, it } from 'vitest'
import { completeCamp } from './campFormation'
import { Campaign } from './campaign'
import { ThreeLaneBattle, onField, type BattleSpeed, type Lane, type Officer } from './threeLaneBattle'

const [left, center, right, bow, horse] = ['zhang-fei', 'guan-yu', 'zhao-yun', 'huang-zhong', 'ma-chao']
const five = [left, center, right, bow, horse]

function expedition(targets: [Lane, Lane] = ['mid', 'mid']) {
  const campaign = new Campaign(207, true)
  Object.assign(campaign.formation, { starters: [...five], reserves: ['wei-yan', 'dian-wei', 'jiang-wei'],
    shape: 'three-two', rearTargets: targets })
  const battle = campaign.startThreeLane({ ...completeCamp(campaign.formation)!, rules: 'manager' })!
  return { campaign, battle }
}
function until(b: ThreeLaneBattle, tick: number) {
  while (!b.winner && b.tick < tick) b.step()
}
const orders = (b: ThreeLaneBattle) => b.review().rearOrders ?? []
const volleys = (b: ThreeLaneBattle) => b.events.filter(e => e.kind === 'volley' && e.unitId === bow)

describe('三前两后', () => {
  it('旧档自由阵不变，切阵保留原调路，读档能重新出征并指向正选前将', () => {
    const old = Campaign.restore(JSON.parse(JSON.stringify(new Campaign(207, true).snapshot())))!
    const before = completeCamp(old.formation)!
    expect(before.rearTargets).toBeUndefined()
    old.formation.shape = 'three-two'
    old.formation.rearTargets = ['bot', 'top']
    const restored = Campaign.restore(JSON.parse(JSON.stringify(old.snapshot())))!
    const layout = completeCamp(restored.formation)!
    expect(layout.lanes).toEqual(['top', 'mid', 'bot', 'bot', 'top'])
    const battle = restored.startThreeLane({ ...layout, rules: 'manager' })!
    expect(battle.unit(layout.starters[3])?.rearTask?.allyId).toBe(layout.starters[2])
    expect(battle.unit(layout.starters[4])?.rearTask?.allyId).toBe(layout.starters[0])
    old.formation.shape = undefined
    expect(completeCamp(old.formation)).toEqual(before)
  })

  it('途中改援从真实位置折返，抵达前不参与战线或杀伤', () => {
    const { battle } = expedition(['mid', 'bot'])
    const s = battle.unit(horse)!
    const start = { x: s.x, z: s.z }
    expect(start.z).toBeGreaterThan(battle.unit(bow)!.z)
    until(battle, 30)
    const turn = { x: s.x, z: s.z }
    expect(turn.z).toBeGreaterThan(start.z)
    expect(battle.assignRear(horse, left)).toBe(true)
    expect(s).toMatchObject(turn)
    expect(battle.assignRear(horse, bow)).toBe(false)
    battle.step()
    expect(s.z).toBeLessThan(turn.z)
    while (!battle.winner && s.rearTask?.phase === 'moving') {
      expect(s.numbers.damage).toBe(0)
      expect(battle.objectiveLines().some(line => line.holders.includes(horse))).toBe(false)
      battle.step()
    }
    expect(s.lane).toBe('top')
    until(battle, 300)
    const record = orders(battle).filter(e => e.unitId === horse && e.allyId === left)
    expect(record.map(e => e.action)).toEqual(['assign', 'arrive', 'effect'])
    expect(record[2].time).toBeGreaterThan(record[1].time)
    expect(record[2].targetId).toBe('cao-ren')
    const near = expedition(['mid', 'mid']).battle
    until(near, 180)
    expect(orders(near).find(e => e.unitId === horse && e.action === 'arrive')!.time).toBeLessThan(record[1].time)
  })

  it('已离弦的齐射保留旧目标与冷却，射程外先移动，射程内可原地转向', () => {
    const { battle } = expedition()
    const archer = battle.unit(bow)!
    while (!battle.winner && !archer.volleys) battle.step()
    const next = archer.nextAttack
    battle.assignRear(bow, left)
    expect(archer.rearTask?.phase).toBe('moving')
    expect(archer.nextAttack).toBe(next)
    const x = archer.x
    battle.step()
    expect(archer.x).toBeGreaterThan(x)
    until(battle, 260)
    const effects = orders(battle).filter(e => e.unitId === bow && e.action === 'effect')
    expect(effects.map(e => [e.allyId, e.targetId])).toEqual([[center, 'cao-cao'], [left, 'cao-ren']])

    const second = expedition().battle
    until(second, 420)
    const unit = second.unit(bow)!
    const at = { x: unit.x, z: unit.z }
    expect(second.assignRear(bow, left)).toBe(true)
    expect(unit.rearTask?.phase).toBe('aiming')
    const round = unit.volleys
    while (!second.winner && unit.volleys === round) second.step()
    expect(unit).toMatchObject(at)
    expect(volleys(second).at(-1)).toMatchObject({ targetId: 'cao-ren', allyId: left })
  })

  it('双援共击一个敌人，每轮一靶，两翼没有同轮伤害', () => {
    const { battle } = expedition()
    until(battle, 650)
    const actions = orders(battle).filter(e => e.action === 'effect')
    expect(actions.map(e => [e.unitId, e.allyId, e.targetId, e.lane])).toEqual([
      [bow, center, 'cao-cao', 'mid'], [horse, center, 'cao-cao', 'mid'],
    ])
    const shots = battle.events.filter(e => e.kind === 'volley').filter(e => e.unitId === bow)
    expect(new Set(shots.map(e => e.round)).size).toBe(shots.length)
    expect(shots.length).toBe(battle.unit(bow)?.volleys)
    for (const id of [bow, horse]) {
      const numbers = battle.unit(id)!.laneNumbers
      expect(numbers.top?.damage ?? 0).toBe(0)
      expect(numbers.bot?.damage ?? 0).toBe(0)
      expect(numbers.mid?.damage).toBeGreaterThan(0)
    }
  })

  it('跨路射箭，守将的掩护时长与轮数归实际站位，弓伤归被射路', () => {
    const { battle } = expedition()
    until(battle, 180)
    expect(battle.assignRear(bow, left)).toBe(true)
    until(battle, 270)
    expect(battle.assignRear(bow, right)).toBe(true)
    until(battle, 1200)
    const cover = battle.review().covers.filter(c => c.guard === center && c.archer === bow)
    expect(cover.map(c => c.lane)).toEqual(['mid'])
    expect(cover[0].rounds).toBeGreaterThan(0)
    expect(cover[0].seconds).toBeGreaterThan(0)
    expect(battle.unit(bow)?.laneNumbers.bot?.ranged).toBeGreaterThan(0)
    expect(battle.unit(center)?.laneNumbers.bot?.protected ?? 0).toBe(0)
  })

  it.each(['withdraw', 'replace', 'rout'] as const)('%s 解除两处后援，随后可以点新的前将', (mode) => {
    const { battle } = expedition()
    until(battle, 180)
    if (mode === 'withdraw') expect(battle.withdraw(center)).toBe(true)
    if (mode === 'replace') expect(battle.deployReserve(0, 'mid', center).ok).toBe(true)
    if (mode === 'rout') {
      battle.unit(center)!.troops = 0
      battle.step()
    }
    for (const id of [bow, horse]) {
      expect(battle.unit(id)?.rearTask).toMatchObject({ phase: 'waiting' })
      expect(battle.assignRear(id, center)).toBe(false)
      expect(battle.assignRear(id, left)).toBe(true)
    }
    expect(orders(battle).filter(e => e.action === 'release' && e.allyId === center)).toHaveLength(2)
  })

  it('前将换防后给两秒改派，未改派的弓手跟上原路接防者，自动调度不记作手令', () => {
    const { battle } = expedition()
    until(battle, 45)
    expect(battle.deployReserve(0, 'mid', center).ok).toBe(true)
    expect(battle.assignRear(horse, left)).toBe(true)
    const commands = battle.commands.length
    until(battle, 104)
    expect(battle.unit(bow)?.rearTask?.phase).toBe('waiting')
    until(battle, 106)
    expect(battle.unit(horse)?.rearTask?.allyId).toBe(left)
    expect(battle.unit(bow)?.rearTask?.allyId).toBe('wei-yan')
    expect(battle.commands).toHaveLength(commands)
    expect(orders(battle).filter(e => e.reason === 'automatic')).toMatchObject([
      { unitId: bow, allyId: 'wei-yan', action: 'assign' },
    ])
    until(battle, 300)
    expect(volleys(battle).some(e => e.kind === 'volley' && e.allyId === 'wei-yan')).toBe(true)
  })

  it('前将溃退，黄忠遵守固守令，解除后可自行转援并从原地走向战场', () => {
    const { battle } = expedition()
    until(battle, 10)
    const archer = battle.unit(bow)!
    const at = { x: archer.x, z: archer.z }
    battle.setOrder(archer.lane, 'guard')
    battle.unit(center)!.troops = 0
    until(battle, 100)
    expect(archer).toMatchObject({ ...at, rearTask: { phase: 'waiting' } })
    battle.setOrder(archer.lane, 'push')
    until(battle, 165)
    expect([left, right]).toContain(archer.rearTask?.allyId)
    expect(archer.x).toBeGreaterThan(at.x)
  })

  it('近敌接战时不丢下阵地，脱离后继续转援，前将全离阵仍能自行推进', () => {
    const { battle } = expedition()
    const archer = battle.unit(bow)!
    const foe = battle.unit('cao-cao')!
    battle.withdraw(center)
    Object.assign(foe, { x: archer.x + 2, z: archer.z, lane: archer.lane })
    until(battle, 65)
    expect(archer.fighting).toBe(true)
    expect(archer.rearTask?.phase).toBe('waiting')
    foe.x = 10
    battle.step()
    expect([left, right]).toContain(archer.rearTask?.allyId)
    battle.withdraw(left)
    battle.withdraw(right)
    battle.withdraw(horse)
    const start = archer.x
    until(battle, 140)
    expect(archer.rearTask).toBeUndefined()
    expect(archer.x).toBeGreaterThan(start)
  })

  it('敌方同类后援从对面营地出发，只接同阵营前将的任务', () => {
    const { battle } = expedition()
    const officers: Officer[] = battle.squads.map(s => ({ ...s, id: 'mirror-' + s.id,
      side: s.side === 'shu' ? 'wei' : 'shu', x: -s.x,
      rearDeployment: s.rearTask ? { post: s.rearTask.post, allyId: 'mirror-' + center } : undefined,
      reinforcementAt: undefined, ambush: undefined }))
    const mirrored = new ThreeLaneBattle(316, { starters: ['mirror-cao-cao'], reserves: [], rules: 'manager' }, {}, {
      officers: officers.filter(o => o.side === 'shu' || five.includes(o.id.slice(7))),
      city: '演武', enemyName: '蜀', advisor: battle.advisor, morale: 100, objective: { scale: 'small', defender: 'wei' },
    })
    const rider = mirrored.unit('mirror-' + horse)!
    expect(rider.x).toBe(-battle.unit(horse)!.x)
    expect(mirrored.assignRear(rider.id, 'mirror-cao-cao')).toBe(false)
    expect(mirrored.assignRear(rider.id, 'mirror-' + left)).toBe(true)
    until(mirrored, 210)
    expect(orders(mirrored)).toContainEqual(expect.objectContaining({
      unitId: rider.id, allyId: 'mirror-' + left, side: 'wei', action: 'arrive', lane: 'top',
    }))
  })

  it('两档倍速同令逐事件和写回相同，换防全程每方最多五队', () => {
    const play = (speed: BattleSpeed) => {
      const { campaign, battle } = expedition(['mid', 'bot'])
      const peaks = [0, 0]
      while (!battle.winner) {
        if (battle.tick === 30) battle.assignRear(horse, left)
        if (battle.tick === 240) battle.assignRear(bow, left)
        if (battle.tick === 330) expect(battle.deployReserve(0, 'top', left).ok).toBe(true)
        battle.step(speed)
        for (const [i, side] of ['shu', 'wei'].entries()) {
          peaks[i] = Math.max(peaks[i], battle.squads.filter(s => onField(s) && s.side === side).length)
        }
      }
      expect(peaks).toEqual([5, 5])
      expect(battle.squads.some(s => s.rearTask?.allyId)).toBe(false)
      expect(battle.assignRear(bow, right)).toBe(false)
      const result = campaign.settleThreeLane()!
      const restored = Campaign.restore(JSON.parse(JSON.stringify(campaign.snapshot())))!
      expect(restored.result?.statistics?.rearOrders).toEqual(result.statistics?.rearOrders)
      return [battle.decision, battle.events, result, campaign.snapshot()]
    }
    expect(play(1)).toEqual(play(1.5))
  })
})
