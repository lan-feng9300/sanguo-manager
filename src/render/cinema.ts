import { STEP, type Battle, type Frame, type Clip } from '../core/battle'

export const SHOT = {
  cut: 0.65,
  followEnd: 2.4,
  pullback: 0.46,
  hitstop: 0.08,
  slowSeconds: 0.45,
  slowRate: 0.45,
  zoom: 1.4,
}
export interface Shot {
  actor: number
  castTick: number
  elapsed: number
  hitAt?: number
  hitFrame?: number
}
export interface Lens {
  x: number
  y: number
  zoom: number
  intensity: number
  shake: number
  hitAge: number
}
const clamp = (x: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, x))
const smooth = (n: number) => {
  const t = clamp(n, 0, 1)
  return t * t * (3 - 2 * t)
}
export function lens(frame: Frame, shot: Shot): Lens {
  const power =
    smooth((shot.elapsed - SHOT.cut + 0.1) / 0.32) *
    (1 - smooth((shot.elapsed - SHOT.followEnd) / SHOT.pullback))
  const zoom = 1 + power * (SHOT.zoom - 1),
    hero = frame.units[shot.actor]
  const x = clamp(hero.x + (hero.ally ? 22 : -22), 450 / zoom, 900 - 450 / zoom)
  const y = clamp(hero.y - 21, 210 / zoom, 420 - 210 / zoom)
  const hitAge = shot.hitAt === undefined ? Infinity : shot.elapsed - shot.hitAt
  return {
    x,
    y,
    zoom,
    intensity: power,
    shake: hitAge < 0 ? 0 : Math.max(0, 1 - hitAge / 0.3),
    hitAge: Number.isFinite(hitAge) ? Math.max(0, hitAge) : 0,
  }
}
export function between(a: Frame, b: Frame, fraction: number) {
  const k = clamp(fraction, 0, 1),
    dt = (b.time - a.time) * k
  return {
    ...a,
    blend: k,
    time: a.time + dt,
    units: a.units.map((u, i) => ({
      ...u,
      x: u.x + (b.units[i].x - u.x) * k,
      y: u.y + (b.units[i].y - u.y) * k,
    })),
    effects: a.effects.map((e) => ({ ...e, life: Math.max(0, e.life - dt) })),
    fires: a.fires.map((f) => ({ ...f, age: f.age + dt })),
  }
}
export class Director {
  shot?: Shot
  bank = 0
  begin(actor: number, castTick: number) {
    this.shot = { actor, castTick, elapsed: 0 }
    this.bank = 0
  }
  get cutting() {
    return !!this.shot && this.shot.elapsed < SHOT.cut
  }
  // Split real time at both film cues and simulation ticks, even on a dropped RAF.
  advance(b: Battle, seconds: number, speed: number) {
    let left = seconds
    while (left > 1e-8 && b.phase !== 'won' && b.phase !== 'lost') {
      const s = this.shot,
        t = s?.elapsed ?? 0
      let rate = b.opening || b.phase === 'chase' || s ? 1 : speed,
        edge = Infinity
      if (s) {
        if (t < SHOT.cut) {
          rate = 0
          edge = SHOT.cut
        } else if (s.hitAt !== undefined && t < s.hitAt + SHOT.hitstop) {
          rate = 0
          edge = s.hitAt + SHOT.hitstop
        } else if (
          s.hitAt !== undefined &&
          t < s.hitAt + SHOT.hitstop + SHOT.slowSeconds
        ) {
          rate = SHOT.slowRate / (b.opening && b.phase === 'line' ? 0.35 : 1)
          edge = s.hitAt + SHOT.hitstop + SHOT.slowSeconds
        } else edge = SHOT.followEnd + SHOT.pullback
      }
      const dt = Math.min(
        left,
        edge - t,
        rate ? (STEP - this.bank) / rate : Infinity,
      )
      this.bank += dt * rate
      left -= dt
      if (s) s.elapsed += dt
      if (this.bank >= STEP - 1e-9) {
        this.bank = 0
        b.advance()
        if (
          s &&
          s.hitAt === undefined &&
          b.history
            .at(-1)!
            .impacts.some((e) => e.kind === 'hit' && e.castTick === s.castTick)
        ) {
          s.hitAt = s.elapsed
          s.hitFrame = b.tick
        }
      }
      if (s && s.elapsed >= SHOT.followEnd + SHOT.pullback - 1e-8)
        this.shot = undefined
    }
  }
  frame(b: Battle) {
    const last = b.history.at(-1)!
    if (!b.tick || this.cutting || this.shot?.hitFrame === b.tick) return last
    return between(b.history[b.tick - 1], last, this.bank / STEP)
  }
}
export function replay(clip: Clip, elapsed: number) {
  const time = elapsed % 4
  const hit = clip.highlight
    ? clip.frames.findIndex((f) =>
        f.impacts.some((e) => e.id === clip.highlight!.id),
      )
    : -1
  const holdEnd = 1 + SHOT.hitstop,
    slowEnd = holdEnd + SHOT.slowSeconds,
    slowFrames = (SHOT.slowSeconds * SHOT.slowRate) / STEP
  const end = clip.frames.length - 1
  const pos =
    hit < 0
      ? (time * end) / 4
      : time < 1
        ? hit * time
        : time < holdEnd
          ? hit
          : time < slowEnd
            ? hit + ((time - holdEnd) * SHOT.slowRate) / STEP
            : hit +
              slowFrames +
              ((end - hit - slowFrames) * (time - slowEnd)) / (4 - slowEnd)
  const idx = clamp(Math.floor(pos), 0, end),
    f = between(
      clip.frames[idx],
      clip.frames[Math.min(end, idx + 1)],
      pos - idx,
    )
  return {
    frame: f,
    camera:
      hit < 0
        ? undefined
        : lens(f, { actor: clip.actor, castTick: 0, elapsed: time, hitAt: 1 }),
  }
}
