import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { ABILITIES, practiceRating } from './officerAbilities'
import { stars } from './model'
import { scoutGarrison } from './opponentIntel'

const snapshot = (game: Campaign): ReturnType<Campaign['snapshot']> => JSON.parse(JSON.stringify(game.snapshot()))
const reload = (game: Campaign) => Campaign.restore(snapshot(game))!
const fight = (game: Campaign) => {
  const battle = game.startThreeLane({ ...completeCamp(game.formation)!, rules: 'manager' })!
  while (!battle.winner) battle.step()
  return battle
}

describe('个人五维和潜力', () => {
  it('名将保留个人短板，每一项都有培养空间，满练兑现个人评级上限', () => {
    const game = new Campaign(207, true)
    const profiles: Record<string, number[]> = {
      fei: [98, 87, 68, 65, 83], 'guan-yu': [97, 85, 94, 76, 82],
      zhao: [90, 84, 93, 98, 97], 'ma-chao': [96, 72, 71, 100, 78],
      'dian-wei': [84, 99, 88, 48, 96], 'huang-zhong': [100, 51, 96, 53, 77],
      'wei-yan': [91, 73, 66, 89, 84], 'jiang-wei': [83, 86, 95, 88, 90],
      'chen-dao': [58, 95, 90, 45, 87], zhou: [78, 76, 65, 58, 88],
    }
    for (const [id, ceilings] of Object.entries(profiles)) {
      const hero = game.campOfficer(id)!
      const current = game.combatAbilities(hero), limits = game.combatPotential(hero)
      expect(ABILITIES.map(key => limits[key])).toEqual(ceilings)
      expect(ABILITIES.every(key => current[key] < limits[key])).toBe(true)
      expect(practiceRating(hero, current)).toBe(hero.rating)
      expect(practiceRating(hero, limits)).toBe(hero.cap)
      expect(game.fieldSpecialty(hero)).toBeTruthy()
    }
    expect(game.combatAbilities(game.campOfficer('fei')!).mobility).toBe(55)
    expect(game.combatAbilities(game.campOfficer('huang-zhong')!).protection).toBeLessThan(50)
  })

  it('高阶课程可练满 100，预报与结课、上阵一致', () => {
    const game = new Campaign(207, true)
    const horse = game.campOfficer('ma-chao')!
    for (const tier of [2, 3]) {
      const course = game.trainingOutlook(horse, 'mobility')
      expect(course.tier).toBe(tier)
      expect(game.trainBattle(horse.id, 'mobility')).toBe(true)
      while (game.turn < course.dueTurn) expect(game.advanceTurn()).toBe(true)
      expect(horse.rating).toBe(course.expectedRating)
      expect(stars(horse.rating)).toBe(course.expectedStars)
      expect(game.combatAbilities(horse).mobility).toBe(course.expected)
    }
    expect(game.trainingOutlook(horse, 'mobility').gain).toBe(0)
    const home = game.cities.find(c => c.id === 'xin')!
    const [deployed] = game.musterThreeLane([horse.id], home, true).officers
    expect(deployed.abilities?.mobility).toBe(100)
    expect(deployed.stars).toBe(stars(horse.rating))
  })

  it('诸葛亮与求贤陆逊只用谋略，特训安全拒绝、不收费', () => {
    const game = new Campaign(207, true)
    expect(game.recruit(0)?.name).toBe('陆逊')
    expect(game.signRecruit(0)).toBe(true)
    for (const id of ['liang', 'luxun']) {
      const h = game.campOfficer(id)!
      expect(game.trainingOutlook(h, 'siege').blocked).toBe('仅限带兵将领')
      expect(game.trainBattle(id, 'siege')).toBeUndefined()
      expect(h.fieldGrowth).toBeUndefined()
    }
    expect(game.silver).toBe(1800)
    expect(game.campSeatsUsed).toBe(0)
  })

  it('同兵种高潜青训各有长短，求贤板旧档迁移后再签入不重抽', () => {
    const game = new Campaign(207, true)
    game.chooseRecruitFocus('mobile')
    const riders = new Set<string>()
    for (let i = 0; i < 10; i++) {
      game.dry = 9
      const h = game.recruit(0)!
      expect(h.id).toMatch(/^cadet/)
      expect(h.cap).toBe(94)
      const limits = game.combatPotential(h)
      expect(Math.min(...Object.values(limits))).toBeLessThan(70)
      if (h.army && h.army.role !== 'strategist' && h.army.arm === 'lightCavalry') {
        expect(limits.mobility).toBeGreaterThan(limits.protection + 20)
        riders.add(JSON.stringify(limits))
      }
      if (i < 9) game.renew(false)
    }
    expect(riders.size).toBeGreaterThan(3)
    const old = snapshot(game)
    delete old.state.board[0]!.fieldGrowth
    const resumed = Campaign.restore(old)!
    expect(resumed.board[0]!.fieldGrowth).toEqual(game.board[0]!.fieldGrowth)
    expect(resumed.signRecruit(0)).toBe(true)
    const signed = reload(resumed)
    expect(signed.campOfficer(signed.board[0]!.id)).toBe(signed.board[0])
    expect(signed.board[0]!.fieldGrowth).toEqual(game.board[0]!.fieldGrowth)
  })

  it('守军按实际兵种成档，跨城同名主将一致，异城盾将各异，演武换弓后按弓将计算', () => {
    const game = new Campaign(207, true)
    const plan = (id: string) => game.defenderPlan(game.cities.find(c => c.id === id)!, true)
    const wan = plan('wan'), xu = plan('xu')
    expect(new Set(wan.map(h => JSON.stringify(h.abilities))).size).toBe(7)
    expect(xu.find(h => h.name === '曹操')?.abilities).toEqual(wan.find(h => h.name === '曹操')?.abilities)
    expect(xu[0].abilities).not.toEqual(wan[0].abilities)
    const practice = new Campaign(207, true, true, 'jiang')
    const city = practice.cities.find(c => c.id === 'jiang')!
    const bows = scoutGarrison(practice, city, true).officers.filter(h => h.arm === 'archer')
    expect(bows).toHaveLength(2)
    expect(bows[0].abilities).not.toEqual(bows[1].abilities)
    for (const bow of bows) expect(bow.limits.siege).toBeGreaterThan(bow.limits.protection + 25)
  })

  it('换阵取胜后待招降、旧档再招降、登场均沿用守将五维和将风', () => {
    const game = new Campaign(207, true)
    game.formation.lanes = ['bot', 'bot', 'bot', 'mid', 'top']
    const battle = fight(game)
    expect(battle.winner).toBe('shu')
    const original = battle.unit('cao-cao')!
    const prisoner = game.settleThreeLane()!.captive!
    expect(prisoner.name).toBe(original.name)
    expect(game.combatAbilities(prisoner)).toEqual(original.abilities)
    const old = snapshot(game)
    delete old.state.result!.captive!.fieldGrowth
    const saved = Campaign.restore(old)!
    expect(saved.result!.captive!.fieldGrowth).toEqual(prisoner.fieldGrowth)
    expect(saved.dispose('recruit', [0, 1])).toBe(true)
    const signed = reload(saved)
    const [unit] = signed.musterThreeLane([prisoner.id], signed.origin!, true).officers
    expect(unit).toMatchObject({ abilities: original.abilities, limits: original.limits, stars: original.stars,
      behavior: original.behavior, specialty: original.specialty })
  })

  it('旧 95 保底按项清除，保留已练短板、既有评级和已付费跨旬收益，多次读档不重复计入', () => {
    const game = new Campaign(207, true)
    const old = snapshot(game)
    for (const h of old.state.roster) if (h.fieldGrowth) {
      delete h.fieldGrowth.version
      for (const key of ABILITIES) h.fieldGrowth.limits[key] = 95
    }
    const fei = old.state.roster.find(h => h.id === 'fei')!
    fei.battlePractice = { mobility: 8 }
    fei.rating = 95
    old.state.campAssignments = [{ kind: 'training', officerId: 'huang-zhong', turn: 1, dueTurn: 3,
      ability: 'protection', gain: 3.8, cost: 80 }]
    const saved = reload(Campaign.restore(old)!)
    const archer = saved.campOfficer('huang-zhong')!, spear = saved.campOfficer('fei')!
    expect(spear.rating).toBe(95)
    expect(saved.combatAbilities(spear).mobility).toBe(73.2)
    expect(saved.combatPotential(spear)).toEqual({ ...game.combatPotential(game.campOfficer('fei')!), mobility: 73.2 })
    expect(saved.combatPotential(saved.campOfficer('dian-wei')!)).toEqual(game.combatPotential(game.campOfficer('dian-wei')!))
    expect(saved.combatAbilities(archer).protection).toBe(61.3)
    expect(saved.combatPotential(archer).protection).toBe(65.1)
    expect(saved.trainingOutlook(archer, 'protection')).toMatchObject({ gain: 3.8, expected: 65.1, cost: 80, dueTurn: 3 })
    saved.advanceTurn()
    const midway = reload(saved)
    midway.advanceTurn()
    const done = reload(midway)
    expect(done.combatAbilities(done.campOfficer(archer.id)!).protection).toBe(65.1)
    expect(done.combatAbilities(done.campOfficer('fei')!).mobility).toBe(73.2)
    expect(done.campOfficer('fei')!.rating).toBe(95)
    expect(done.campAssignments).toEqual([])
    expect(done.log.filter(s => s.includes('完成特训'))).toHaveLength(1)
  })
})
