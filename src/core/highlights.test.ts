import { describe, expect, it } from 'vitest'
import { Campaign } from './campaign'
import { completeCamp } from './campFormation'
import { archive, CLIP_LIMIT, emptyShelf, forOfficer, readShelf, setLocked, ShelfCapacityError } from './clipShelf'
import { careerKey, selectHighlights, type CareerClip } from './highlights'
import { BATTLE_STEP, type BattleEvent, type Formation } from './threeLaneBattle'
import { ReplayField } from '../render3d/highlightPlayer'

const relief = { seat: 0, lane: 'bot' } as const
function play(options: Partial<Formation> = {}, drain = true) {
  const game = new Campaign(207, true)
  const battle = game.startThreeLane({ ...completeCamp(game.formation)!, rules: 'manager', ...options })!
  const evidence: { tick: number; event: BattleEvent }[] = []
  while (!battle.winner) {
    const first = battle.events.length
    battle.step()
    for (const event of battle.events.slice(first)) evidence.push({ tick: battle.tick, event })
    if (drain) battle.events.length = 0
  }
  const result = game.settleThreeLane()!
  return { game, result, evidence, battle, clips: game.recentClips }
}

describe('战场实录', () => {
  it('败局只收真实受益的青龙偃月和命中目标的穿杨，不收空挥', () => {
    const { result, evidence, clips } = play()
    expect(result.won).toBe(false)
    const [rally, shot] = clips
    expect(clips).toHaveLength(2)
    expect(rally).toMatchObject({ title: '青龙偃月', actor: 'guan-yu', target: 'dian-wei' })
    const calls = evidence.filter(({ event }) => event.kind === 'signature' && event.skill === 'glaive')
    expect(calls[0].event).toMatchObject({ targets: [] })
    expect(calls.find(c => c.tick === rally.tick)?.event).toMatchObject({
      targets: [{ id: 'dian-wei', moraleGain: 2 }],
    })
    expect(rally.caption).toContain('士气 +2')
    expect(shot.title).toBe('百步穿杨')
    const impact = shot.cues.find(({ tick, event }) => tick === shot.tick && event.kind === 'clash' && event.ranged)?.event
    if (impact?.kind !== 'clash') throw new Error('缺少命中事件')
    expect(impact.damage).toBeGreaterThan(0)
    expect(impact.targetId).toBe(shot.target)
    expect(shot.cues).toContainEqual(expect.objectContaining({ tick: impact.piercingTick,
      event: expect.objectContaining({ kind: 'signature', skill: 'volley', unitId: shot.actor }) }))
  })

  it('低星实际夺旗者优先，接应镜头保留到阵、冲击目标和后续，追击败退不算击溃', () => {
    const { game, result, clips, battle } = play({ relief })
    const [flag, charge] = clips
    expect(flag).toMatchObject({ title: '破营夺旗', actor: 'wei-yan', lane: 'top', time: result.decision!.time })
    expect(battle.unit(flag.actor)!.stars).toBe(5)
    expect(flag.cues).toContainEqual({ tick: flag.tick, event: expect.objectContaining({ kind: 'objective', phase: 'flag', side: 'shu' }) })
    expect(charge).toMatchObject({ actor: 'zhao-yun', title: '七进七出', target: 'zhang-liao' })
    expect(charge.cues.some(c => c.event.kind === 'rally' && c.event.unitId === charge.actor && c.tick < charge.tick)).toBe(true)
    expect(charge.cues).toContainEqual({ tick: charge.tick, event: expect.objectContaining({ kind: 'signature', skill: 'pierce', damage: 313 }) })
    expect(charge.caption).toContain('313')
    for (const c of clips) {
      const first = c.samples[0], last = c.samples.at(-1)!
      expect(first.tick).toBeLessThan(c.tick)
      expect(last.tick).toBeGreaterThan(c.tick)
      expect((last.tick - first.tick) * BATTLE_STEP).toBeGreaterThanOrEqual(6)
      expect((last.tick - first.tick) * BATTLE_STEP).toBeLessThanOrEqual(10)
      expect(last.tick).toBeLessThanOrEqual(battle.tick)
    }
    const save = JSON.stringify(game.snapshot())
    expect(save).not.toContain('"poses"')
    const field = new ReplayField(flag)
    const index = flag.officers.findIndex(o => o.id === flag.actor)
    const moment = flag.samples.find(s => s.tick === flag.tick)!
    field.pose(flag.samples[0].tick)
    const firstX = field.unit(flag.actor)!.x
    field.pose(flag.tick)
    expect(field.unit(flag.actor)!.x).toBe(moment.poses[index][0])
    expect(field.unit(flag.actor)!.x).not.toBe(firstX)
    field.pose(flag.samples[0].tick)
    expect(field.unit(flag.actor)!.x).toBe(firstX)
    expect(() => field.step()).toThrow()
    expect(JSON.stringify(game.snapshot())).toBe(save)
    expect(Campaign.restore(JSON.parse(save))?.result?.highlightIds).toEqual(clips.map(c => c.id))
    const old = JSON.parse(save)
    delete old.state.result.highlightIds
    expect(Campaign.restore(old)?.recentClips).toEqual([])
  })

  it('铁壁只收实战抵消的兵损，字幕和触发事件与同场战报相符', () => {
    const { battle, clips } = play({ lanes: ['top', 'bot', 'top', 'mid', 'top'] })
    const shield = clips.find(c => c.title === '铁壁死守')!
    expect(shield.actor).toBe('dian-wei')
    expect(shield.target).toBeUndefined()
    const saved = Math.round(battle.unit(shield.actor)!.numbers.shieldSaved!)
    expect(saved).toBeGreaterThan(0)
    expect(shield.caption).toContain('抵消 ' + saved + ' 人')
    expect(shield.cues).toContainEqual({ tick: shield.tick,
      event: expect.objectContaining({ kind: 'signature', skill: 'shield', unitId: shield.actor }) })
  })

  it('相同过程读取消费事件与否都生成相同编号，同城同旬不同战况不会串片', () => {
    const a = play(), b = play({}, false), c = play({ relief })
    expect(a.result.highlightIds).toEqual(b.result.highlightIds)
    expect(a.clips).toEqual(b.clips)
    expect(a.clips.every(clip => !c.result.highlightIds?.includes(clip.id))).toBe(true)
    const first = a.clips[0]
    const repeated = { ...first, tick: first.tick + 1, time: first.time + BATTLE_STEP, rank: first.rank - 1 }
    expect(selectHighlights([first, repeated, { ...repeated, actor: 'another' }, a.clips[1]])).toEqual(a.clips)
  })
})

describe('独立生涯集锦库', () => {
  const [original, other] = play().clips
  const clip = (turn: number): CareerClip => ({ ...original, id: 'battle-' + turn, turn })
  it('跨战役保留最近三段和锁定项，同片不重复，收藏全满仍可看当场推荐', () => {
    let shelf = archive(emptyShelf(), [clip(1), other])
    shelf = setLocked(shelf, clip(1), true)
    for (let turn = 2; turn <= 5; turn++) shelf = archive(shelf, [clip(turn)])
    shelf = archive(shelf, [clip(5)])
    const owner = careerKey('guan-yu', '关羽')
    expect(forOfficer(shelf, owner).map(e => e.clip.turn)).toEqual([5, 4, 1])
    for (const { clip } of forOfficer(shelf, owner)) shelf = setLocked(shelf, clip, true)
    const full = readShelf(JSON.stringify(archive(shelf, [clip(6)])))
    expect(forOfficer(full, owner)).toHaveLength(CLIP_LIMIT)
    expect(full.overflow.map(c => c.turn)).toEqual([6])
    expect(() => setLocked(full, clip(6), true)).toThrow(ShelfCapacityError)
    const unlocked = setLocked(full, clip(4), false)
    const next = setLocked(unlocked, clip(6), true)
    expect(forOfficer(next, owner).map(e => e.clip.turn)).toEqual([6, 5, 1])
    expect(next.overflow).toHaveLength(0)
    expect(forOfficer(next, other.owner)[0].clip).toEqual(JSON.parse(JSON.stringify(other)))
  })

  it('预算先淘汰未锁片段，锁满、损坏或无数据均不修改原库', () => {
    expect(readShelf()).toEqual(emptyShelf())
    expect(() => readShelf('not-json')).toThrow()
    expect(() => readShelf('{"entries":[{}],"overflow":[]}')).toThrow()
    const shelf = setLocked(archive(emptyShelf(), [original, other]), original, true)
    const next = archive(shelf, [clip(3)], 200 * 1024)
    expect(next.entries.map(e => e.clip.id)).toEqual([clip(3).id, original.id])
    expect(() => archive(shelf, [clip(3)], 1024)).toThrow(ShelfCapacityError)
    expect(shelf.entries).toHaveLength(2)
    expect(forOfficer(shelf, original.owner)[0].locked).toBe(true)
  })
})
