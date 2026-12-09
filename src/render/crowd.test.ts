import { describe, it, expect } from 'vitest'
import { Campaign } from '../core/campaign'
import { GROUND_MIN, GROUND_MAX, type Frame } from '../core/battle'
import { Crowd, ballistic, CROWD } from './crowd'
import { Director, lens, replay, SHOT } from './cinema'

const battle = () => new Campaign(207).start('wan')!
function action(slot: number) {
  const b = battle()
  while (b.rage[slot] < 100 || !b.opening) {
    b.advance()
    if (b.phase !== 'line') throw Error('未能在实战蓄满怒气')
  }
  const tick = b.tick
  expect(b.cast(slot)).toBe(true)
  const d = new Director()
  d.begin(slot, tick)
  while (d.shot?.hitAt === undefined) {
    d.advance(b, 1 / 60, 1)
    if (!d.shot) throw Error('此绝技未命中')
  }
  const frame = b.history.at(-1)!,
    hit = frame.impacts.find((e) => e.kind === 'hit' && e.castTick === tick)!
  return { b, d, frame, hit }
}
describe('逐兵物理和高光摄影', () => {
  it('每队二十个稳定实体、开场156人、主将策马居前', () => {
    const b = battle(),
      f = b.history[0],
      pool = new Crowd(f)
    pool.index(b.history)
    expect(pool.members.length).toBe(240)
    const poses = pool.sample(f)
    expect(poses).toHaveLength(156)
    for (const u of f.units.filter((u) => u.hero)) {
      const squad = poses.filter((p) => p.member.squad === u.id),
        leader = squad.find((p) => p.member.leader)!
      expect(leader.member.mounted).toBe(true)
      expect(leader.x).toBe(Math.max(...squad.map((p) => p.x)))
    }
  })
  it.each([0, 1, 2])(
    '第 %i 位武将真实命中使15至25名敌兵起飞，反弹一次后留在地面',
    (slot) => {
      const { b, frame, hit } = action(slot),
        pool = new Crowd(b.history[0])
      pool.index(b.history)
      const flying = pool.members.filter((m) => m.flight?.eventId === hit.id)
      expect(flying.length).toBeGreaterThanOrEqual(15)
      expect(flying.length).toBeLessThanOrEqual(25)
      expect(hit.heroId).toBe(b.heroes[slot].id)
      expect(Math.hypot(hit.direction.dx, hit.direction.dy)).toBeCloseTo(1)
      expect(hit.radius).toBeGreaterThan(0)
      expect(hit.impulseForce).toBeGreaterThan(0)
      const launch = flying[0].flight!,
        firstLanding = (2 * launch.vz) / CROWD.gravity
      expect(
        flying.every(
          (m) => frame.units[m.squad].ally !== frame.units[hit.actor].ally,
        ),
      ).toBe(true)
      const sample = (dt: number) => ballistic(flying[0], launch.time + dt)
      expect(sample(0.12).z).toBeGreaterThan(7)
      expect(Math.abs(sample(0.12).angle)).toBeGreaterThan(0.1)
      expect(sample(firstLanding).z).toBeCloseTo(0)
      expect(sample(firstLanding + 0.04).vz).toBeGreaterThan(0)
      const down = sample(3)
      expect(down.state).toBe('fallen')
      expect(down.z).toBe(0)
      expect(down.y).toBeGreaterThanOrEqual(GROUND_MIN)
      expect(down.y).toBeLessThanOrEqual(GROUND_MAX)
      expect(sample(5).x).toBe(down.x)
      expect(sample(5).angle).toBe(down.angle)
    },
  )
  it('暂停式命中顿帧、慢动作和推镜按演出时间推进', () => {
    const b = battle(),
      director = new Director()
    while (!b.opening) b.advance()
    const start = b.tick
    b.cast(0)
    director.begin(0, start)
    director.advance(b, SHOT.cut - 0.001, 2)
    expect(b.tick).toBe(start)
    director.advance(b, 0.001, 2)
    expect(director.cutting).toBe(false)
    while (director.shot!.hitAt === undefined) director.advance(b, 0.001, 2)
    const tick = b.tick,
      t = b.sim
    director.advance(b, SHOT.hitstop - 0.002, 2)
    expect(b.tick).toBe(tick)
    director.advance(b, SHOT.slowSeconds, 2)
    expect(b.sim - t).toBeCloseTo(0.2, 2)
    expect(lens(director.frame(b), director.shot!).zoom).toBeCloseTo(SHOT.zoom)
    director.advance(b, 2.1, 2)
    expect(director.shot).toBeUndefined()
  })
  it('回放复用最高冲击帧；先看结尾再回看仍有完全相同的士兵轨迹', () => {
    const { b, hit } = action(0),
      live = new Crowd(b.history[0])
    live.index(b.history)
    const impactFrame = b.history.at(-1)!,
      atHit = live.sample(impactFrame)
    while (b.phase === 'line' || b.phase === 'chase') {
      b.advance()
      live.index(b.history)
    }
    const clip = b.clip()
    expect(clip.highlight?.id).toBe(hit.id)
    const reconstructed = new Crowd(b.history[0])
    reconstructed.index(b.history)
    reconstructed.sample(b.history.at(-1)!)
    expect(reconstructed.sample(impactFrame)).toEqual(atHit)
    expect(replay(clip, 1.02).frame.tick).toBe(impactFrame.tick)
    expect(replay(clip, 1.02).frame).toEqual(replay(clip, 5.02).frame)
  })
})
