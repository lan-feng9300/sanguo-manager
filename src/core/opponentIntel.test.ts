import { describe, expect, it, vi } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { publicForecastInput, scoutGarrison, summarizeForce } from './opponentIntel'
import { REHEARSAL_OPPONENTS } from './rehearsalOpponents'
import { estimateScoutRange } from './scoutForecast'
import type { Lane } from './threeLaneBattle'

describe('camp opponent intelligence', () => {
  it.each([false, true])('matches the actual muster and morale in rehearsal=%s', (rehearsal) => {
    const campaign = new Campaign(207, true, rehearsal)
    const target = campaign.cities.find(({ id }) => id === 'wan')!
    campaign.morale = 67
    const formation = { ...completeCamp(campaign.formation, rehearsal)!, rules: rehearsal ? undefined : 'manager' as const }
    const opening = campaign.planThreeLane(formation, target.id)!
    const enemy = scoutGarrison(campaign, target, !rehearsal)
    const battle = campaign.startThreeLane(formation, target.id)!
    const actual = battle.squads.filter(({ side }) => side === 'wei')
    expect(enemy.troops).toBe(battle.initialStrength.wei)
    expect(enemy.metrics.morale).toBe(actual[0].morale)
    expect(enemy.arms).toEqual(summarizeForce(actual, opening.setup.morale).arms)
    expect(enemy.officers).toHaveLength(actual.length)
    for (const { id, name, stars, arm, abilities } of actual) {
      const officer = enemy.officers.find((entry) => entry.id === id)
      expect(officer).toMatchObject({ name, stars, arm })
      if (rehearsal) expect(abilities).toBeUndefined()
      else expect(officer?.abilities).toEqual(abilities)
    }
    const ours = summonFriendly(opening, battle.squads.find(({ side }) => side === 'shu')!.morale)
    expect(ours.troops).toBe(battle.initialStrength.shu)
    expect(ours.metrics.morale).toBe(75)
  })

  it('keeps the public panel and simulation inputs invariant when switching hidden lines and waiting squads', () => {
    const campaign = new Campaign(207, true)
    const target = campaign.cities.find(({ id }) => id === 'wan')!
    const formation = { ...completeCamp(campaign.formation)!, rules: 'manager' as const }
    const defense = campaign.defenderPlan(target, true)
    const baseline = scoutGarrison(campaign, target, true)
    const forecast = publicForecastInput(campaign.planThreeLane(formation, target.id)!)
    const lanes: Record<Lane, Lane> = { top: 'bot', bot: 'top', mid: 'mid' }
    vi.spyOn(campaign, 'defenderPlan').mockReturnValue(defense.map((officer, index) => ({
      ...officer, lane: lanes[officer.lane], x: 25 - officer.x, offset: -officer.offset,
      reinforcementAt: index === 0 ? 31 : undefined, ambush: index === 1 ? true as const : undefined,
    })).reverse())
    expect(scoutGarrison(campaign, target, true)).toEqual(baseline)
    expect(publicForecastInput(campaign.planThreeLane(formation, target.id)!)).toEqual(forecast)
    const range = estimateScoutRange(forecast)
    expect(range.min).toBeGreaterThanOrEqual(0)
    expect(range.max).toBeLessThanOrEqual(100)
    expect(range.min).toBeLessThanOrEqual(range.max)
  })

  it('scouts from the selected home city independently of expedition supplies and readiness', () => {
    const campaign = new Campaign(207, true, true)
    const home = campaign.cities.find(({ id }) => id === 'wan')!
    home.owner = 'shu'
    home.soldiers = 0
    campaign.grain = 0
    expect(campaign.scoutableFrom(home).map(({ id }) => id)).toEqual(['luo', 'xu', 'jiang'])
    for (const city of campaign.scoutableFrom(home)) city.owner = 'shu'
    expect(campaign.scoutableFrom(home)).toEqual([])
  })

  it('uses the same army against three distinct rehearsal opponents and preserves the original Cao Cao match', () => {
    const baseline = new Campaign(207, true, true)
    const formation = completeCamp(baseline.formation, true)!
    const original = baseline.planThreeLane(formation)!
    for (const { id, commander, stars, garrison } of REHEARSAL_OPPONENTS) {
      const campaign = new Campaign(207, true, true, id)
      const plan = campaign.planThreeLane(formation, id)!
      expect(plan.committed).toBe(original.committed)
      expect(plan.target.commander).toBe(commander)
      const battle = campaign.startThreeLane(formation, id)!
      const enemy = scoutGarrison(campaign, plan.target, false)
      expect(enemy.troops).toBe(battle.initialStrength.wei)
      expect(enemy.officers.some(({ name }) => name === commander)).toBe(true)
      if (garrison) {
        expect(battle.initialStrength.wei).toBe(garrison.soldiers)
        expect(enemy.officers.every((officer) => officer.stars >= stars!.min && officer.stars <= stars!.max)).toBe(true)
      } else expect(plan.setup).toEqual({ ...original.setup, capEnemyFrontline: true })
    }
    const formal = new Campaign(207, true, false, 'jiang')
    expect(formal.cities.find(({ id }) => id === 'jiang')).toMatchObject({ owner: 'local', commander: '黄祖', soldiers: 1700 })
  })

  it.each(REHEARSAL_OPPONENTS)('$commander 演武逐拍遵守双方五席上限', ({ id }) => {
    const campaign = new Campaign(207, true, true, id)
    const battle = campaign.startThreeLane(completeCamp(campaign.formation, true)!, id)!
    expect(battle.squads.filter((unit) => unit.side === 'wei')).toHaveLength(7)
    expect(battle.forceBalance('wei').fieldCount).toBe(5)
    while (!battle.winner) {
      battle.step()
      expect(battle.forceBalance('shu').fieldCount).toBeLessThanOrEqual(5)
      expect(battle.forceBalance('wei').fieldCount).toBeLessThanOrEqual(5)
    }
  })
})

function summonFriendly(plan: NonNullable<ReturnType<Campaign['planThreeLane']>>, morale: number) {
  return summarizeForce(plan.setup.officers.filter(({ side }) => side === 'shu'), morale, plan.stamina)
}
