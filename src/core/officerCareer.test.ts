import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { battleOfficerId, completeCamp } from './campFormation'

function play(game: Campaign, relief = false) {
  const battle = game.startThreeLane({ ...completeCamp(game.formation)!, rules: 'manager',
    relief: relief ? { seat: 0, lane: 'bot' } : undefined })!
  while (!battle.winner) battle.step()
  return { battle, result: game.settleThreeLane()! }
}

const save = (game: Campaign) => JSON.parse(JSON.stringify(game.snapshot())) as ReturnType<Campaign['snapshot']>
const records = (game: Campaign) => game.roster.map(h => h.career)

describe('武将营个人战绩', () => {
  it('按实际参战、击溃来源、夺旗与首功入册，闲置军师和未上阵后备不计出场', () => {
    const g = new Campaign(207, true)
    // 这一战有直接击溃，也有裁决后的整军撤退。
    g.cities.find(city => city.id === 'wan')!.soldiers = 4000
    const { battle, result } = play(g, true)
    expect(result.won).toBe(true)
    expect(g.campOfficer('wei-yan')!.career).toMatchObject({ flags: 1, mvp: 1 })
    expect(g.campOfficer('zhao-yun')!.career?.appearances).toBe(1)
    expect(g.campOfficer(battle.advisor.id)!.career).toBeUndefined()
    expect(battle.events.some(e => e.kind === 'rout' && e.side === 'wei' && e.sourceId)).toBe(true)
    expect(battle.events.some(e => e.kind === 'rout' && e.side === 'wei' && !e.sourceId)).toBe(true)
    for (const { officer, score } of result.honors!) {
      if (score === null) {
        expect(officer.career).toBeUndefined()
        continue
      }
      const routs = battle.events.filter(e => e.kind === 'rout' && e.side === 'wei' && e.sourceId === battleOfficerId(officer.id))
      expect(officer.career).toMatchObject({ appearances: 1, wins: 1, scoreTenths: Math.round(score * 10),
        routs: routs.length, mvp: Number(result.mvp === officer), flags: Number(officer.id === 'wei-yan'),
        last: { won: true, city: '宛城', score } })
    }
    const before = structuredClone(records(g))
    g.settleThreeLane()
    expect(records(g)).toEqual(before)
    expect(records(Campaign.restore(save(g))!)).toEqual(before)
  })

  it('旧档只补一次留存的论功，缺少个人击溃记录时不推测来源', () => {
    const g = new Campaign(207, true)
    const { result } = play(g)
    expect(result.won).toBe(false)
    const legacy = save(g)
    for (const h of legacy.state.roster) delete h.career
    for (const row of legacy.state.result!.statistics!.units) delete row.numbers.routs
    const restored = Campaign.restore(legacy)!
    expect(restored.campOfficer('zhang-fei')!.career).toMatchObject({ appearances: 1, wins: 0, flags: 0, routs: 0 })
    expect(records(Campaign.restore(save(restored))!)).toEqual(records(restored))
    delete legacy.state.result
    for (const h of legacy.state.roster) delete h.career
    expect(records(Campaign.restore(legacy)!).every(r => !r)).toBe(true)
  })

  it('保留上场累计，撤销未开打的出征不入册，军师使计零分也记出场', () => {
    const g = new Campaign(207, true)
    const hero = g.campOfficer('zhang-fei')!
    hero.career = { appearances: 3, wins: 2, mvp: 1, flags: 1, routs: 3, scoreTenths: 201,
      last: { city: '江夏', won: true, score: 7 } }
    const formation = { ...completeCamp(g.formation)!, rules: 'manager' as const }
    g.startThreeLane(formation)
    expect(g.cancelUnstartedBattle()).toBe(true)
    expect(hero.career.appearances).toBe(3)
    const battle = g.startThreeLane(formation)!
    expect(battle.cast('fire', { x: -10, z: -9 })).toBe(true)
    while (!battle.winner) battle.step()
    const result = g.settleThreeLane()!
    const latest = result.honors!.find(h => h.officer === hero)!.score!
    expect(hero.career).toMatchObject({ appearances: 4, wins: 2, flags: 1, scoreTenths: 201 + Math.round(latest * 10),
      last: { city: '宛城', won: false, score: latest } })
    expect(g.campOfficer(battle.advisor.id)!.career).toMatchObject({ appearances: 1, scoreTenths: 0 })
  })
})
