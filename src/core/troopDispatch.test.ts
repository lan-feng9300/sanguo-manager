import { describe, expect, it, vi } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { summarizeForce } from './opponentIntel'
import { REHEARSAL_OPPONENTS } from './rehearsalOpponents'
import { survivingTroops } from './threeLaneBattle'
import { allocationRange, scaleAllocation, transferredLosses } from './troopAllocation'

const formation = (g: Campaign) => ({ ...completeCamp(g.formation)!, rules: 'manager' as const })
const home = (g: Campaign) => g.cities.find(c => c.id === 'xin')!
function dispatch(troops: number) {
  const g = new Campaign(207, true)
  home(g).soldiers = 100000
  g.formation.deployment = { originId: 'xin', troops }
  return g
}
function preview(g: Campaign) {
  return g.musterThreeLane([...g.formation.starters, ...g.formation.reserves], home(g), true)
}
function personal(g: Campaign, id: string) {
  const profile = g.campOfficer(id)!.army!
  if (profile.role === 'strategist') throw new Error('军师不领兵')
  return profile.troops
}

describe('中军大帐调兵', () => {
  it('自由演武中训练、跨旬选敌、调兵和再选对手共用同一份阵容', () => {
    const g = new Campaign(207, true, true, 'wan')
    const bow = g.campOfficer('huang-zhong')!
    g.formation.deployment = { originId: 'xin', troops: 15000 }
    const before = g.combatAbilities(bow).protection
    const expected = g.trainingOutlook(bow, 'protection').expected
    const forecast = g.trainingPreview({ officerId: bow.id, ability: 'protection', before, after: expected }, home(g), 2)
    expect(forecast!.scoreAfter).toBeGreaterThan(forecast!.scoreBefore)
    expect(g.trainBattle(bow.id, 'protection', home(g))).toBe(true)
    expect(g.planThreeLane(formation(g), 'xiang')).toBeUndefined()
    expect(g.advanceTurn()).toBe(true)
    expect(g.trainingResults[0].team).toEqual(forecast)
    for (const { id, commander, garrison } of REHEARSAL_OPPONENTS) {
      const balance = [g.turn, g.silver, g.grain, home(g).soldiers]
      const battle = g.startThreeLane(formation(g), id)!
      expect(g.target?.commander).toBe(commander)
      expect(battle.initialStrength).toMatchObject({ shu: 15000, wei: garrison?.soldiers ?? 7360 })
      expect(battle.unit(bow.id)?.abilities?.protection).toBe(expected)
      expect(g.retryPractice()).toBe(false)
      while (!battle.winner) battle.step()
      expect(g.cancelUnstartedBattle()).toBe(false)
      expect(g.retryPractice()).toBe(true)
      expect(g.retryPractice()).toBe(false)
      expect([g.turn, g.silver, g.grain, home(g).soldiers]).toEqual(balance)
      expect(preview(g).committed).toBe(15000)
      expect(g.advanceTurn()).toBe(true)
    }
  })

  it.each([5000, 10000, 15000, 12345])('自由演武换对手保留 %i 人，分队预览、开战与撤回一致', troops => {
    const draft = new Campaign(207, true, true, 'wan').formation
    draft.deployment = { originId: 'xin', troops }
    for (const { id, commander, garrison } of REHEARSAL_OPPONENTS) {
      const g = new Campaign(207, true, true, id)
      g.formation = draft
      const before = [home(g).soldiers, g.grain, g.silver]
      const muster = preview(g)
      expect(muster).toMatchObject({ adjustable: true, manual: true, committed: troops })
      const battle = g.startThreeLane(formation(g), id)!
      expect(g.target?.commander).toBe(commander)
      expect(battle.initialStrength).toMatchObject({ shu: troops, wei: garrison?.soldiers ?? 7360 })
      for (const s of muster.officers) expect(battle.unit(s.id)?.maxTroops).toBe(s.maxTroops)
      expect(g.cancelUnstartedBattle()).toBe(true)
      expect([home(g).soldiers, g.grain, g.silver]).toEqual(before)
      expect(preview(g).committed).toBe(troops)
    }
  })

  it('自由演武按所部沿用原先兵力，经典演武仍固定编制，正式战役不借用演武兵源', () => {
    const practice = new Campaign(207, true, true, 'wan')
    const classic = new Campaign(207, true, true)
    const campaign = new Campaign(207, true)
    const standard = classic.planThreeLane(completeCamp(classic.formation, true)!)!.committed
    expect(preview(practice)).toMatchObject({ regular: standard, committed: standard, manual: false })
    expect(preview(campaign).capacity).toBeLessThan(10000)
    const fixed = { ...completeCamp(classic.formation, true)!, deployment: { originId: 'xin', troops: 5000 } }
    expect(classic.planThreeLane(fixed)!.committed).toBe(standard)
    expect(classic.musterThreeLane([...fixed.starters, ...fixed.reserves], home(classic), false).adjustable).toBe(false)
  })

  it('不调兵时沿用所部。十万城兵调两万，预览、存档、军费、实战一致，撤销原额退还', () => {
    const g = dispatch(20000)
    const regular = g.planThreeLane({ ...formation(g), deployment: undefined })!
    expect(regular.committed).toBe(7920)
    const read = Campaign.restore(JSON.parse(JSON.stringify(g.snapshot())))!
    const muster = preview(read)
    expect(muster).toMatchObject({ regular: 7920, capacity: 95000, committed: 20000, supply: 1000 })
    expect(summarizeForce(muster.officers, read.expeditionMorale, muster.stamina).troops).toBe(20000)
    vi.spyOn(read, 'quoteExpeditionCost').mockImplementation(n => Math.ceil(n / 100))
    const plan = read.planThreeLane(formation(read))!
    expect(plan.setup.officers.filter(s => s.side === 'shu')).toEqual(muster.officers)
    expect(plan.silverCost).toBe(200)
    const balance = () => [home(read).soldiers, read.grain, read.silver]
    expect(balance()).toEqual([100000, 3900, 1800])
    const battle = read.startThreeLane(formation(read))!
    expect(battle.initialStrength.shu).toBe(20000)
    expect(balance()).toEqual([80000, 2900, 1600])
    expect(read.cancelUnstartedBattle()).toBe(true)
    expect(balance()).toEqual([100000, 3900, 1800])
    expect(preview(read).committed).toBe(20000)
  })

  it('变更阵容或兵源后按实际兵池重算，保留未出阵所部，不借用他城的调兵设置', () => {
    const g = dispatch(20000)
    home(g).soldiers = 9820
    const { capacity, committed } = preview(g)
    expect(committed).toBe(capacity)
    expect(capacity).toBe(9820 - personal(g, 'zhou') - personal(g, 'chen-dao'))
    const reserve = g.formation.reserves[0]!
    g.formation.reserves[0] = null
    expect(preview(g).committed).toBe(capacity - personal(g, reserve))
    g.formation.deployment = { originId: 'other', troops: 1234 }
    expect(preview(g).committed).toBe(preview(g).regular)
    expect(preview(g).manual).toBe(false)
  })

  it('军粮不足不能超支，调低出征人数后可开战，零头按整石计', () => {
    const g = dispatch(20000)
    g.grain = 251
    expect(g.startThreeLane(formation(g))).toBeUndefined()
    expect(home(g).soldiers).toBe(100000)
    g.formation.deployment!.troops = 5001
    expect(g.startThreeLane(formation(g))!.initialStrength.shu).toBe(5001)
    expect(g.grain).toBe(0)
  })

  it.each([60, 5000, 10000, 15000, 20000])('调 %i 人整场结算，所部不承担留守兵或临时增援的战损', troops => {
    const g = dispatch(troops)
    const b = g.startThreeLane(formation(g))!
    const ours = b.squads.filter(s => s.side === 'shu')
    expect(ours.every(s => s.maxTroops >= 1)).toBe(true)
    expect(b.initialStrength.shu).toBe(troops)
    const before = ours.map(s => personal(g, s.id))
    while (!b.winner) b.step()
    expect(g.retryPractice()).toBe(false)
    const result = g.settleThreeLane()!
    expect(g.formation.deployment).toBeUndefined()
    expect(home(g).soldiers).toBe(100000 - troops + (result.won ? 0 : result.survivors))
    expect(result.survivors).toBe(ours.reduce((sum, s) => sum + survivingTroops(s), 0))
    ours.forEach((s, i) => {
      const lost = s.maxTroops - survivingTroops(s)
      const ownLoss = before[i] - personal(g, s.id)
      if (s.maxTroops <= before[i]) expect(ownLoss).toBe(lost)
      else expect(Math.abs(ownLoss - lost * before[i] / s.maxTroops)).toBeLessThanOrEqual(0.5)
    })
    expect(g.settleThreeLane()).toBe(result)
  })
})

describe('自定各队与兵种', () => {
  it('整组调兵保留锁定的将领，其他队伍至少一人，极限与取整都不改变总数', () => {
    const units = [
      { id: 'a', maxTroops: 600 }, { id: 'b', maxTroops: 400 },
      { id: 'c', maxTroops: 360 }, { id: 'd', maxTroops: 120 }, { id: 'e', maxTroops: 20 },
    ]
    const range = allocationRange(units, new Set(['a', 'b']), new Set(['a', 'e']))
    expect(range).toMatchObject({ min: 601, max: 1478, current: 1000 })
    expect(range.assign(1200)).toEqual({ a: 600, b: 600, c: 210, d: 70, e: 20 })
    expect(range.assign(1478)).toEqual({ a: 600, b: 878, c: 1, d: 1, e: 20 })
    expect(range.assign(601).b).toBe(1)
    expect(() => range.assign(600)).toThrow(RangeError)
    expect(() => range.assign(900.5)).toThrow(RangeError)
    expect(allocationRange(units, new Set(['e']), new Set(['a', 'b', 'c', 'd']))).toMatchObject({ min: 20, max: 20 })
    expect(scaleAllocation(units, 750)).toEqual({ a: 300, b: 200, c: 180, d: 60, e: 10 })
  })

  it('演武调整双盾再锁定、单独调将，跨对手仍使用同一配兵', () => {
    const g = new Campaign(207, true, true, 'wan')
    const { officers, regular } = preview(g)
    const shields = new Set(officers.filter(u => u.arm === 'shield').map(u => u.id))
    expect(shields.size).toBe(2)
    const split = allocationRange(officers, shields, new Set()).assign(3000)
    g.formation.deployment = { originId: 'xin', troops: regular, allocation: split }
    const { officers: updated } = preview(g)
    expect(updated.find(u => u.id === 'dian-wei')!.maxTroops).toBe(1620)
    const plan = allocationRange(updated, new Set(['huang-zhong']), shields).assign(1800)
    g.formation.deployment.allocation = plan
    const force = summarizeForce(preview(g).officers, g.expeditionMorale)
    expect(force.troops).toBe(regular)
    expect(force.arms).toMatchObject({ shield: 3000, archer: 1800 })
    for (const { id } of REHEARSAL_OPPONENTS) {
      const b = g.startThreeLane(formation(g), id)!
      for (const [officer, count] of Object.entries(plan)) expect(b.unit(officer)?.maxTroops).toBe(count)
      expect(g.cancelUnstartedBattle()).toBe(true)
    }
  })

  it('读档、对调首发与后备保留个人配兵，兵力上限降低等比缩编，缺员或异常记录回退到默认分配', () => {
    const g = dispatch(15000)
    const allocation = allocationRange(preview(g).officers, new Set(['zhang-fei']), new Set()).assign(6000)
    g.formation.deployment!.allocation = allocation
    const read = Campaign.restore(JSON.parse(JSON.stringify(g.snapshot())))!
    const { starters, reserves, deployment } = read.formation
    const first = starters[0]
    starters[0] = reserves[0]
    reserves[0] = first
    expect(preview(read).custom).toBe(true)
    for (const u of preview(read).officers) expect(u.maxTroops).toBe(allocation[u.id])
    home(read).soldiers = 9820
    const reduced = preview(read)
    expect(reduced.committed).toBeLessThan(15000)
    expect(reduced.officers.find(u => u.id === 'zhang-fei')!.maxTroops).toBeCloseTo(reduced.committed * 0.4, 0)
    home(read).soldiers = 100000
    const regular = preview(dispatch(15000))
    for (const n of [-10, 0, 0.5, 6999, Infinity]) {
      deployment!.allocation = { ...allocation, 'zhang-fei': n }
      expect(preview(read).custom).toBe(false)
      expect(preview(read).officers).toEqual(regular.officers)
    }
    deployment!.allocation = allocation
    reserves[0] = null
    expect(preview(read)).toMatchObject({ custom: false, committed: 15000 })
    reserves[0] = first
    read.siege = 3200
    expect(preview(read)).toMatchObject({ adjustable: false, custom: false, committed: 7920 })
  })

  it('未出阵的将领不借兵，出阵各部互借的战损只扣一次，撤回不损兵', () => {
    const g = dispatch(7920)
    const { officers } = preview(g)
    const total = () => officers.reduce((sum, u) => sum + personal(g, u.id), 0)
    const bench = personal(g, 'chen-dao')
    const initial = total()
    g.formation.deployment!.allocation = allocationRange(officers, new Set(['zhang-fei']), new Set()).assign(5700)
    expect(g.startThreeLane(formation(g))!.unit('zhang-fei')!.maxTroops).toBe(5700)
    expect(g.cancelUnstartedBattle()).toBe(true)
    expect(total()).toBe(initial)
    const b = g.startThreeLane(formation(g))!
    while (!b.winner) b.step()
    const r = g.settleThreeLane()!
    expect(initial - total()).toBe(7920 - r.survivors)
    expect(personal(g, 'chen-dao')).toBe(bench)
    expect(g.formation.deployment).toBeUndefined()
    expect(total()).toBe(r.survivors)
  })

  it('同时借用友军与未编城兵时，所部不承担未编城兵损失', () => {
    expect(transferredLosses([
      { owned: 500, sent: 300, lost: 100 }, { owned: 600, sent: 500, lost: 0 },
      { owned: 400, sent: 1400, lost: 700 },
    ])).toEqual([100, 50, 0])
  })
})
