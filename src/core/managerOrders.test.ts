import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp, reassignCamp } from './campFormation'
import { estimateWinRate } from './battleForecast'
import { BATTLE_STEP, EXPEDITION_SEED, type ConditionalOrders, type ThreeLaneBattle } from './threeLaneBattle'

const replace = { target: 'huang-zhong', reserve: 'zhao-yun' }
const plan = (campaign: Campaign) => ({ ...completeCamp(campaign.formation)!, rules: 'manager' as const })
function fresh(conditions?: ConditionalOrders) {
  const campaign = new Campaign(207, true)
  campaign.formation.conditions = conditions
  return campaign.startThreeLane(plan(campaign))!
}
function until(battle: ThreeLaneBattle, time = 81) {
  while (!battle.winner && battle.elapsed < time) {
    battle.step()
    battle.events.length = 0
  }
}

describe('战前预案、临场调度和复盘', () => {
  it('空路由异路补位，纯增援、点名与自动换防共用预览和实际行军时间', () => {
    const battle = fresh()
    expect(battle.transfer('huang-zhong', 'mid')).toBe(true)
    const auto = battle.reliefPlan(0, 'bot')
    expect(auto.ok && auto.outgoing?.lane).toBe('mid')
    const named = battle.reliefPlan(0, 'mid', 'guan-yu')
    expect(named.ok && named.outgoing?.name).toBe('关羽')
    const eta = battle.arrivalEstimate(battle.reserveInSeat(0)!, 'bot')
    const sent = battle.deployReserve(0, 'bot')
    expect(sent).toEqual(auto)
    expect(battle.commands[1].text).toContain('中军典韦')
    expect(battle.withdraw('zhang-fei')).toBe(true)
    const reinforce = battle.reliefPlan(1, 'mid')
    expect(reinforce.ok && reinforce.outgoing).toBeUndefined()
    expect(battle.deployReserve(1, 'mid')).toEqual(reinforce)
    until(battle, 4)
    expect(battle.commands[1].executed?.time).toBeCloseTo(eta)
    expect(battle.commands[0].text).toContain('从右翼')
    expect(battle.commands[0].executed?.text).toContain('到阵')
  })

  it('换防严格低于三成才出营，按身份选人，不重复使用失守接应的旧席', () => {
    const game = new Campaign(207, true)
    game.formation.conditions = { replace }
    game.formation.relief = { lane: 'bot', seat: 0 }
    const battle = game.startThreeLane(plan(game))!
    const archer = battle.unit(replace.target)!
    archer.troops = archer.maxTroops * 0.3
    battle.step()
    expect(battle.commands).toHaveLength(0)
    archer.troops--
    battle.step()
    expect(battle.commands[0]).toMatchObject({ source: '条件军令', lane: 'bot', time: 2 * BATTLE_STEP })
    expect(battle.unit(replace.reserve)?.state).toBe('marching')
    until(battle, 6)
    expect(battle.withdraw(replace.reserve)).toBe(true)
    until(battle)
    expect(battle.commands.filter(c => c.source !== '手令')).toHaveLength(1)
  })

  it('实战先换黄忠，再由左翼敌军实际溃败触发强攻，回读保留执行和后续', () => {
    const game = new Campaign(207, true)
    game.formation.conditions = { replace, press: 'top', defend: 'mid' }
    const battle = game.startThreeLane(plan(game))!
    until(battle)
    const commands = battle.decision!.commands!
    expect(commands.map(c => c.lane)).toEqual(['bot', 'top'])
    expect(commands[0].text).toContain('赵云换下黄忠')
    expect(commands[0].time).toBeCloseTo(18.17, 2)
    expect(commands[0].executed!.time).toBeCloseTo(20.33, 2)
    expect(commands[0].next?.text).toContain('张辽')
    expect(commands[0].executed!.time - commands[0].time).toBeCloseTo(65 * BATTLE_STEP)
    expect(commands[0].next!.time).toBeGreaterThan(commands[0].executed!.time)
    expect(battle.unit('cao-ren')?.hasRouted).toBe(true)
    expect(battle.orders.top).toBe('attack')
    const result = game.settleThreeLane()!
    const restored = Campaign.restore(JSON.parse(JSON.stringify(game.snapshot())))!
    expect(restored.result?.decision).toEqual(result.decision)
    expect(restored.formation.conditions).toEqual({ replace, press: 'top', defend: 'mid' })
    expect(restored.result?.honors?.find(h => h.officer.id === 'dian-wei')?.parts).toEqual(
      expect.arrayContaining([expect.objectContaining({ label: expect.stringContaining('承伤') })]))
  })

  it('同路手令可预先覆盖、事后改令，未到阵不报执行成功', () => {
    const manual = fresh({ defend: 'bot', replace })
    manual.setOrder('bot', 'push')
    until(manual)
    expect(manual.decision?.commands?.map(c => c.source)).toEqual(['手令'])
    const guard = fresh({ defend: 'bot' })
    guard.step()
    expect(guard.orders.bot).toBe('guard')
    guard.setOrder('bot', 'attack')
    until(guard)
    expect(guard.orders.bot).toBe('attack')
    expect(guard.commands.filter(c => c.source === '条件军令')).toHaveLength(1)
    const game = new Campaign(207, true)
    game.formation.lanes = ['mid', 'bot', 'bot', 'top', 'mid']
    game.formation.conditions = { defend: 'bot', replace }
    const late = game.startThreeLane(plan(game))!
    until(late)
    expect(late.decision?.commands?.[1].text).toContain('换下黄忠')
    expect(late.decision?.commands?.[1].executed).toBeUndefined()
    expect(late.decision?.commands?.[1].next).toBeUndefined()
  })

  it('手动调兵后不再自动撤该将，后备缺员和阵型切换不会误派', () => {
    const battle = fresh({ replace })
    battle.transfer(replace.target, 'mid')
    until(battle, 4)
    battle.unit(replace.target)!.troops = 100
    battle.step()
    expect(battle.commands.map(c => c.source)).toEqual(['手令'])
    const game = new Campaign(207, true)
    game.formation.conditions = { replace, defend: 'top' }
    game.formation.shape = 'three-two'
    game.formation = reassignCamp(game.formation, replace.reserve, { kind: 'reserves', index: 2 })
    expect(plan(game).conditions!.replace?.reserve).toBe('zhao-yun')
    game.formation = reassignCamp(game.formation, replace.reserve)
    expect(plan(game).conditions).toEqual({ defend: 'top' })
    delete game.formation.conditions
    expect(plan(Campaign.restore(JSON.parse(JSON.stringify(game.snapshot())))!).conditions).toBeUndefined()
  })

  it('限时比较实际越线进度，已到门也不能误判夺旗', () => {
    const game = new Campaign(207, true)
    game.formation.relief = { lane: 'bot', seat: 0 }
    game.formation.lanes = ['bot', 'top', 'mid', 'bot', 'top']
    const battle = game.startThreeLane(plan(game))!
    battle.setOrder('top', 'guard')
    battle.setOrder('mid', 'guard')
    until(battle)
    expect(battle.decision).toMatchObject({ reason: 'time', time: 72, winner: 'wei', objective: { kind: 'time', lane: 'top' } })
    expect(battle.decision?.objective?.gates).toContainEqual(expect.objectContaining({ lane: 'top', distance: 0 }))
    expect(battle.decision?.summary).toContain('81.97 比 0.00')
    expect(battle.decision?.commands?.map(c => c.source)).toEqual(['手令', '手令', '失守接应'])
  })

  it('未生效的锦囊不冒领战果，已施放和未到阵分开记录', () => {
    const battle = fresh()
    until(battle, 27)
    expect(battle.cast('fog', { x: 18, z: 0 })).toBe(true)
    until(battle, 28)
    expect(battle.cast('fire', { x: 16, z: 6 })).toBe(true)
    until(battle)
    const [fog, fire] = battle.decision!.commands!
    expect(fog.executed).toEqual({ time: 28, text: '起雾' })
    expect(fire.executed).toBeUndefined()
    expect(battle.review().strategy).toBe(0)
  })

  it('自动预案纳入推演，未下手令与实际夺旗者可核，追击不污染裁决', () => {
    const game = new Campaign(207, true)
    game.formation.relief = { lane: 'bot', seat: 0 }
    const forecast = () => estimateWinRate(game.planThreeLane(plan(game))!, [EXPEDITION_SEED])
    expect(forecast().wins).toBe(1)
    game.formation.conditions = { replace }
    expect(forecast().wins).toBe(0)
    delete game.formation.conditions
    const battle = game.startThreeLane(plan(game))!
    until(battle, 43)
    const decision = JSON.stringify(battle.decision)
    expect(battle.decision?.commands?.map(c => c.source)).toEqual(['失守接应'])
    expect(battle.decision?.otherLane).toBe('bot')
    expect(battle.decision?.advice).not.toContain('预设失守接应')
    expect(battle.cast('fire', { x: 19.4, z: 0 })).toBe(true)
    until(battle)
    expect(JSON.stringify(battle.decision)).toBe(decision)
    const honors = game.settleThreeLane()!.honors!
    expect(honors.filter(h => h.comment?.includes('夺旗')).map(h => h.officer.name)).toEqual(['魏延'])
    for (const honor of honors.filter(h => h.parts)) {
      expect(honor.score).toBeCloseTo(Math.min(10, honor.parts!.reduce((sum, part) => sum + part.points, 0)))
    }
    const idle = fresh()
    until(idle)
    expect(idle.decision?.commands).toEqual([])
    expect(idle.decision?.advice).toContain('黄忠')
  })
})
