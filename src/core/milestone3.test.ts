import { describe, expect, it } from 'vitest'
import { Campaign, fitForCamp } from './campaign'
import { completeCamp } from './campFormation'
import { stars } from './model'
import { ABILITIES } from './officerAbilities'
import { RECOVERY_COST, recoveryOutlook } from './trainingCamp'
import type { Lane } from './threeLaneBattle'

const reload = (game: Campaign) => Campaign.restore(JSON.parse(JSON.stringify(game.snapshot())))!
const fieldPlan = (game: Campaign) => ({ ...completeCamp(game.formation)!, rules: 'manager' as const })
const zhang = 'zhang-fei', chen = 'chen-dao'

function scenario() {
  const game = new Campaign(207, true)
  Object.assign(game.campOfficer(zhang)!, { injured: 3, stamina: 43 })
  for (const id of ['zhao', 'ma-chao', 'jiang-wei', 'zhou']) game.campOfficer(id)!.stamina = 69
  return game
}

function playRound(game: Campaign, starters: string[], lanes: Lane[]) {
  const round = game.nextTournamentRound!
  const reserves = ['zhao-yun', 'ma-chao', 'jiang-wei'].map((id) =>
    !starters.includes(id) && fitForCamp(game.campOfficer(id)!, game.turn) ? id : null)
  game.formation = { ...game.formation, starters, lanes, reserves }
  const origin = game.source(round.city)!
  const before = origin.soldiers
  const grain = game.grain
  const cities = game.cities.map(({ owner, id }) => [id, owner])
  const plan = game.planThreeLane(fieldPlan(game), round.city.id)!
  const match = game.startThreeLane(fieldPlan(game), round.city.id)!
  expect(origin.soldiers).toBe(before - plan.committed)
  expect(game.grain).toBe(grain - plan.supply)
  for (let tick = 0; tick < 2700 && !match.winner; tick++) match.step()
  const result = game.settleThreeLane()!
  expect(result.tournamentRound).toBe(game.tournament!.results.length)
  expect(result.statistics?.units.some(({ name }) => name === round.city.commander)).toBe(true)
  expect(result.captive).toBeUndefined()
  expect(game.settleThreeLane()).toBe(result)
  expect(origin.soldiers).toBe(before - plan.committed + result.survivors)
  expect(game.cities.map(({ owner, id }) => [id, owner])).toEqual(cities)
  return result
}

describe('训练营跨旬回写', () => {
  it('康复跟特训争两席，阻止重复或无效安排，刷新后按预告一次到账', () => {
    const game = scenario()
    const fei = game.campOfficer(zhang)!, dao = game.campOfficer(chen)!
    expect(recoveryOutlook(fei, game.turn)).toEqual({ injury: 0, stamina: 98, returnTurn: 2, returnStamina: 98 })
    expect(game.trainBattle(zhang, 'protection')).toBeUndefined()
    expect(game.recoverOfficer(chen)).toBeUndefined()
    expect(game.trainBattle('missing', 'protection')).toBeUndefined()
    expect(game.recoverOfficer(zhang)).toBe(true)
    expect(game.recoverOfficer(zhang)).toBeUndefined()
    const course = game.trainingOutlook(dao, 'protection')
    expect(course).toMatchObject({ gain: 6.8, limit: 95, dueTurn: 4, cost: 110 })
    expect(game.trainBattle(chen, 'protection')).toBe(true)
    expect(game.trainBattle('guan-yu', 'siege')).toBeUndefined()
    expect(game.silver).toBe(1800 - RECOVERY_COST - course.cost)
    expect(game.combatAbilities(dao).protection).toBe(85)
    expect(fitForCamp(dao, game.turn)).toBe(false)
    expect(game.planThreeLane(fieldPlan(game))).toBeUndefined()
    const read = reload(game)
    expect(read.campAssignments).toEqual(game.campAssignments)
    expect(read.advanceTurn()).toBe(true)
    expect(read.campOfficer(zhang)).toMatchObject({ injured: 0, stamina: 98 })
    const returned = read.campOfficer(chen)!
    expect(read.campSeatsUsed).toBe(1)
    expect(read.combatAbilities(returned).protection).toBe(85)
    expect(fitForCamp(returned, read.turn)).toBe(false)
    expect(read.trainBattle(chen, 'siege')).toBeUndefined()
    expect(read.train(chen, '统御')).toBe(false)
    read.formation.starters[3] = chen
    expect(read.planThreeLane(fieldPlan(read))).toBeUndefined()
    expect(read.advanceTurn()).toBe(true)
    expect(read.advanceTurn()).toBe(true)
    expect(read.combatAbilities(returned).protection).toBe(91.8)
    expect(fitForCamp(returned, read.turn)).toBe(true)
    expect(read.planThreeLane(fieldPlan(read))).toBeDefined()
    expect(read.campAssignments).toEqual([])
    expect(read.advanceTurn()).toBe(true)
    expect(reload(read).combatAbilities(returned).protection).toBe(91.8)
    expect(read.silver).toBe(1590)
    expect(read.log.filter((entry) => entry.includes('完成康复'))).toHaveLength(1)
    expect(read.log.filter((entry) => entry.includes('完成特训'))).toHaveLength(1)
  })

  it('疲劳与重伤预测使用实际回写，常规休整仍恢复，伤俘和费用会阻挡无效安排', () => {
    const game = scenario()
    const hero = game.campOfficer(zhang)!
    hero.injured = 5
    expect(recoveryOutlook(hero, 1)).toEqual({ injury: 2, stamina: 98, returnTurn: 4, returnStamina: 100 })
    game.silver = RECOVERY_COST - 1
    expect(game.recoverOfficer(zhang)).toBeUndefined()
    game.silver = RECOVERY_COST
    const zhao = game.campOfficer('zhao')!
    zhao.captured = true
    expect(game.recoverOfficer(zhao.id)).toBeUndefined()
    expect(game.trainBattle(zhao.id, 'protection')).toBeUndefined()
    expect(game.recoverOfficer(zhang)).toBe(true)
    game.advanceTurn()
    expect(hero).toMatchObject({ injured: 2, stamina: 98 })
    expect(fitForCamp(hero, game.turn)).toBe(false)
    game.advanceTurn()
    game.advanceTurn()
    expect(hero).toMatchObject({ injured: 0, stamina: 100 })
    expect(fitForCamp(hero, 4)).toBe(true)
    expect(zhao.stamina).toBe(69)
  })

  it('年龄改变成长，个人上限保留强项，特训升星不直接授予铁壁', () => {
    const game = new Campaign(207, true)
    const dao = game.campOfficer(chen)!
    const elite = game.roster.filter((officer) => officer.fieldGrowth && stars(officer.cap) === 7)
    const highCounts = elite.map((officer) => ABILITIES.filter((key) => game.combatPotential(officer)[key] >= 95).length)
    expect(Math.max(...highCounts)).toBe(2)
    expect(highCounts).toContain(1)
    expect(highCounts).toContain(0)
    expect(game.trainingOutlook(game.campOfficer('dian-wei')!, 'protection').gain).toBeLessThan(
      game.trainingOutlook({ ...game.campOfficer('dian-wei')!, age: 19 }, 'protection').gain)
    const finish = (ability: 'protection' | 'composure') => {
      const { dueTurn } = game.trainingOutlook(dao, ability)
      expect(game.trainBattle(chen, ability)).toBe(true)
      while (game.turn < dueTurn) game.advanceTurn()
    }
    finish('protection')
    finish('protection')
    expect(game.combatAbilities(dao).protection).toBe(95)
    expect(game.trainBattle(chen, 'protection')).toBeUndefined()
    expect(stars(dao.rating)).toBe(4)
    finish('composure')
    expect(stars(dao.rating)).toBe(5)
    expect(game.ironWallStatus(dao)).toMatchObject({ kind: 'practice', progress: { coveredRounds: 0 } })
    expect(reload(game).campOfficer(chen)).toMatchObject({ rating: dao.rating, nativeIronWall: false })
  })

  it('旧档保留既有五维、星级、技能及已付费特训，能力超过新上限时不回调', () => {
    const game = new Campaign(207, true)
    const snapshot = JSON.parse(JSON.stringify(game.snapshot()))
    delete snapshot.state.campAssignments
    for (const h of snapshot.state.roster) {
      delete h.fieldGrowth
      delete h.nativeIronWall
    }
    const dao = snapshot.state.roster.find(({ id }: { id: string }) => id === chen)
    Object.assign(dao, { age: 26, trained: 1, battlePractice: { protection: 15 }, ironWall: { learned: true, impacts: 2, coveredRounds: 0 } })
    snapshot.state.trained = [chen]
    const read = Campaign.restore(snapshot)!
    const restored = read.campOfficer(chen)!
    expect(restored).toMatchObject({ age: 26, rating: 59, nativeIronWall: false, ironWall: { learned: true } })
    expect(read.combatAbilities(restored).protection).toBe(100)
    expect(read.combatPotential(restored).protection).toBe(100)
    expect(read.ironWallStatus(read.campOfficer('dian-wei')!)).toMatchObject({ kind: 'native', level: 1 })
    expect(fitForCamp(restored, 1)).toBe(false)
    read.advanceTurn()
    expect(read.combatAbilities(restored).protection).toBe(100)
    expect(fitForCamp(restored, 2)).toBe(true)
  })

  it('旧档已支付的一旬课程按旧收益交付且不重复扣费', () => {
    const game = new Campaign(207, true)
    game.enterTournament()
    const old = JSON.parse(JSON.stringify(game.snapshot()))
    old.state.silver = 1720
    old.state.campAssignments = [{ kind: 'training', officerId: chen, turn: 1, ability: 'protection' }]
    const restored = Campaign.restore(old)!
    expect(restored.campAssignments[0]).toMatchObject({ cost: 80, dueTurn: 2 })
    expect(fitForCamp(restored.campOfficer(chen)!, 1)).toBe(false)
    restored.advanceTurn()
    expect(restored.combatAbilities(restored.campOfficer(chen)!).protection).toBe(91.9)
    expect(fitForCamp(restored.campOfficer(chen)!, 2)).toBe(true)
    expect(restored.nextTournamentRound?.turn).toBe(2)
    expect(reload(restored).silver).toBe(1720)
  })
})

describe('荆襄短届演武赛程', () => {
  const stock = [zhang, 'wei-yan', 'guan-yu', 'dian-wei', 'huang-zhong']

  it('保存三轮实战、出战后疲劳与伤俘、按实际胜负发奖一次', () => {
    let game = scenario()
    expect(game.enterTournament()).toBe(true)
    expect(game.enterTournament()).toBe(false)
    expect(game.planThreeLane(fieldPlan(game), 'cup-xiang')).toBeUndefined()
    game.recoverOfficer(zhang)
    game.advanceTurn()
    const rosterPlans: { starters: string[]; lanes: Lane[] }[] = [
      { starters: stock, lanes: ['top', 'top', 'mid', 'bot', 'bot'] },
      { starters: stock, lanes: ['bot', 'bot', 'top', 'mid', 'mid'] },
      { starters: [zhang, 'wei-yan', chen, 'ma-chao', 'zhao-yun'], lanes: ['top', 'top', 'bot', 'mid', 'mid'] },
    ]
    for (const [index, { starters, lanes }] of rosterPlans.entries()) {
      expect(game.nextTournamentRound?.turn).toBe(2 + index * 2)
      const result = playRound(game, starters, lanes)
      expect(result.won).toBe(true)
      game = reload(game)
      expect(game.result?.city).toContain('演武场')
      expect(game.result?.honors?.some(({ condition }) => condition && condition.stamina < 70)).toBe(true)
      expect(game.target?.id).toMatch(/^cup-/)
      if (index === 1) {
        expect(result.statistics?.units.find(({ id }) => id === 'guan-yu')).toMatchObject({ casualty: 'captured', survivors: 0 })
        expect(game.result?.honors?.find(({ officer }) => officer.id === 'guan-yu')).toMatchObject({
          returnedFromCapture: true, condition: { injured: 3 }, survivors: 0,
        })
        expect(game.campOfficer('guan-yu')?.captured).toBeUndefined()
      }
      expect(game.stamp()).toBe(true)
      expect(game.stamp()).toBe(false)
      if (index < 2) game.advanceTurn()
    }
    expect(game.tournament).toMatchObject({ results: ['win', 'win', 'win'], finish: 'champion', silverAwarded: 360 })
    expect(game.silver).toBe(2060)
    expect(reload(game).stamp()).toBe(false)
    expect(game.campOfficer('guan-yu')?.injured).toBe(1)
    expect(fitForCamp(game.campOfficer('guan-yu')!, game.turn)).toBe(false)
    expect(game.cities.filter(({ owner }) => owner === 'shu').map(({ id }) => id)).toEqual(['xin'])
    const home = game.cities.find(({ id }) => id === 'xin')!
    const cityTroops = home.soldiers
    const enrolled = () => game.roster.reduce((sum, { army }) => sum + (army && army.role !== 'strategist' ? army.troops : 0), 0)
    expect(enrolled()).toBe(cityTroops)
    const current = game.turn
    game.advanceTurn()
    expect(fitForCamp(game.campOfficer('guan-yu')!, game.turn)).toBe(true)
    // 两名被俘将领同旬归队，按兵额分配 150 名补员。
    expect(game.campOfficer('guan-yu')?.army).toMatchObject({ troops: 74 })
    expect(game.campOfficer('dian-wei')?.army).toMatchObject({ troops: 76 })
    expect(home.soldiers).toBe(cityTroops)
    expect(enrolled()).toBe(cityTroops)
    const recorded = game.troopMovements.filter(({ to, turn }) => ['关羽', '典韦'].includes(to) && turn > current)
    expect(recorded.reduce((sum, { troops }) => sum + troops, 0)).toBe(150)
    expect(recorded.every(({ from }) => from.endsWith('所部'))).toBe(true)
  })

  it('青训路线真实护弓习得铁壁，下轮减伤，落败结算后停止赛程', () => {
    const game = scenario()
    game.trainBattle(chen, 'protection')
    game.advanceTurn()
    game.advanceTurn()
    game.enterTournament()
    game.advanceTurn()
    const first = playRound(game, ['dian-wei', 'wei-yan', 'guan-yu', chen, 'huang-zhong'], ['top', 'top', 'mid', 'bot', 'bot'])
    expect(first.won).toBe(true)
    expect(first.honors?.find(({ officer }) => officer.id === chen)?.ironWall).toMatchObject({ learned: true, addedRounds: 3 })
    game.stamp()
    game.advanceTurn()
    const second = playRound(game, [zhang, 'wei-yan', 'guan-yu', chen, 'huang-zhong'], ['top', 'top', 'bot', 'mid', 'mid'])
    expect(second.won).toBe(false)
    expect(second.statistics?.units.find(({ id }) => id === chen)?.numbers.shieldSaved).toBeGreaterThan(0)
    const read = reload(game)
    expect(read.garrisons['cup-wan']).toBeUndefined()
    expect(read.campOfficer('guan-yu')?.injured).toBe(3)
    read.stamp()
    expect(read.tournament).toMatchObject({ finish: 'semifinalist', results: ['win', 'loss'], silverAwarded: 100 })
    expect(read.nextTournamentRound).toBeUndefined()
    expect(read.enterTournament()).toBe(false)
    expect(read.planThreeLane(fieldPlan(read), 'cup-wan')).toBeUndefined()
    expect(read.campOfficer(chen)?.ironWall?.learned).toBe(true)

    const oldSave = JSON.parse(JSON.stringify(read.snapshot()))
    const oldGuan = oldSave.state.roster.find(({ id }: { id: string }) => id === 'guan-yu')
    Object.assign(oldGuan, { captured: true, injured: 0 })
    const oldHonor = oldSave.state.result.honors.find(({ officer }: { officer: { id: string } }) => officer.id === 'guan-yu')
    oldHonor.condition = { stamina: oldGuan.stamina, injured: 0, captured: true }
    delete oldHonor.returnedFromCapture
    const unrelated = oldSave.state.roster.find(({ id }: { id: string }) => id === 'zhou')
    unrelated.captured = true
    oldSave.state.turn += 1
    const migrated = Campaign.restore(oldSave)!
    expect(migrated.campOfficer('guan-yu')).toMatchObject({ injured: 2, army: { troops: 0 } })
    expect(migrated.campOfficer('guan-yu')?.captured).toBeUndefined()
    expect(migrated.campOfficer('zhou')?.captured).toBe(true)
    expect(migrated.result?.honors?.find(({ officer }) => officer.id === 'guan-yu')).toMatchObject({
      returnedFromCapture: true, condition: { injured: 3 }, survivors: 0,
    })
    expect(reload(migrated).campOfficer('guan-yu')?.injured).toBe(2)
  })

  it('赛期固定，等待满体能会缺席，不会获得奖励或再打首轮', () => {
    const game = scenario()
    game.enterTournament()
    game.advanceTurn()
    expect(game.campOfficer(zhang)?.injured).toBe(2)
    expect(game.nextTournamentRound?.turn).toBe(game.turn)
    game.advanceTurn()
    expect(game.tournament).toMatchObject({ finish: 'missed', results: ['missed'], silverAwarded: 0 })
    expect(game.planThreeLane(fieldPlan(game), 'cup-xiang')).toBeUndefined()
    expect(game.enterTournament()).toBe(false)
  })
})
