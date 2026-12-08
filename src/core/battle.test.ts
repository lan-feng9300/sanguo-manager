import { describe, expect, it } from 'vitest'
import { Battle, focus, fireRadius } from './battle'
import { Campaign } from './campaign'
function first(seed = 207) {
  return new Campaign(seed).start('wan')!
}
function play(b: Battle, respond: boolean) {
  let windows = 0
  while (b.phase === 'line' || b.phase === 'chase') {
    b.advance()
    if (respond && b.opening) {
      const s = b.opening.skill
      if (b.cast(b.heroes.findIndex((h) => h.skill === s))) windows++
    }
  }
  return windows
}
describe('宛城首战', () => {
  it.each([1, 2, 8, 51, 207, 1024, 3999, 98765])(
    '种子 %i 挂机失守，破绽直拍翻盘生擒',
    (seed) => {
      const idle = first(seed),
        active = first(seed)
      expect(idle.own).toBeLessThan(idle.enemy)
      play(idle, false)
      expect(idle.phase).toBe('lost')
      expect(idle.tick).toBe(800)
      expect(play(active, true)).toBeGreaterThan(0)
      expect(active.phase).toBe('won')
      expect(active.chase).toBe(140)
      expect(active.caught).toBe(true)
    },
  )
  it('同种子同输入逐帧复现，其他种子改变阵位', () => {
    const a = first(13),
      b = first(13)
    expect(first(2).units).not.toEqual(a.units)
    play(a, true)
    play(b, true)
    expect(a.history).toEqual(b.history)
    expect(a.casts).toEqual(b.casts)
  })
  it('2.2 秒窗口推进 0.35 倍逻辑时间', () => {
    const b = first()
    while (!b.opening) b.advance()
    const t = b.sim
    for (let i = 0; i < 44; i++) b.advance()
    expect(b.opening).toBeUndefined()
    expect(b.sim - t).toBeCloseTo(2.2 * 0.35, 6)
  })
  it('穿阵命中后排、撞飞沿线单位并折返', () => {
    const b = first(),
      u = b.units[0],
      arch = b.units[8]
    arch.x = 650
    arch.y = u.y
    b.units[7].x = 420
    b.units[7].y = u.y
    b.rage[0] = 100
    const start = u.x
    b.cast(0)
    let max = start,
      pushed = false
    for (let i = 0; i < 30 && b.dash; i++) {
      b.advance()
      max = Math.max(u.x, max)
      pushed ||= b.units[7].pushX > 0
    }
    expect(pushed).toBe(true)
    expect(max).toBeGreaterThan(arch.x - 5)
    expect(arch.morale).toBeLessThan(95)
    expect(u.x).toBeLessThan(start + 10)
  })
  it('断喝只击退正面扇区，冲锋被打断并混乱 2.5 秒', () => {
    const b = first(),
      u = b.units[1],
      v = b.units[6],
      back = b.units[7]
    v.x = u.x + 80
    v.y = u.y
    v.charging = true
    back.x = u.x - 40
    back.y = u.y
    b.rage[1] = 100
    b.cast(1)
    expect(v.charging).toBe(false)
    expect(v.confusion).toBe(2.5)
    expect(back.confusion).toBe(0)
    const x = v.x
    for (let i = 0; i < 8; i++) b.advance()
    expect(v.x).toBeGreaterThan(x)
  })
  it('火海持续扩张、灼烧和迟滞局部敌队，六秒消散', () => {
    const b = first(),
      c = first()
    b.rage[2] = 100
    b.cast(2)
    c.freeze = 0.12
    const f = b.fires[0],
      radius = fireRadius(f)
    const v = b.units.find(
        (u) => !u.ally && Math.hypot(u.x - f.x, u.y - f.y) < 10,
      )!,
      orig = v.x
    for (let i = 0; i < 40; i++) {
      b.advance()
      c.advance()
    }
    expect(fireRadius(f)).toBeGreaterThan(radius)
    expect(v.hp).toBeLessThan(c.units[v.id].hp)
    expect(Math.abs(v.x - orig)).toBeLessThan(Math.abs(c.units[v.id].x - orig))
    for (let i = 0; i < 90; i++) b.advance()
    expect(b.fires).toHaveLength(0)
  })
  it('四秒集锦的每帧锁定施术者和目标，只有叙事字幕', () => {
    const b = first()
    play(b, true)
    const clip = b.clip()
    expect(clip.frames).toHaveLength(80)
    for (const f of clip.frames) {
      const pos = focus(f, clip.actor, clip.target)
      expect(pos.x).toBe((f.units[clip.actor].x + f.units[clip.target].x) / 2)
      expect(Number.isFinite(pos.y)).toBe(true)
    }
    expect(clip.caption).toContain(b.heroes[clip.mvp].name)
    expect(clip.caption).not.toMatch(/debug|士气|阵型|hp|NaN|[+-]\d/i)
  })
})

describe('平原接战与战报重演', () => {
  it('远离接战时不涨怒，每位武将按自己队伍的战况先后蓄满', () => {
    const b = first(),
      readyAt = [0, 0, 0]
    for (let i = 0; i < 30; i++) b.advance()
    expect(b.rage).toEqual([30, 30, 30])
    while (b.tick < 460) {
      b.advance()
      b.rage.forEach((v, i) => {
        if (v === 100 && !readyAt[i]) readyAt[i] = b.tick
      })
    }
    expect(readyAt.every((n) => n > 0)).toBe(true)
    expect(new Set(readyAt).size).toBe(3)
  })
  it('双方接战阵列保持硬间距，完全重合时也能分开', () => {
    const b = first()
    b.units[7].x = b.units[1].x
    b.units[7].y = b.units[1].y
    for (let tick = 0; tick < 450; tick++) {
      b.advance()
      for (const a of b.units)
        for (const d of b.units.slice(a.id + 1)) {
          if (a.routed || d.routed) continue
          const clearance = (a.hero ? 24 : 19) + (d.hero ? 24 : 19)
          expect(Math.hypot(a.x - d.x, a.y - d.y)).toBeGreaterThan(
            clearance - 0.85,
          )
        }
    }
  })
  it('撞击、恐慌及追捕全程受平地边界约束；回放携带真实命中和时间', () => {
    const b = first()
    play(b, true)
    expect(b.phase).toBe('won')
    const frames = b.history
    expect(
      frames.every((f) =>
        f.units.every((u) => u.y >= 420 * 0.3 && u.y <= 420 * 0.88),
      ),
    ).toBe(true)
    expect(frames.every((f, i) => !i || f.time >= frames[i - 1].time)).toBe(
      true,
    )
    const clip = b.clip()
    expect(
      clip.frames.some((f) =>
        f.effects.some((e) => e.kind === 'trail' && e.actor === clip.actor),
      ),
    ).toBe(true)
    expect(clip.frames.some((f) => f.units.some((u) => u.flash > 0))).toBe(true)
    expect(
      clip.frames.some((f) => f.effects.some((e) => e.label === '破阵！')),
    ).toBe(true)
    expect(clip.score).toBeGreaterThan(0)
    expect(clip.score).toBeLessThanOrEqual(100)
  })
  it('连营记录入火击退与持续灼烧战报，回看不再次结算伤害', () => {
    const b = first()
    b.rage[2] = 100
    b.cast(2)
    for (let i = 0; i < 45; i++) b.advance()
    expect(b.fires[0].touched).not.toBe(0)
    expect(
      b.history.some((f) =>
        f.effects.some((e) => e.burning && e.label?.startsWith('−')),
      ),
    ).toBe(true)
    const hp = b.survivors(false),
      rage = b.rage.slice()
    b.clip()
    b.clip()
    expect(b.survivors(false)).toBe(hp)
    expect(b.rage).toEqual(rage)
  })
})
