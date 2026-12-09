import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp, initialCamp, reassignCamp } from './campFormation'
import {
  BATTLE_STEP, LANE_INFO, ROSTER, ThreeLaneBattle, campGate, combatModifiers, formationIntents, officerTier, parseTacticalIntent,
} from './threeLaneBattle'

const advance = (battle: ThreeLaneBattle, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / BATTLE_STEP); i++) battle.step()
}

function scriptedBattle(ids: string[], draft = initialCamp()) {
  const battle = new ThreeLaneBattle(316, completeCamp(draft)!)
  for (const s of battle.squads) {
    if (!ids.includes(s.id)) s.state = 'defeated'
    s.nextAttack = s.nextSkill = Infinity
  }
  return battle
}

describe('中军大帐战前剧本', () => {
  it('演武两边各排五队并展示四档将牌，先齐射再在 4–5 秒发生近战', () => {
    const campaign = new Campaign(207, true, true)
    const battle = campaign.startThreeLane(completeCamp(campaign.formation, true)!)!
    const deployed = battle.squads.filter((s) => s.state === 'frontline')
    for (const side of ['shu', 'wei']) {
      expect(deployed.filter((s) => s.side === side).map((s) => s.stars).sort()).toEqual([4, 5, 6, 7, 7])
    }
    expect(new Set(deployed.map(officerTier))).toEqual(new Set(['legend', 'bronze', 'line', 'prospect']))
    expect(battle.unit('chen-dao')).toMatchObject({ age: 17, stars: 4, potentialStars: 7 })
    let firstMelee: number | undefined, firstArrow: number | undefined
    for (let i = 0; i < 160; i++) {
      battle.step()
      if (battle.events.some((e) => e.kind === 'volley')) firstArrow ??= battle.elapsed
      if (battle.events.some((e) => e.kind === 'clash' && !e.ranged)) firstMelee ??= battle.elapsed
      battle.events.length = 0
    }
    expect(firstMelee).toBeGreaterThanOrEqual(4)
    expect(firstMelee).toBeLessThanOrEqual(5)
    expect(firstArrow).toBeLessThan(firstMelee!)
  })

  it.each(['troops', 'morale'] as const)('四星%s跌破 25%% 亮锣，鸣金仍可保住余兵', (stat) => {
    const campaign = new Campaign(207, true, true)
    const battle = campaign.startThreeLane(completeCamp(campaign.formation, true)!)!
    const youth = battle.unit('chen-dao')!, mid = battle.unit('dian-wei')!
    for (const s of [youth, mid]) s[stat] = (stat === 'troops' ? s.maxTroops : 100) * 0.25
    battle.step()
    expect(youth.dangerUntil).toBeUndefined()
    for (const s of [youth, mid]) s[stat] -= 1
    battle.step()
    expect(youth.dangerUntil).toBeDefined()
    expect(mid.dangerUntil).toBeUndefined()
    expect(battle.withdraw(youth.id)).toBe(true)
    expect(youth.state).toBe('retreating')
    expect(youth.troops).toBeGreaterThan(0)
  })

  it('解析四种意图，只允许邻路协防与一支合资格首发走密道', () => {
    const infantry = ROSTER.find((s) => s.id === 'wei-yan')!
    const bow = ROSTER.find((s) => s.id === 'huang-zhong')!
    expect(parseTacticalIntent({ kind: 'push' }, 'top', infantry)).toEqual({ kind: 'push' })
    expect(parseTacticalIntent({ kind: 'guard' }, 'top', infantry)).toEqual({ kind: 'guard' })
    expect(parseTacticalIntent({ kind: 'raid' }, 'top', infantry)).toEqual({ kind: 'raid' })
    expect(parseTacticalIntent({ kind: 'raid' }, 'bot', bow)).toEqual({ kind: 'push' })
    expect(parseTacticalIntent({ kind: 'support', lane: 'mid' }, 'bot', bow)).toEqual({ kind: 'support', lane: 'mid' })
    expect(parseTacticalIntent({ kind: 'support', lane: 'top' }, 'bot', bow)).toEqual({ kind: 'push' })
    expect(parseTacticalIntent({ kind: 'support', lane: 'any' }, 'bot', bow)).toEqual({ kind: 'push' })
    const draft = reassignCamp(initialCamp(), 'zhao-yun', { kind: 'starters', index: 2 })
    draft.tacticalIntents = { 'wei-yan': { kind: 'raid' }, 'zhao-yun': { kind: 'raid' }, 'ma-chao': { kind: 'raid' } }
    const intents = formationIntents(completeCamp(draft)!, ROSTER)
    expect(intents['wei-yan'].kind).toBe('raid')
    expect(intents['zhao-yun'].kind).toBe('push')
    expect(intents['ma-chao']).toBeUndefined()
    expect(draft.reserves[0]).toBe('guan-yu')
  })

  it('守令前 20 秒降低体能耗损，战场军令可即时接管', () => {
    const setup = (guard: boolean) => {
      const draft = initialCamp()
      if (guard) draft.tacticalIntents['guan-yu'] = { kind: 'guard' }
      const battle = scriptedBattle(['guan-yu', 'cao-cao'], draft)
      const ally = battle.unit('guan-yu')!, foe = battle.unit('cao-cao')!
      Object.assign(ally, { x: -1, z: 0 })
      Object.assign(foe, { x: 1, z: 0 })
      return { battle, ally }
    }
    const held = setup(true), pushed = setup(false)
    advance(held.battle, 10)
    advance(pushed.battle, 10)
    expect(held.battle.order(held.ally)).toBe('guard')
    expect(100 - held.ally.stamina).toBeCloseTo((100 - pushed.ally.stamina) * 0.55, 3)
    held.battle.setOrder('mid', 'attack')
    expect(held.battle.order(held.ally)).toBe('attack')
    const timed = setup(true)
    advance(timed.battle, 20)
    expect(timed.battle.order(timed.ally)).toBe('push')
    expect(timed.battle.orders.mid).toBe('push')
  })

  it('弓弩优先斜射邻路高威胁敌人，近战从空线斜插指定相邻路', () => {
    const draft = initialCamp()
    draft.tacticalIntents['huang-zhong'] = { kind: 'support', lane: 'mid' }
    draft.tacticalIntents['guan-yu'] = { kind: 'support', lane: 'top' }
    const battle = scriptedBattle(['huang-zhong', 'guan-yu', 'cao-cao', 'xiahou-yuan', 'xu-chu'], draft)
    const bow = battle.unit('huang-zhong')!
    Object.assign(bow, { x: -2, z: 5.5, nextAttack: 0 })
    Object.assign(battle.unit('cao-cao')!, { x: 2, z: 0 })
    Object.assign(battle.unit('xiahou-yuan')!, { x: 2.4, z: 0.65, troops: 400 })
    Object.assign(battle.unit('xu-chu')!, { x: 1, z: 5.6 })
    battle.step()
    expect(battle.events).toContainEqual(expect.objectContaining({
      kind: 'support', unitId: bow.id, targetId: 'cao-cao', lane: 'mid',
    }))
    expect(battle.events).toContainEqual(expect.objectContaining({ kind: 'volley', unitId: bow.id, to: { x: 2, z: 0 } }))

    const melee = scriptedBattle(['guan-yu', 'cao-ren', 'xu-chu'], draft)
    const guard = melee.unit('guan-yu')!
    melee.step()
    expect(guard).toMatchObject({ state: 'flanking', flank: { targetId: 'cao-ren' } })
    expect(melee.events).toContainEqual(expect.objectContaining({ kind: 'support', unitId: guard.id, lane: 'top' }))
    const initial = guard.z
    advance(melee, 1)
    expect(guard.z).toBeLessThan(initial)
  })

  it('首发沿外缘潜行六秒，以较低防御绕至敌后并从背侧扣减士气', () => {
    const draft = initialCamp()
    draft.tacticalIntents['wei-yan'] = { kind: 'raid' }
    const battle = scriptedBattle(['wei-yan', 'xiahou-yuan', 'cao-ren'], draft)
    const scout = battle.unit('wei-yan')!, archer = battle.unit('xiahou-yuan')!
    expect(battle.openingRoutes.find((route) => route.unitId === scout.id)?.points[2].z).toBeLessThan(-9)
    advance(battle, 2)
    expect(scout.state).toBe('raiding')
    expect(scout.z).toBeLessThan(-9)
    expect(combatModifiers(scout, 'push').damageTaken /
      combatModifiers({ ...scout, state: 'frontline' }, 'push').damageTaken).toBeCloseTo(1 / 0.75)
    advance(battle, 4.1)
    const raid = battle.events.find((event) => event.kind === 'raid-impact')
    expect(raid).toMatchObject({ unitId: scout.id, targetId: archer.id, lane: 'mid' })
    expect(scout.x).toBeGreaterThan(archer.x)
    expect(archer.morale).toBeLessThan(65)
    expect(battle.events).toContainEqual(expect.objectContaining({ kind: 'flank', unitId: scout.id, targetId: archer.id }))
    expect(battle.reports.some((r) => r.text.includes('魏延自林间密道奇袭敌后'))).toBe(true)
  })

  it('后营先从营门实走，再由可奇袭部队进入密道', () => {
    const battle = new ThreeLaneBattle(316, completeCamp(initialCamp())!)
    expect(battle.deployReserve(2, 'top', undefined, 'top')).toEqual({ ok: false, reason: 'secret' })
    expect(battle.deployReserve(0, 'top', undefined, 'top').ok).toBe(true)
    const rider = battle.unit('zhao-yun')!
    expect(rider).toMatchObject({ ...campGate('shu'), state: 'marching' })
    advance(battle, 2.18)
    expect(rider.state).toBe('marching')
    advance(battle, 0.65)
    expect(rider.state).toBe('raiding')
    expect(rider.z).toBeLessThan(LANE_INFO.top.z)
    expect(battle.events).toContainEqual(expect.objectContaining({ kind: 'raid-start', unitId: rider.id, reserve: true }))
  })

  it('密道原目标溃散时拦截仍在场的敌人，只有实际到达侧背才命中', () => {
    const draft = initialCamp()
    draft.tacticalIntents['wei-yan'] = { kind: 'raid' }
    const battle = scriptedBattle(['wei-yan', 'xiahou-yuan', 'cao-ren'], draft)
    const scout = battle.unit('wei-yan')!, shield = battle.unit('cao-ren')!
    advance(battle, 3.8)
    battle.unit('xiahou-yuan')!.state = 'defeated'
    advance(battle, 2.25)
    expect(battle.events).toContainEqual(expect.objectContaining({ kind: 'raid-impact', unitId: scout.id, targetId: shield.id }))
    expect(Math.hypot(scout.x - shield.x, scout.z - shield.z)).toBeLessThan(2.2)
  })
})

describe('主线战役存档', () => {
  it('伤兵休整与招降名单跨存档恢复，降将带真实体能和兵力出征下一城', () => {
    const g = new Campaign(207, true)
    const battle = g.startThreeLane(completeCamp(g.formation)!, 'wan')!
    expect(battle.city).toBe('宛城')
    const prisoner = battle.unit('cao-cao')!
    const injured = battle.unit('dian-wei')!
    for (const s of battle.squads) {
      if (s.side === 'wei' && s !== prisoner) s.state = 'resting'
      s.nextAttack = s.nextSkill = Infinity
    }
    Object.assign(injured, { stamina: 28, casualty: 'injured' })
    Object.assign(prisoner, { x: 8.9, z: 0, morale: 0.5 })
    expect(battle.cast('fire', { x: 8.3, z: 0 })).toBe(true)
    for (let i = 0; i < 1800 && !battle.winner; i++) {
      battle.step()
      if (battle.pursuit?.startTick === battle.tick) battle.cast('fire', campGate('wei'))
    }
    expect(g.settleThreeLane()?.captive?.name).toBe('曹操')
    const pending = Campaign.restore(JSON.parse(JSON.stringify(g.snapshot())))!
    expect(pending.dispose('recruit', [0, 2])).toBe(true)
    expect(pending.dispose('recruit', [0, 2])).toBe(false)
    expect(pending.stamp()).toBe(true)
    const reloaded = Campaign.restore(JSON.parse(JSON.stringify(pending.snapshot())))!
    const resting = reloaded.campOfficer(injured.id)!
    const recruit = reloaded.campOfficer('capt-cao-cao')!
    const stamina = resting.stamina
    expect(resting.injured).toBe(3)
    expect(reloaded.advanceTurn()).toBe(true)
    expect(resting).toMatchObject({ injured: 2, stamina: Math.min(100, stamina + 30) })
    expect(reloaded.result?.honors?.find((honor) => honor.officer.id === resting.id)?.officer).toBe(resting)
    reloaded.formation = reassignCamp(reloaded.formation, recruit.id, { kind: 'starters', index: 3 })
    const next = reloaded.startThreeLane(completeCamp(reloaded.formation)!, 'xiang')!
    expect(next.city).toBe('襄阳')
    expect(next.unit(recruit.id)).toMatchObject({ name: '曹操', state: 'frontline', stamina: recruit.stamina })
    const available = recruit.army?.role !== 'strategist' ? recruit.army?.troops ?? 0 : 0
    expect(next.unit(recruit.id)!.troops).toBeGreaterThan(0)
    expect(next.unit(recruit.id)!.troops).toBeLessThanOrEqual(available)
    expect(next.squads.filter((s) => s.side === 'wei').reduce((sum, s) => sum + s.troops, 0)).toBe(reloaded.target!.soldiers)
  })
})
