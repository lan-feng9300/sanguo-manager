import { describe, expect, it } from 'vitest'
import { GridBattle, HUANG_ZHONG, POWER_DRAW_TICKS, STEP, coefficient, position } from './gridBattle'
const battle = () => {
  const g = new GridBattle()
  g.start()
  return g
}
describe('十六格冲阵', () => {
  it('maps both mirrored 4×4 grids and swaps occupied or empty slots only during deployment', () => {
    for (const side of ['shu', 'wei'] as const) {
      const slots = Array.from({ length: 16 }, (_, i) => position(side, i))
      expect(new Set(slots.map((s) => s.x)).size).toBe(4)
      expect(new Set(slots.map((s) => s.z)).size).toBe(4)
      expect(new Set(slots.map((p) => JSON.stringify(p))).size).toBe(16)
    }
    const g = new GridBattle(),
      [a, b] = g.squads
    expect(g.swap(a.slot, b.slot)).toBe(true)
    expect([a.slot, b.slot]).toEqual([4, 12])
    expect(g.swap(a.slot, 7)).toBe(true)
    expect(a).toMatchObject(position('shu', 7))
    expect(g.swap(7, 16)).toBe(false)
    expect(g.swap(3, 0)).toBe(false)
    g.start()
    expect(g.swap(7, 0)).toBe(false)
  })
  it('sends cavalry down the open lane to the rear archer', () => {
    const g = battle(),
      c = g.squads[0],
      rear = g.squads[8],
      z = c.z
    expect(c.flank).toBe(true)
    for (let i = 0; i < 300; i++) {
      g.step()
      if (c.pose === 'Attack') break
    }
    expect(c.z).toBeCloseTo(z)
    expect(c.x).toBeGreaterThan(0)
    expect(
      g.events.some(
        (e) => e.kind === 'hit' && e.target === rear.id && e.source?.z === z,
      ),
    ).toBe(true)
    const blocked = new GridBattle()
    blocked.swap(12, 4)
    blocked.start()
    expect(blocked.squads[0].flank).toBe(false)
  })
  it('applies spear, shield and cavalry matchups', () => {
    expect(coefficient('spear', 'cavalry')).toBeGreaterThan(
      coefficient('shield', 'cavalry'),
    )
    expect(coefficient('archer', 'shield')).toBeLessThan(
      coefficient('spear', 'shield'),
    )
    expect(coefficient('cavalry', 'archer')).toBeGreaterThan(1)
  })
  it('limits fire, launches and persistent burns to the targeted area and side', () => {
    const g = battle(),
      victim = g.squads[6],
      p = { x: victim.x, z: victim.z }
    expect(g.cast('fire', p)).toBe(true)
    expect(victim.hp).toBe(850)
    expect(g.squads[8].hp).toBe(1000)
    expect(g.squads[1].hp).toBe(1000)
    expect(
      g.events
        .filter((e) => e.kind === 'launch')
        .reduce((n, e) => n + e.count!, 0),
    ).toBeGreaterThanOrEqual(12)
    expect(g.cast('fire', p)).toBe(false)
    for (const s of g.squads) s.stun = 360
    for (let i = 0; i < 300; i++) g.step()
    expect(victim.hp).toBe(670)
    expect(g.fires).toHaveLength(0)
  })
  it.each([0, 1])(
    'caps hero %i at 40 percent per struck formation and charges independently',
    (id) => {
      const g = battle()
      g.fill()
      expect(g.ultimate(id)).toBe(true)
      const foes = g.squads.filter((s) => s.side === 'wei')
      expect(foes.some((s) => s.hp === 600)).toBe(true)
      expect(foes.every((s) => s.hp === 600 || s.hp === 1000)).toBe(true)
      expect(g.squads[id].rage).toBe(0)
      expect(g.squads[1 - id].rage).toBe(100)
      if (id === 1) expect(foes.find((s) => s.hp === 600)?.stun).toBe(150)
      expect(g.ultimate(id)).toBe(false)
    },
  )
  it('grants nearby allies a temporary shield and haste', () => {
    const g = battle()
    g.cast('ward', g.squads[1])
    expect(g.squads[1]).toMatchObject({ buff: 300, shield: 240 })
    expect(g.squads[6].shield).toBe(0)
    g.step()
    expect(g.strategy).toBeGreaterThan(30)
  })
  it('draws Huang Zhong’s shot, sends it to the back line and damages on arrival', () => {
    const g = battle()
    g.fill()
    for (const s of g.squads) if (s.id !== HUANG_ZHONG) s.stun = 180
    expect(g.ultimate(HUANG_ZHONG)).toBe(true)
    const mark = g.squads[HUANG_ZHONG].aimedShot!
    const target = g.squads[mark.target]
    expect(target.arm).toBe('archer')
    for (let i = 0; i < POWER_DRAW_TICKS - 1; i++) g.step()
    expect(g.events).toEqual([])
    g.step()
    const shot = g.events.find((e) => e.kind === 'arrow')!
    expect(shot).toMatchObject({ actor: HUANG_ZHONG, target: target.id, powerful: true })
    expect(target.hp).toBe(1000)
    for (let i = 0; i < Math.round(shot.flight! / STEP) - 1; i++) g.step()
    expect(target.hp).toBe(1000)
    g.step()
    expect(target.hp).toBe(600)
    expect(g.events).toContainEqual(expect.objectContaining({ kind: 'arrowHit', target: target.id }))
  })
  it('replays a seeded battle to the same result', () => {
    function run(seed: number) {
      const g = new GridBattle(seed)
      g.start()
      for (let t = 0; t < 18000 && g.phase === 'battle'; t++) {
        if (t === 260) g.cast('fire', g.squads[6])
        g.step()
      }
      expect(g.phase).toBe('over')
      return [g.tick, g.winner, g.squads, g.events]
    }
    expect(run(61)).toEqual(run(61))
    expect(run(51)).not.toEqual(run(61))
  })
})
