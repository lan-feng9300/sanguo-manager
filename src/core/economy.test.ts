import { describe, expect, it, vi } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { chargeSilver, ECONOMY_EXAMPLES, quotePrice, quoteScenario, quoteTrainingTier, type PriceRule } from './economy'
import { courseOutlook } from './trainingCamp'

describe('统一银两报价', () => {
  it('对整笔报价取整，零数量无基础费用，扣款只接受安全整数', () => {
    const rule = { base: 1.25, bands: [{ upto: 2, unit: 0.25 }, { unit: 0.75 }] }
    expect([0, 1, 2, 3, 4].map((count) => quotePrice(rule, count))).toEqual([0, 2, 2, 3, 3])
    expect(quotePrice({ base: 0.05, unit: 0.15 }, 3)).toBe(1)
    expect(quotePrice({ unit: 0.4999 }, 1)).toBe(0)
    expect(quotePrice({ base: 3 }, 500)).toBe(3)
    expect(chargeSilver(20, quotePrice(rule, 3))).toEqual({ ok: true, balance: 17 })
    for (const price of [-1, NaN, Infinity, 0.2, 51]) {
      expect(chargeSilver(50, price)).toEqual({ ok: false, balance: 50 })
    }
    expect(chargeSilver(-1, 0).ok).toBe(false)
    expect(chargeSilver(Infinity, 0).ok).toBe(false)
  })

  it('拒绝无效费率、数量、使用不到的坏末段、无兜底段和溢出', () => {
    const invalid: PriceRule[] = [
      { unit: NaN }, { base: Infinity }, { base: -1 }, { unit: 0.00001 }, { bands: [] }, { unit: 1, bands: [{ unit: 1 }] },
      { bands: [{ upto: 100, unit: 1 }] },
      { bands: [{ upto: 100, unit: 1 }, { unit: NaN }] },
      { bands: [{ unit: 1 }, { unit: 2 }] },
      { bands: [{ upto: 100, unit: 1 }, { upto: 20, unit: 1 }, { unit: 2 }] },
      { bands: [{ upto: 4.5, unit: 1 }, { unit: 2 }] },
    ]
    for (const rule of invalid) for (const count of [0, 10, 1000]) expect(() => quotePrice(rule, count)).toThrow(RangeError)
    for (const count of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => quotePrice({ base: 1 }, count)).toThrow(RangeError)
    }
    expect(() => quotePrice({ unit: 2 }, Number.MAX_SAFE_INTEGER)).toThrow(RangeError)
  })

  it('按最终兵数报价，正式默认价为零，场景覆盖支持基础额、单位价和超量段', () => {
    const campaign = new Campaign(207, true)
    for (const count of [0, 1, 3100, 12000]) {
      expect(campaign.quoteRecruitmentCost(count)).toBe(0)
      expect(campaign.quoteExpeditionCost(count)).toBe(0)
    }
    expect([1, 1000, 1001, 3000, 3001, 10000].map((count) =>
      campaign.quoteExpeditionCost(count, ECONOMY_EXAMPLES.expedition))).toEqual([41, 1040, 1042, 5040, 5043, 26040])
    expect([0, 1, 60, 1000].map((count) =>
      campaign.quoteRecruitmentCost(count, ECONOMY_EXAMPLES.recruitment))).toEqual([0, 11, 70, 1010])
    expect(quoteScenario('recovery')).toBe(100)
    expect(quoteScenario('recovery', 1, { base: 40 })).toBe(40)
    expect([quoteTrainingTier(0), quoteTrainingTier(1), quoteTrainingTier(2), quoteTrainingTier(3)]).toEqual([25, 55, 110, 180])
  })

  it('正式出征报价取自最终承诺兵额，余额不足不扣粮兵，准备阶段取消原额全退', () => {
    const game = new Campaign(207, true)
    const first = { ...completeCamp(game.formation)!, rules: 'manager' as const }
    const small = { ...first, reserves: [] }
    const origin = game.cities.find(({ id }) => id === 'xin')!
    const price = { base: 20, unit: 0.25 }
    const quote = vi.spyOn(game, 'quoteExpeditionCost').mockImplementation((count) => quotePrice(price, count))
    const full = game.planThreeLane(first)!
    const plan = game.planThreeLane(small)!
    expect(quote).toHaveBeenLastCalledWith(plan.committed, undefined)
    expect(full.committed).toBeGreaterThan(plan.committed)
    expect(full.silverCost).toBeGreaterThan(plan.silverCost)
    expect(plan.silverCost).toBe(quotePrice(price, plan.committed))
    const before = [game.grain, origin.soldiers]
    game.silver = plan.silverCost - 1
    expect(game.planThreeLane(small)).toMatchObject({ silverCost: plan.silverCost, canPaySilver: false })
    expect(game.startThreeLane(small)).toBeUndefined()
    expect([game.silver, game.grain, origin.soldiers]).toEqual([plan.silverCost - 1, ...before])
    game.silver++
    const battle = game.startThreeLane(small)!
    expect(battle.initialStrength.shu).toBe(plan.committed)
    expect([game.silver, game.grain, origin.soldiers]).toEqual([0, before[0] - plan.supply, before[1] - plan.committed])
    expect(game.startThreeLane(small)).toBeUndefined()
    quote.mockReturnValue(99999)
    expect(game.cancelUnstartedBattle()).toBe(true)
    expect(game.cancelUnstartedBattle()).toBe(false)
    expect([game.silver, game.grain, origin.soldiers]).toEqual([plan.silverCost, ...before])
    quote.mockReturnValue(plan.silverCost)
    game.startThreeLane(small)!.step()
    expect(game.cancelUnstartedBattle()).toBe(false)
    expect(game.silver).toBe(0)
  })
})

describe('按单项熟练度排课', () => {
  it('课末卡下一档门槛，最后 0.1 可结课晋档，最高档仍能练满', () => {
    const game = new Campaign(207, true)
    const officer = game.campOfficer('chen-dao')!
    const edgeValues = [69.9, 84.9, 94.9, 95]
    const outlooks = edgeValues.map((value) => courseOutlook(officer, value, 100, 1))
    expect(outlooks.map(({ cost, duration, expected }) => [cost, duration, expected])).toEqual([
      [25, 1, 70], [55, 2, 85], [110, 3, 95], [180, 4, 100],
    ])
    expect(outlooks.slice(0, 3).map(({ gain }) => gain)).toEqual([0.1, 0.1, 0.1])
    expect(courseOutlook(officer, 100, 100, 1).gain).toBe(0)
  })

  it('同一个人的入门课可赶首轮，精研课会跨赛期，钱不够或反复点击无额外扣费', () => {
    const game = new Campaign(207, true)
    const officer = game.campOfficer('chen-dao')!
    expect(game.enterTournament()).toBe(true)
    expect(game.trainingOutlook(officer, 'siege')).toMatchObject({ cost: 25, dueTurn: 2 })
    expect(game.trainingOutlook(officer, 'protection')).toMatchObject({ cost: 110, dueTurn: 4 })
    game.silver = 24
    expect(game.trainBattle(officer.id, 'siege')).toBeUndefined()
    expect(game.silver).toBe(24)
    game.silver = 25
    expect(game.trainBattle(officer.id, 'siege')).toBe(true)
    expect(game.trainBattle(officer.id, 'siege')).toBeUndefined()
    expect(game.silver).toBe(0)
    game.advanceTurn()
    expect(game.campSeatsUsed).toBe(0)
    expect(game.nextTournamentRound?.turn).toBe(game.turn)
  })
})
