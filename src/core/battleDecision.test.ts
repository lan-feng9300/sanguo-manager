import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { scoreLabels } from './battleDecision'
import { BATTLE_STEP, ThreeLaneBattle, campGate } from './threeLaneBattle'

function muster(rehearsal: boolean) {
  const campaign = new Campaign(207, true, rehearsal)
  const battle = campaign.startThreeLane(completeCamp(campaign.formation, rehearsal)!)!
  return { campaign, battle }
}

function until(battle: ThreeLaneBattle, seconds: number) {
  while (!battle.winner && battle.elapsed < seconds) battle.step()
}

describe('三路会战胜败裁决', () => {
  it('复现宛城时限翻盘，阵前被俘者兵力和裁决分均计零', () => {
    const { campaign, battle } = muster(true)
    until(battle, 6)
    expect(battle.deployReserve(0, 'mid').ok).toBe(true)
    until(battle, 23)
    expect(battle.deployReserve(1, 'mid').ok).toBe(true)
    until(battle, 32)
    expect(battle.deployReserve(2, 'bot').ok).toBe(true)
    until(battle, 72)
    const { forces, turns, summary } = battle.decision!
    expect(battle.winner).toBe('wei')
    expect(battle.endReason).toBe('time')
    expect(forces.shu.fieldCount).toBe(1)
    expect(forces.wei.fieldCount).toBe(1)
    expect(forces.shu.fieldScore).toBeCloseTo(330.45, 2)
    expect(forces.shu.rearScore).toBeCloseTo(626.79, 2)
    expect(forces.shu.score).toBeCloseTo(957.24, 2)
    expect(forces.wei.score).toBeCloseTo(1017.51, 2)
    expect(summary).toContain('魏军在阵得分占优')
    const huang = battle.unit('huang-zhong')!
    expect(huang.state).toBe('captured')
    expect(forces.shu.score + huang.troops * 0.24).toBeCloseTo(1043.39, 2)
    expect(turns).toContainEqual(expect.objectContaining({ unitId: huang.id, kind: 'captured', time: 1538 * BATTLE_STEP, lane: 'bot' }))
    expect(turns.length).toBeLessThanOrEqual(2)
    expect(battle.reports.at(-1)?.text).toBe(summary)
    const result = campaign.settleThreeLane()!
    expect(result.won).toBe(false)
    expect(result.survivors).toBe(forces.shu.troops)
    const save = JSON.parse(JSON.stringify(campaign.snapshot()))
    expect(Campaign.restore(save)?.result?.decision).toEqual(battle.decision)
    delete save.state.result.decision
    expect(Campaign.restore(save)?.result?.won).toBe(false)
  })

  it('最后一队离阵后准确提示可出营者，50 秒前可救场，逾时由守军追击', () => {
    const loss = muster(false).battle
    until(loss, 46)
    expect(loss.reliefWindow).toEqual({ names: ['赵云', '马超', '姜维'], seconds: 4 })
    for (const lane of ['mid', 'bot'] as const) expect(loss.laneSituation(lane).occupied).toBe(false)
    until(loss, 50 - BATTLE_STEP)
    expect(loss.reliefWindow?.seconds).toBe(1)
    loss.step()
    expect(loss.reliefWindow).toBeUndefined()
    const verdict = loss.decision!
    expect(verdict).toMatchObject({ winner: 'wei', time: 50, reason: 'pursuit', readyReserves: ['赵云', '马超', '姜维'] })
    expect(verdict.turns.map((t) => t.kind)).toEqual(['rout', 'relief-expired'])
    expect(verdict.turns[0]).toMatchObject({ unitId: 'zhang-fei', lane: 'top' })
    expect(verdict.turns[0].time).toBeCloseTo(45.533)
    expect(loss.deployReserve(0, 'top').ok).toBe(false)
    until(loss, 58)
    expect(loss.winner).toBe('wei')
    expect(loss.decision).toBe(verdict)

    const saved = muster(false).battle
    until(saved, 50 - BATTLE_STEP)
    expect(saved.deployReserve(0, 'top').ok).toBe(true)
    saved.step()
    expect(saved.reliefWindow).toBeUndefined()
    expect(saved.decision).toBeUndefined()
    expect(saved.unit('zhao-yun')?.state).toBe('marching')
  })

  it.each([['shu', 501, 500], ['wei', 500, 500], ['wei', 500, 500.001]] as const)(
    '双方均已离阵时判给 %s，蜀魏后营余兵分别为 %s 和 %s', (winner, shu, wei) => {
      const b = new ThreeLaneBattle()
      for (const s of b.squads) Object.assign(s, { state: 'defeated', troops: 0 })
      Object.assign(b.unit('zhang-fei')!, { state: 'resting', troops: shu, casualty: 'injured' })
      Object.assign(b.unit('cao-cao')!, { state: 'resting', troops: wei })
      until(b, 72)
      expect(b.winner).toBe(winner)
      expect(b.pursuit).toBeNull()
      expect(b.decision!.summary).toContain('双方均已离阵')
      expect(b.decision!.summary.includes('同为')).toBe(shu === wei)
      const labels = scoreLabels(b.decision!.forces.shu.score, b.decision!.forces.wei.score)
      expect(labels.shu === labels.wei).toBe(shu === wei)
    },
  )

  it('双方在阵精确同分由守方守城', () => {
    const b = new ThreeLaneBattle()
    for (const s of b.squads) Object.assign(s, { state: 'defeated', troops: 0 })
    for (const id of ['zhang-fei', 'cao-cao']) Object.assign(b.unit(id)!, {
      state: 'frontline', lane: 'mid', x: 0, z: 0, troops: 500, nextAttack: Infinity, nextSkill: Infinity,
    })
    until(b, 72)
    expect(b.decision!.forces.shu.fieldCount + b.decision!.forces.wei.fieldCount).toBe(2)
    expect(b.winner).toBe('wei')
    expect(b.decision!.summary).toContain('守方魏军守住城池')
  })

  it('追击前冻结胜因，稍后的封门生擒独立写回战后战果', () => {
    const { campaign, battle } = muster(false)
    until(battle, 6)
    const target = battle.squads.find((s) => s.side === 'wei' && s.lane === 'bot' && s.state === 'frontline')!
    expect(battle.cast('fire', target)).toBe(true)
    until(battle, 12)
    battle.deployReserve(0, 'bot')
    until(battle, 24)
    battle.deployReserve(1, 'top')
    until(battle, 32)
    battle.deployReserve(2, 'mid')
    while (!battle.decision && battle.elapsed < 72) battle.step()
    const decision = structuredClone(battle.decision!)
    expect(decision).toMatchObject({ winner: 'shu', reason: 'pursuit' })
    expect(decision.turns.at(-1)?.kind).toBe('rout')
    expect(decision.turns.every((t) => t.time <= decision.time)).toBe(true)
    expect(battle.cast('fire', campGate('wei'))).toBe(true)
    until(battle, 90)
    expect(battle.decision).toEqual(decision)
    const result = campaign.settleThreeLane()!
    expect(result.decision).toEqual(decision)
    expect(result.pursuitCaptures).toContainEqual(expect.objectContaining({ method: 'fire' }))
    expect(battle.strength('wei')).toBeLessThan(decision.forces.wei.troops)
    expect(Campaign.restore(JSON.parse(JSON.stringify(campaign.snapshot())))?.result?.pursuitCaptures).toEqual(result.pursuitCaptures)
  })
})
