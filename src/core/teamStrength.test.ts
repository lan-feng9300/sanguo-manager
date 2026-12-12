import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { ABILITIES, type Ability } from './officerAbilities'
import { scoutGarrison, scoutPlan, summarizeForce } from './opponentIntel'

const fresh = () => new Campaign(207, true)
const reload = (g: Campaign) => Campaign.restore(JSON.parse(JSON.stringify(g.snapshot())))!
const city = (g: Campaign) => g.cities.find(c => c.id === 'wan')!
const source = (g: Campaign) => g.source(city(g))!
function force(g: Campaign) {
  const muster = g.musterThreeLane([...g.formation.starters, ...g.formation.reserves], source(g), true)
  return summarizeForce(muster.officers, g.expeditionMorale, muster.stamina)
}
function preview(g: Campaign, officerId: string, ability: Ability) {
  const course = g.trainingOutlook(g.campOfficer(officerId)!, ability)
  return g.trainingPreview({ officerId, ability, before: course.current, after: course.expected }, source(g), course.dueTurn)
}

describe('大帐军力与特训', () => {
  it('切换侦察目标时按实际出兵城估算，围城时只用本城兵力', () => {
    const g = fresh()
    const home = source(g)
    const other = g.cities.find(c => c.id === 'xiang')!
    other.owner = 'shu'
    other.soldiers = home.soldiers + 500
    home.soldiers = 1000
    expect(scoutPlan(g, home, 'wan').origin).toBe(home)
    const { origin } = scoutPlan(g, home, 'jiang')
    expect(origin).toBe(other)
    const before = preview(g, 'huang-zhong', 'protection')!
    const projected = g.trainingPreview({ officerId: 'huang-zhong', ability: 'protection', before: 41, after: 44.8 }, origin!, 2)!
    expect(projected.scoreBefore).toBeGreaterThan(before.scoreBefore)
    g.trainBattle('huang-zhong', 'protection', origin)
    const read = reload(g)
    read.advanceTurn()
    expect(read.trainingResults[0].team).toEqual(projected)
    g.siege = 3200
    expect(scoutPlan(g, home, 'jiang').origin).toBe(home)
  })

  it.each(ABILITIES)('弓将的%s提升同步到全军，预报与归队时的实值一致', ability => {
    let g = fresh()
    const enemy = scoutGarrison(g, city(g), true).team
    const before = force(g)
    const projected = preview(g, 'huang-zhong', ability)!
    expect(projected.scoreBefore).toBe(before.team.score)
    expect(projected.metricBefore).toBe(before.team.abilities[ability])
    expect(projected.scoreAfter).toBeGreaterThan(projected.scoreBefore)
    expect(projected.metricAfter).toBeGreaterThan(projected.metricBefore)
    expect(force(g)).toEqual(before)
    expect(g.trainBattle('huang-zhong', ability, source(g))).toBe(true)
    const due = g.campAssignments[0].dueTurn
    while (g.turn < due) {
      expect(force(g).metrics.ranged).toBe(0)
      expect(g.trainingResults).toEqual([])
      g = reload(g)
      expect(g.advanceTurn()).toBe(true)
    }
    const after = force(g)
    expect(after.team.score).toBe(projected.scoreAfter)
    expect(after.team.abilities[ability]).toBe(projected.metricAfter)
    expect(reload(g).trainingResults[0].team).toEqual(projected)
    if (ability === 'protection') {
      expect(g.trainingResults[0]).toMatchObject({ before: 41, after: 44.8, ratingBefore: 88, ratingAfter: 88.2 })
      expect(before.metrics).toEqual(after.metrics)
      expect(scoutGarrison(g, city(g), true).team).toEqual(enemy)
      expect(g.startThreeLane({ ...completeCamp(g.formation)!, rules: 'manager' })!.unit('huang-zhong')!.abilities!.protection).toBe(44.8)
    }
  })

  it('两人同时归队按排课顺序累计，预备队生效，未入阵者仅计个人成长', () => {
    const g = fresh()
    expect(preview(g, 'zhou', 'protection')).toBeUndefined()
    expect(preview(g, 'zhao', 'protection')!.scoreAfter).toBeGreaterThan(force(g).team.score)
    const first = preview(g, 'huang-zhong', 'protection')!
    g.trainBattle('huang-zhong', 'protection')
    const second = preview(g, 'zhang-fei', 'protection')!
    expect(second.scoreBefore).toBe(first.scoreAfter)
    g.trainBattle('zhang-fei', 'protection')
    g.advanceTurn()
    expect(g.trainingResults.map(r => r.team)).toEqual([first, second])
    expect(force(g).team.score).toBe(second.scoreAfter)
    g.advanceTurn()
    expect(g.trainingResults).toEqual([])
  })

  it('换下受训将领后不虚增团队收益，旧档兼容，兵力为空时不产生虚分', () => {
    const g = fresh()
    const old = JSON.parse(JSON.stringify(g.snapshot()))
    delete old.state.trainingResults
    expect(Campaign.restore(old)!.trainingResults).toEqual([])
    g.trainBattle('huang-zhong', 'protection')
    g.formation.starters[4] = 'zhou'
    const before = force(g)
    g.advanceTurn()
    expect(g.trainingResults[0].team).toBeUndefined()
    expect(force(g)).toEqual(before)
    source(g).soldiers = 0
    expect(force(g).team.score).toBe(0)
    expect(Object.values(force(g).team.abilities)).toEqual([0, 0, 0, 0, 0])
  })

  it('体能、士气影响战力，兵种基础速度影响机动，兵多者权重大', () => {
    const g = fresh()
    const ready = force(g).team
    g.morale = 70
    const low = force(g).team
    expect(low.score).toBeLessThan(ready.score)
    g.campOfficer('huang-zhong')!.stamina = 30
    expect(force(g).team.score).toBeLessThan(low.score)
    expect(force(g).team.abilities).toEqual(ready.abilities)
    const bow = { id: 'a', side: 'shu' as const, arm: 'archer' as const, maxTroops: 900,
      abilities: { siege: 80, protection: 60, composure: 60, mobility: 60, endurance: 60 } }
    const horse = { ...bow, id: 'b', arm: 'lightCavalry' as const, maxTroops: 100, abilities: { ...bow.abilities, siege: 50 } }
    expect(summarizeForce([bow, horse], 100).team.abilities.siege).toBe(77)
    expect(summarizeForce([horse], 100).team.abilities.mobility).toBeGreaterThan(summarizeForce([bow], 100).team.abilities.mobility)
  })
})
