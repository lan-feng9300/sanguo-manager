import { describe, expect, it } from 'vitest'
import {
  BATTLE_STEP, LANES, LANE_INFO, THREE_LANE_RULES, ThreeLaneBattle, campGate,
  combatModifiers, laneAt, terrainModifiers, withinZone,
  type BattleSpeed, type Lane, type Point, type Stance,
} from './threeLaneBattle'

const rules = THREE_LANE_RULES
const steps = (seconds: number) => Math.round(seconds / BATTLE_STEP)
const advance = (battle: ThreeLaneBattle, seconds: number, speed: BattleSpeed = 1) => {
  for (let i = 0; i < steps(seconds); i++) battle.step(speed)
}
const squad = (battle: ThreeLaneBattle, id: string) => battle.unit(id)!
const fieldSquads = (battle: ThreeLaneBattle) => battle.squads.filter((s) =>
  s.side === 'shu' && (s.state === 'frontline' || s.state === 'marching'),
)
function isolate(battle: ThreeLaneBattle, ids: string[]) {
  for (const s of battle.squads) {
    if (!ids.includes(s.id)) s.state = 'defeated'
  }
}
function position(battle: ThreeLaneBattle, id: string, { x, z }: Point, lane: Lane = 'mid') {
  return Object.assign(squad(battle, id), { x, z, lane })
}

describe('三路地形', () => {
  it('以固定营寨和三条地形带划分沙盘', () => {
    expect(rules.field).toMatchObject({ minX: -23, maxX: 23, campX: 21.3, gateX: 19.4 })
    expect(campGate('shu').x).toBeLessThan(-15)
    expect(campGate('wei').x).toBeGreaterThan(15)
    expect(LANES.map((lane) => laneAt(LANE_INFO[lane].z))).toEqual(LANES)
    expect(laneAt(-3.2)).toBe('top')
    expect(laneAt(3.2)).toBe('bot')
  })

  it('左翼提升步战防御并限制两种骑兵，中路保持标准值，右翼强化轻骑', () => {
    for (const arm of ['shield', 'spear', 'infantry'] as const) {
      const unit = { arm, lane: 'top', stamina: 100 } as const
      expect(terrainModifiers('top', arm).defense).toBe(1.15)
      expect(combatModifiers(unit, 'push').damageTaken).toBeCloseTo(1 / 1.15)
    }
    for (const arm of ['lightCavalry', 'spearCavalry'] as const) {
      expect(terrainModifiers('top', arm)).toEqual({ defense: 1, speed: 0.8, chargeDamage: 0.8, chargeMorale: 1 })
      expect(terrainModifiers('mid', arm)).toEqual({ defense: 1, speed: 1, chargeDamage: 1, chargeMorale: 1 })
    }
    expect(terrainModifiers('bot', 'spearCavalry').speed).toBe(1)
    expect(terrainModifiers('bot', 'lightCavalry')).toEqual({ defense: 1, speed: 1.2, chargeDamage: 1.25, chargeMorale: 1.25 })
  })
})

describe('实时姿态、体能和士气', () => {
  function encounter(order: Stance) {
    const battle = new ThreeLaneBattle(42)
    isolate(battle, ['guan-yu', 'cao-cao'])
    const shu = position(battle, 'guan-yu', { x: -1.075, z: 0 })
    const wei = position(battle, 'cao-cao', { x: 1.075, z: 0 })
    shu.nextAttack = wei.nextAttack = 0
    battle.setOrder('mid', order)
    battle.step()
    return {
      damage: wei.maxTroops - wei.troops,
      taken: shu.maxTroops - shu.troops,
      stamina: 100 - shu.stamina,
    }
  }

  it('各路姿态独立生效并影响实际攻防与体能耗损', () => {
    const battle = new ThreeLaneBattle()
    battle.setOrder('top', 'push')
    battle.setOrder('mid', 'guard')
    expect(battle.orders).toEqual({ top: 'push', mid: 'guard', bot: 'attack' })

    const guard = encounter('guard'), push = encounter('push'), attack = encounter('attack')
    expect(guard.damage).toBeCloseTo(push.damage)
    expect(guard.taken).toBeCloseTo(push.taken * 0.75)
    expect(guard.stamina).toBeCloseTo(push.stamina * 0.55)
    expect(attack.damage).toBeCloseTo(push.damage * 1.25)
    expect(attack.stamina).toBeCloseTo(push.stamina * 2)
  })

  it('固守停在原位，推进和强攻的移动速度相差 15%', () => {
    const run = (order: Stance) => {
      const battle = new ThreeLaneBattle()
      isolate(battle, ['guan-yu'])
      const s = position(battle, 'guan-yu', { x: 0, z: 0 })
      battle.setOrder('mid', order)
      advance(battle, 1)
      return s.x
    }
    expect(run('guard')).toBe(0)
    expect(run('push')).toBeGreaterThan(1)
    expect(run('attack')).toBeCloseTo(run('push') * 1.15)
  })

  it('体能低于 30 才削弱攻防，接应期耗尽后作伤俘判定', () => {
    const battle = new ThreeLaneBattle()
    isolate(battle, ['guan-yu', 'cao-cao'])
    const shu = position(battle, 'guan-yu', { x: -1.075, z: 0 })
    const wei = position(battle, 'cao-cao', { x: 1.075, z: 0 })
    shu.nextAttack = wei.nextAttack = Infinity
    shu.stamina = 30
    expect(combatModifiers(shu, 'push')).toMatchObject({ attack: 1, damageTaken: 1 })
    shu.stamina = 29
    shu.morale = 0.04
    expect(combatModifiers(shu, 'push').attack).toBe(0.7)
    expect(combatModifiers(shu, 'push').damageTaken).toBeCloseTo(1 / 0.7)
    battle.step()
    expect(shu.state).toBe('frontline')
    expect(shu.morale).toBe(0)
    expect(shu.dangerUntil).toBe(battle.tick + steps(2.5))
    advance(battle, 2.5 - BATTLE_STEP)
    expect(shu.state).toBe('frontline')
    battle.step()
    expect(shu.state).toMatch(/routed|captured/)
  })

  it('危殆期允许鸣金保兵；错过接应期时可被俘或重伤', () => {
    const prepare = (seed: number) => {
      const battle = new ThreeLaneBattle(seed)
      const target = squad(battle, 'zhang-fei')
      target.morale = 19
      battle.step()
      return { battle, target }
    }
    const recall = prepare(316)
    advance(recall.battle, 2.5 - BATTLE_STEP)
    const troops = recall.target.troops
    expect(recall.battle.withdraw(recall.target.id)).toBe(true)
    advance(recall.battle, 3)
    expect(recall.target.troops).toBe(troops)
    expect(recall.target.casualty).toBeUndefined()

    const outcomes = Array.from({ length: 40 }, (_, seed) => {
      const { battle, target } = prepare(seed)
      advance(battle, 2.5)
      return target.casualty
    })
    expect(outcomes).toContain('injured')
    expect(outcomes).toContain('captured')
    expect(outcomes.filter(Boolean).length).toBeGreaterThan(28)
  })
})

describe('后营换防', () => {
  it('满托盘连续鸣金和换防时，未出营的姜维始终占原位并可实际驰援', () => {
    const battle = new ThreeLaneBattle()
    const jiang = squad(battle, 'jiang-wei')
    expect(battle.withdraw('guan-yu')).toBe(true)
    expect(battle.withdraw('huang-zhong')).toBe(true)
    const protectedSeat = () => {
      expect(battle.reserveInSeat(2)).toBe(jiang)
      expect(jiang).toMatchObject({ state: 'reserve', deployed: false, stamina: 100 })
      expect(battle.reliefPlan(2, 'bot')).toMatchObject({ ok: true, incoming: { id: jiang.id } })
    }
    protectedSeat()
    expect(battle.deployReserve(0, 'mid', 'zhang-fei').ok).toBe(true)
    expect(battle.deployReserve(1, 'top').ok).toBe(true)
    for (let step = 0; step < 180; step++) {
      battle.step()
      protectedSeat()
      const ids = battle.seats.map((_, i) => battle.reserveInSeat(i)?.id).filter(Boolean)
      expect(new Set(ids).size).toBe(ids.length)
    }
    expect(battle.deployReserve(2, 'bot')).toMatchObject({ ok: true, incoming: { id: jiang.id } })
    expect(jiang).toMatchObject({ deployed: true, state: 'marching' })
    advance(battle, 3.3)
    expect(jiang.state).toBe('frontline')
  })

  it.each([1, 1.5] as const)('在 %sx 从营门实走 2.6–3.2 秒并允许交接重叠', (speed) => {
    const battle = new ThreeLaneBattle()
    const incoming = squad(battle, 'zhao-yun')
    const outgoing = squad(battle, 'guan-yu')
    const ally = squad(battle, 'wei-yan')
    ally.morale = 48
    outgoing.troops = 184
    outgoing.stamina = 21
    const accepted = battle.deployReserve(0, 'bot', outgoing.id)
    expect(accepted.ok).toBe(true)
    expect(incoming).toMatchObject({ ...campGate('shu'), state: 'marching', stamina: 100 })
    expect(outgoing.state).toBe('retreating')
    expect(battle.seats[0]).toEqual({ unitId: outgoing.id, sentId: incoming.id })
    expect(fieldSquads(battle)).toHaveLength(5)
    expect(battle.squads.filter((s) => s.side === 'shu' && ['frontline', 'marching', 'retreating'].includes(s.state))).toHaveLength(6)

    advance(battle, 1, speed)
    expect(incoming.state).toBe('marching')
    expect(incoming.x).toBeGreaterThan(campGate('shu').x + 1)
    expect(incoming.z).toBeGreaterThan(0)
    advance(battle, rules.march.min - 1 - BATTLE_STEP, speed)
    expect(incoming.state).toBe('marching')
    advance(battle, rules.march.max - rules.march.min + BATTLE_STEP, speed)
    expect(incoming.state).toBe('frontline')
    expect(laneAt(incoming.z)).toBe('bot')
    expect(incoming.raidUntil).toBeCloseTo(battle.elapsed + rules.skills.raidSeconds, 0)
    expect(battle.events.some((event) => event.kind === 'rally' && event.unitId === incoming.id)).toBe(true)
    expect(battle.squads.find((s) => s.id === outgoing.id)?.troops).toBe(184)
    expect(battle.elapsed).toBeCloseTo(rules.march.max * speed)
  })

  it('满编拖至战线会接替该线薄弱队，不重复派同一席', () => {
    const battle = new ThreeLaneBattle()
    const weakest = squad(battle, 'wei-yan')
    weakest.troops = 318
    const first = battle.deployReserve(1, 'bot')
    expect(first.ok && first.outgoing?.id).toBe(weakest.id)
    expect(weakest.state).toBe('retreating')
    expect(fieldSquads(battle)).toHaveLength(5)
    expect(battle.deployReserve(1, 'bot')).toEqual({ ok: false, reason: 'unavailable' })
    expect(battle.deployReserve(0, 'top', 'cao-ren')).toEqual({ ok: false, reason: 'target' })
    expect(fieldSquads(battle)).toHaveLength(5)
  })

  it('有空位时只驰援，不鸣金撤换其他部队', () => {
    const battle = new ThreeLaneBattle()
    expect(battle.withdraw('guan-yu')).toBe(true)
    const launch = battle.deployReserve(0, 'top')
    expect(launch.ok && launch.outgoing).toBeUndefined()
    expect(squad(battle, 'dian-wei').state).toBe('frontline')
    expect(fieldSquads(battle)).toHaveLength(5)
  })

  it('鸣金后在飞箭命中前脱离接触，归营保兵并恢复到满体能', () => {
    const battle = new ThreeLaneBattle()
    const shu = position(battle, 'zhang-fei', { x: -2, z: 0 })
    const archer = position(battle, 'xiahou-yuan', { x: 4, z: 0 })
    isolate(battle, [shu.id, archer.id, 'zhao-yun', 'ma-chao', 'jiang-wei'])
    shu.troops = 231
    shu.stamina = 18
    archer.nextAttack = 0
    battle.step()
    expect(battle.events.some((e) => e.kind === 'volley')).toBe(true)
    expect(battle.withdraw(shu.id)).toBe(true)
    expect(battle.withdraw(shu.id)).toBe(false)
    expect(shu.state).toBe('retreating')
    expect(squad(battle, 'zhao-yun').state).toBe('reserve')
    const launch = battle.deployReserve(0, 'mid')
    expect(launch.ok && launch.outgoing).toBeUndefined()
    expect(battle.seats[0].unitId).toBe(shu.id)
    advance(battle, 3)
    expect(shu).toMatchObject({ state: 'resting', troops: 231 })
    expect(shu.stamina).toBeGreaterThan(18)
    expect(battle.deployReserve(0, 'mid')).toEqual({ ok: false, reason: 'unavailable' })
    advance(battle, 9)
    expect(shu).toMatchObject({ state: 'reserve', stamina: 100, troops: 231 })
    expect(battle.deployReserve(0, 'top').ok).toBe(true)
  })
})

describe('军师锦囊', () => {
  it('火墙有精确前摇与斜向范围，只在七秒内持续伤害魏军', () => {
    const battle = new ThreeLaneBattle()
    const target = position(battle, 'cao-ren', { x: -14.25, z: 0 })
    const friendly = position(battle, 'zhang-fei', { x: -15.8, z: 0 })
    isolate(battle, [target.id, friendly.id])
    battle.setOrder('mid', 'guard')
    friendly.nextAttack = target.nextAttack = Infinity
    friendly.nextSkill = Infinity
    const at = { x: -14.6, z: 0 }
    expect(battle.cast('fire', at)).toBe(true)
    expect(battle.strategy).toBe(rules.strategy.initial - rules.strategy.fire.cost)
    const zone = battle.zones[0]
    expect(withinZone(zone, { x: at.x + 1.55, z: -2.08 })).toBe(true)
    expect(withinZone(zone, { x: at.x, z: 2.55 })).toBe(false)
    advance(battle, 1.2 - BATTLE_STEP, 1.5)
    expect(target.troops).toBe(target.maxTroops)
    expect(battle.elapsed).toBeGreaterThan(1.2)
    battle.step(1.5)
    expect(target.troops).toBeLessThan(target.maxTroops)
    expect(target.morale).toBeLessThan(100)
    advance(battle, 7, 1.5)
    expect(battle.zones).toHaveLength(0)
    expect(target.maxTroops - target.troops).toBeCloseTo(7 * rules.strategy.fire.damagePerSecond, 4)
    expect(friendly.troops).toBe(friendly.maxTroops)
    expect(battle.events.filter((event) => event.kind === 'activate')).toHaveLength(1)
  })

  it('迷雾等待一秒，只削弱雾内或射向雾内的魏军弓箭', () => {
    const battle = new ThreeLaneBattle()
    const inside = { x: 3, z: 0 }, outside = { x: 10, z: 2 }
    const clear = battle.arrowAccuracy('wei', inside, outside)
    expect(battle.cast('fog', inside)).toBe(true)
    expect(battle.strategy).toBe(rules.strategy.initial - rules.strategy.fog.cost)
    advance(battle, 1 - BATTLE_STEP)
    expect(battle.arrowAccuracy('wei', outside, inside)).toBe(clear)
    battle.step()
    expect(battle.arrowAccuracy('wei', outside, inside)).toBeCloseTo(clear * 0.35)
    expect(battle.arrowAccuracy('wei', inside, outside)).toBeCloseTo(clear * 0.35)
    expect(battle.arrowAccuracy('shu', inside, outside)).toBe(clear)
    expect(battle.arrowAccuracy('wei', outside, { x: 11, z: 0 })).toBe(clear)
    advance(battle, 7)
    expect(battle.arrowAccuracy('wei', outside, inside)).toBe(clear)
  })

  it('迷雾削弱实战中的敌骑破阵伤害和额外士气冲击', () => {
    function charge(fog: boolean) {
      const battle = new ThreeLaneBattle()
      isolate(battle, ['zhang-liao', 'guan-yu'])
      const rider = position(battle, 'zhang-liao', { x: 7, z: 0 })
      const victim = position(battle, 'guan-yu', { x: -5, z: 0 })
      battle.setOrder('mid', 'guard')
      rider.nextAttack = victim.nextAttack = Infinity
      if (fog) battle.cast('fog', { x: 0, z: 0 })
      advance(battle, 1)
      rider.x = 1.8
      victim.x = -0.35
      rider.nextSkill = 0
      rider.chargeArmed = 'arrival'
      const beforeCharge = victim.troops
      battle.step()
      expect(battle.events.some((event) => event.kind === 'charge')).toBe(true)
      expect(battle.events).toContainEqual(expect.objectContaining({
        kind: 'signature', skill: 'pierce', unitId: rider.id, damage: Math.round(beforeCharge - victim.troops),
      }))
      return [victim.maxTroops - victim.troops, 100 - victim.morale]
    }
    const [clearDamage, clearMorale] = charge(false)
    const [fogDamage, fogMorale] = charge(true)
    expect(fogDamage).toBeCloseTo(clearDamage * rules.strategy.fog.enemyChargePower)
    expect(fogMorale).toBeCloseTo(clearMorale * rules.strategy.fog.enemyChargePower)
  })

  it('拒绝越界或计谋值不足并自然回复计谋', () => {
    const battle = new ThreeLaneBattle()
    expect(battle.cast('fire', { x: rules.field.maxX + 0.1, z: 0 })).toBe(false)
    expect(battle.cast('fog', { x: 7, z: NaN })).toBe(false)
    expect(battle.cast('fire', { x: rules.field.minX, z: -9.8 })).toBe(true)
    expect(battle.cast('fire', { x: rules.field.maxX, z: 9.8 })).toBe(true)
    expect(battle.cast('fog', { x: 0, z: 0 })).toBe(false)
    expect(battle.zones).toHaveLength(2)
    advance(battle, 5)
    expect(battle.strategy).toBeCloseTo(2 + 5 * rules.strategy.regenPerSecond)
  })
})

describe('无缝绝活和整场会战', () => {
  it('铁壁只在首次跌破半兵时生效三秒，长枪击退造成两秒迟滞', () => {
    const battle = new ThreeLaneBattle()
    const shield = position(battle, 'dian-wei', { x: -1.075, z: 0 })
    const rider = position(battle, 'zhang-liao', { x: 1.075, z: 0 })
    const spear = position(battle, 'zhang-fei', { x: -2.6, z: 0.5 })
    isolate(battle, [shield.id, rider.id, spear.id])
    shield.troops = shield.maxTroops * 0.5 + 3
    spear.nextSkill = Infinity
    shield.nextAttack = Infinity
    rider.nextAttack = 0
    rider.chargeArmed = null
    battle.step()
    expect(shield.usedShield).toBe(true)
    expect(shield.shieldUntil - battle.elapsed).toBe(3)
    spear.nextSkill = 0
    battle.step()
    expect(rider.slowedUntil - battle.elapsed).toBeCloseTo(2)
    expect(rider.x).toBeGreaterThan(1.7)
    expect(battle.events).toContainEqual(expect.objectContaining({
      kind: 'signature', skill: 'roar', unitId: spear.id, targets: [expect.objectContaining({ id: rider.id })],
    }))
    advance(battle, 4)
    expect(battle.events.filter((e) => e.kind === 'shield')).toHaveLength(1)
    expect(battle.events.filter((e) => e.kind === 'signature' && e.skill === 'shield')).toHaveLength(1)
  })

  it.each([5, 6, 7])('★%i 弓将第三轮穿杨，只有七星放大型金羽，冷却中恢复齐射', (stars) => {
    const battle = new ThreeLaneBattle()
    const archer = position(battle, 'huang-zhong', { x: -6, z: 0 })
    const front = position(battle, 'cao-ren', { x: 1.1, z: 0 })
    position(battle, 'cao-cao', { x: 3.2, z: 0.7 })
    isolate(battle, [archer.id, front.id, 'cao-cao'])
    archer.nextSkill = 0
    archer.stars = stars
    for (let i = 0; i < 3; i++) {
      archer.nextAttack = 0
      battle.step()
    }
    expect(archer.volleys).toBe(3)
    const shots = battle.events.filter((e) => e.kind === 'volley')
    expect(shots.map((e) => e.gold)).toEqual([false, false, stars === 7, stars === 7])
    expect(shots.map((e) => e.arrowCount)).toEqual(stars === 7 ? [8, 4, 8, 8] : [8, 4, 2, 2])
    const signatures = battle.events.filter((e) => e.kind === 'signature' && e.skill === 'volley')
    expect(signatures).toHaveLength(1)
    expect(signatures[0]).toMatchObject({ unitId: archer.id, targets: [{ id: front.id }, { id: 'cao-cao' }] })
    expect(battle.reports.some((r) => r.text.includes('百步穿杨'))).toBe(true)
    for (let i = 0; i < 3; i++) {
      archer.nextAttack = 0
      battle.step()
    }
    expect(archer.volleys).toBe(6)
    expect(battle.events.filter((e) => e.kind === 'signature' && e.skill === 'volley')).toHaveLength(1)
  })

  it('开场绝活错相，整场重复绝活遵守各自的真实战斗冷却', () => {
    const battle = new ThreeLaneBattle(316)
    expect(battle.unit('zhang-fei')!.nextSkill - battle.unit('guan-yu')!.nextSkill).toBeGreaterThan(2)
    expect(battle.unit('cao-cao')!.nextSkill - battle.unit('zhang-fei')!.nextSkill).toBeGreaterThan(2)
    const previous = new Map<string, number>()
    let repeats = 0
    for (let i = 0; i < 30 * 75 && !battle.winner; i++) {
      const start = battle.events.length
      battle.step()
      for (const event of battle.events.slice(start)) {
        if (event.kind !== 'signature') continue
        const last = previous.get(event.unitId)
        if (last !== undefined) {
          const cooldown = event.skill === 'roar' ? 16 : event.skill === 'command' || event.skill === 'glaive' ? 17 : 15
          expect(battle.elapsed - last).toBeGreaterThanOrEqual(cooldown - 1e-6)
          repeats++
        }
        previous.set(event.unitId, battle.elapsed)
      }
    }
    expect(repeats).toBeGreaterThan(2)
  })

  it('青龙偃月随实战出刀触发，只鼓舞附近在场友军并进入冷却', () => {
    const battle = new ThreeLaneBattle()
    const guan = position(battle, 'guan-yu', { x: -1.075, z: 0 })
    const foe = position(battle, 'cao-ren', { x: 1.075, z: 0 })
    const nearby = position(battle, 'huang-zhong', { x: -4.4, z: 0 })
    const far = position(battle, 'wei-yan', { x: -8, z: 0 })
    isolate(battle, [guan.id, foe.id, nearby.id, far.id])
    guan.nextSkill = guan.nextAttack = 0
    guan.morale = nearby.morale = far.morale = 91
    foe.nextAttack = far.nextAttack = nearby.nextAttack = Infinity
    battle.step()
    expect(battle.events).toContainEqual(expect.objectContaining({ kind: 'signature', skill: 'glaive', unitId: guan.id,
      targets: [expect.objectContaining({ id: nearby.id })] }))
    expect([guan.morale, nearby.morale, far.morale]).toEqual([91, 93, 91])
    guan.nextAttack = 0
    battle.step()
    expect(battle.events.filter((e) => e.kind === 'signature' && e.skill === 'glaive')).toHaveLength(1)
    expect(nearby.morale).toBe(93)
  })

  it('魏军分两批增援，无人操作也能维持一场 50–75 秒会战', () => {
    for (const seed of [1, 316, 2026]) {
      const battle = new ThreeLaneBattle(seed)
      expect(fieldSquads(battle)).toHaveLength(5)
      expect(battle.squads.filter((s) => s.side === 'wei')).toHaveLength(7)
      advance(battle, 75)
      expect(battle.elapsed).toBeGreaterThanOrEqual(50)
      expect(battle.elapsed).toBeLessThanOrEqual(75)
      expect(battle.winner).toMatch(/shu|wei/)
      expect(battle.events.filter((e) => e.kind === 'march')).toHaveLength(2)
      expect(battle.events.filter((e) => e.kind === 'clash').length).toBeGreaterThan(100)
    }
  })

  it.each([1, 1.5] as const)('在 %sx 急报准确提前两秒，奇兵从魏营实走出发', (speed) => {
    const battle = new ThreeLaneBattle()
    isolate(battle, ['zhang-fei', 'cao-cao', 'yu-jin'])
    squad(battle, 'zhang-fei').nextAttack = squad(battle, 'cao-cao').nextAttack = Infinity
    for (let i = 0; i < steps(35) && !battle.ambush; i++) battle.step(speed)
    expect(battle.elapsed).toBeGreaterThanOrEqual(25)
    expect(battle.elapsed).toBeLessThanOrEqual(35)
    expect(battle.ambush?.lane).toBe('top')
    expect(battle.events).toContainEqual({ kind: 'enemy-warning', lane: 'top', at: campGate('wei') })
    const rider = squad(battle, 'yu-jin')
    advance(battle, 2 - BATTLE_STEP, speed)
    expect(rider.state).toBe('reserve')
    battle.step(speed)
    expect(rider).toMatchObject({ ...campGate('wei'), state: 'marching', lane: 'top' })
    expect(battle.tick - battle.ambush!.startTick).toBe(steps(2))
  })

  it('同种子、指令与倍速序列产出完全相同的状态和战报', () => {
    function replay(seed: number) {
      const battle = new ThreeLaneBattle(seed)
      advance(battle, 4)
      battle.setOrder('top', 'push')
      battle.deployReserve(0, 'bot', 'wei-yan')
      battle.cast('fire', { x: 3.5, z: 6 })
      advance(battle, 11, 1.5)
      battle.cast('fog', { x: 2.8, z: 0 })
      battle.setOrder('bot', 'guard')
      advance(battle, 60)
      return {
        time: battle.elapsed, winner: battle.winner, squads: battle.squads,
        reports: battle.reports, events: battle.events, seats: battle.seats,
      }
    }
    expect(replay(316)).toEqual(replay(316))
    expect(replay(316)).not.toEqual(replay(317))
  })
})

describe('破路与追击', () => {
  it('右翼清空后从侧背实走进中路，中路溃败后继续转向左翼', () => {
    const battle = new ThreeLaneBattle()
    isolate(battle, ['zhao-yun', 'wei-yan', 'xu-chu', 'zhang-fei', 'cao-cao', 'dian-wei', 'cao-ren'])
    const rider = position(battle, 'zhao-yun', { x: 10.2, z: 6.2 }, 'bot')
    rider.state = 'frontline'
    rider.nextAttack = 0
    position(battle, 'wei-yan', { x: 10.3, z: 6.9 }, 'bot').nextAttack = Infinity
    position(battle, 'xu-chu', { x: 12, z: 6.2 }, 'bot').troops = 1
    const center = position(battle, 'cao-cao', { x: 7.4, z: 0 })
    position(battle, 'zhang-fei', { x: 5.25, z: 0 }).nextSkill = Infinity
    position(battle, 'cao-ren', { x: 5.1, z: -6.2 }, 'top').nextAttack = Infinity
    position(battle, 'dian-wei', { x: 2.95, z: -6.2 }, 'top').nextAttack = Infinity
    squad(battle, 'zhang-fei').nextAttack = center.nextAttack = Infinity

    battle.step()
    expect(rider.flank?.targetId).toBe(center.id)
    expect(rider.state).toBe('flanking')
    expect(rider.lane).toBe('bot')
    expect(battle.pursuit).toBeNull()
    advance(battle, 0.25)
    expect(rider.z).toBeLessThan(6.2)
    expect(center.morale).toBe(100)
    advance(battle, 2.8)
    expect(rider.lane).toBe('mid')
    expect(center.morale).toBeLessThan(65)
    expect(battle.events.filter((event) => event.kind === 'flank' && event.targetId === center.id && event.unitId === rider.id)).toHaveLength(1)

    center.morale = 1
    rider.nextAttack = 0
    advance(battle, 0.25)
    expect(center.state).toBe('routed')
    expect(rider.flank?.targetId).toBe('cao-ren')
    expect(battle.withdraw(rider.id)).toBe(true)
    expect(rider).toMatchObject({ state: 'retreating', flank: undefined })
  })

  it('魏军还有预定驰援时，空线继续接战', () => {
    const battle = new ThreeLaneBattle()
    isolate(battle, ['dian-wei', 'cao-ren', 'xu-huang'])
    const shu = position(battle, 'dian-wei', { x: -1.075, z: -6.2 }, 'top')
    const wei = position(battle, 'cao-ren', { x: 1.075, z: -6.2 }, 'top')
    shu.nextAttack = 0
    wei.troops = 1
    battle.step()
    expect(wei.state).toBe('defeated')
    expect(battle.pursuit).toBeNull()
    advance(battle, 18)
    expect(squad(battle, 'xu-huang').state).toBe('marching')
    expect(battle.takingOrders).toBe(true)
  })

  it('侧背命中追加 35 士气打击并造成 1.5 倍伤害', () => {
    const battle = new ThreeLaneBattle()
    isolate(battle, ['guan-yu', 'cao-cao'])
    const attacker = position(battle, 'guan-yu', { x: 2, z: 0 })
    const target = position(battle, 'cao-cao', { x: 0, z: 0 })
    attacker.state = 'flanking'
    attacker.flank = { targetId: target.id, wing: 1, turned: true }
    attacker.nextAttack = target.nextAttack = Infinity
    battle.step()
    const damage = 39 * 1.5
    expect(target.troops).toBeCloseTo(target.maxTroops - damage)
    expect(target.morale + damage / target.maxTroops * rules.morale.lossPerTroopFraction).toBeCloseTo(100 - 35)
  })

  it.each([1, 1.5] as const)('在 %sx 可用火墙封门生擒，跨过时限后仍播完 8 秒追击', (speed) => {
    const battle = new ThreeLaneBattle()
    isolate(battle, ['guan-yu', 'cao-cao'])
    const shu = position(battle, 'guan-yu', { x: -5, z: 0 })
    const wei = position(battle, 'cao-cao', { x: 5, z: 0 })
    shu.nextAttack = wei.nextAttack = Infinity
    advance(battle, (rules.duration.limit - 1) / speed, speed)
    expect(battle.pursuit).toBeNull()
    shu.x = 6.85
    wei.x = 8.95
    wei.morale = 1
    shu.nextAttack = 0

    battle.step(speed)
    expect((battle.pursuit!.endTick - battle.tick) * BATTLE_STEP).toBe(8)
    expect(battle.takingOrders).toBe(false)
    expect(battle.cast('fog', campGate('wei'))).toBe(false)
    expect(battle.cast('fire', campGate('wei'))).toBe(true)
    advance(battle, 3, speed)
    expect(battle.elapsed).toBeGreaterThan(rules.duration.limit)
    expect(battle.winner).toBeNull()
    expect(battle.pursuit).toMatchObject({ side: 'shu', sealed: true, captured: ['cao-cao'] })
    expect(wei.state).toBe('captured')
    expect(battle.events).toContainEqual(expect.objectContaining({ kind: 'capture', method: 'fire', unitId: 'cao-cao' }))

    advance(battle, rules.pursuit.duration - 3 - BATTLE_STEP, speed)
    expect(battle.winner).toBeNull()
    battle.step(speed)
    expect(battle.winner).toBe('shu')
    expect(battle.endReason).toBe('pursuit')
    expect(battle.events.filter((event) => event.kind === 'victory')).toHaveLength(1)
  })

  it.each([100, 90])('追击只能由满体能轻骑实施，体能 %d', (stamina) => {
    const battle = new ThreeLaneBattle()
    isolate(battle, ['zhao-yun', 'cao-cao'])
    const rider = position(battle, 'zhao-yun', { x: 2, z: 0 })
    const fugitive = position(battle, 'cao-cao', { x: 8, z: 0 })
    rider.state = 'frontline'
    rider.stamina = stamina
    rider.nextAttack = fugitive.nextAttack = Infinity
    fugitive.morale = 1
    battle.setOrder('mid', 'guard')
    expect(battle.cast('fire', { x: 5.8, z: 0 })).toBe(true)
    advance(battle, 10)
    expect(battle.pursuit?.captured).toEqual(stamina === 100 ? [fugitive.id] : [])
    expect(fugitive.state).toBe(stamina === 100 ? 'captured' : 'resting')
  })

  it('接战优势能推挤整段战线，仍有敌阵时按时限收兵', () => {
    const battle = new ThreeLaneBattle()
    isolate(battle, ['guan-yu', 'cao-cao'])
    const shu = position(battle, 'guan-yu', { x: -1.075, z: 0 })
    const wei = position(battle, 'cao-cao', { x: 1.075, z: 0 })
    shu.nextAttack = wei.nextAttack = Infinity
    wei.troops = 460
    advance(battle, 2)
    expect(shu.x).toBeGreaterThan(-0.6)
    expect(wei.x - shu.x).toBeCloseTo(2.15)
    advance(battle, rules.duration.limit - 2)
    expect(battle.pursuit).toBeNull()
    expect(battle.winner).toBe('shu')
    expect(battle.endReason).toBe('time')
  })
})
