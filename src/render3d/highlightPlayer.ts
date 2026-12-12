import { Vector3, MathUtils } from 'three'
import { BATTLE_STEP, campGate, ThreeLaneBattle, type Squad, type Stance } from '../core/threeLaneBattle'
import type { CareerClip } from '../core/highlights'
import { ArmyRenderer } from './armyRenderer'
import { BattleEffects } from './battleEffects'
import { Stage } from './stage'
import type { ArmyAssets } from './unitAssets'

// An isolated render model. Only poses and cues from the recording drive it.
// No campaign, controller, AI turns, commands or settlement participate in playback.
export class ReplayField extends ThreeLaneBattle {
  private readonly stances = new Map<string, Stance>()
  pressure?: number[]
  private index = 0
  constructor(readonly clip: CareerClip) {
    super(0, { starters: clip.officers.filter(o => o.side === 'shu').map(o => o.id), reserves: [], rules: 'manager' },
      {}, { officers: clip.officers, city: clip.city, friendlyName: clip.friendlyName, enemyName: clip.enemyName ?? '魏', morale: 100, advisor: { id: '', name: '', strategy: 0 } })
  }
  override get elapsed() { return this.tick * BATTLE_STEP }
  override get takingOrders() { return false }
  override order(s: Squad) { return this.stances.get(s.id) ?? 'push' }
  override step(): never { throw new Error('回放仅允许读取采样') }

  pose(tick: number) {
    const { samples } = this.clip
    this.tick = tick
    if (samples[this.index].tick > tick) this.index = 0
    while (samples[this.index + 1]?.tick <= tick) this.index++
    const first = samples[this.index], next = samples[this.index + 1] ?? first
    const f = MathUtils.clamp((tick - first.tick) / Math.max(1, next.tick - first.tick), 0, 1)
    this.pressure = first.progress
    this.zones.splice(0, this.zones.length, ...first.zones)
    this.squads.forEach((s, i) => {
      const a = first.poses[i], b = next.poses[i]
      const jump = Math.hypot(b[0] - a[0], b[1] - a[1]) > 4
      s.x = MathUtils.lerp(a[0], b[0], jump ? 0 : f)
      s.z = MathUtils.lerp(a[1], b[1], jump ? 0 : f)
      const angle = a[2] + Math.atan2(Math.sin(b[2] - a[2]), Math.cos(b[2] - a[2])) * f
      s.heading = { x: Math.cos(angle), z: Math.sin(angle) }
      s.troops = a[3]
      s.morale = a[4]
      s.state = a[5]
      s.moving = !!(a[6] & 1)
      s.fighting = !!(a[6] & 2)
      s.lane = a[7]
      this.stances.set(s.id, a[8])
      s.shieldUntil = a[9]
    })
  }
}

export class HighlightPlayer {
  private readonly field: ReplayField
  private readonly stage: Stage
  private readonly effects: BattleEffects
  private army: ArmyRenderer
  private readonly aim = new Vector3()
  private readonly desired = new Vector3()
  private readonly project = new Vector3()
  private zoom = 0
  private cue = 0
  private frame = 0
  private previous = 0
  private tick: number
  private readonly start: number
  private readonly end: number
  private nextLabel = 0
  private stopped = false

  constructor(host: HTMLElement, private assets: ArmyAssets, private clip: CareerClip,
    private labels: HTMLElement[], private changed: (tick: number, ended: boolean) => void,
    private failed: () => void) {
    this.field = new ReplayField(clip)
    this.start = this.tick = clip.samples[0].tick
    this.end = clip.samples.at(-1)!.tick
    this.stage = new Stage(host, assets, this.field)
    try {
      this.army = new ArmyRenderer(this.stage, this.field, assets)
      this.effects = new BattleEffects(this.stage)
      this.play()
    } catch (error) {
      this.stage.dispose()
      throw error
    }
  }

  private follow(dt: number) {
    const actor = this.field.unit(this.clip.actor)!
    const a = this.army.center(actor.id)
    const b = this.clip.target ? this.army.center(this.clip.target) : undefined
    const focus = a ?? b
    // Hold the captured camp even after the lead squad moves on in pursuit.
    // The camera eases toward the gate just before the recorded crossing.
    const flag = this.clip.title === '破营夺旗'
    const pan = flag ? MathUtils.smoothstep((this.tick - this.clip.tick) * BATTLE_STEP, -1.6, .92) : 0
    const sign = actor.side === 'shu' ? 1 : -1
    if (focus) {
      this.desired.copy(focus)
      if (a && b) this.desired.lerp(b, 0.46)
      this.desired.y = 0.7
    }
    if (flag) {
      const gate = campGate(sign > 0 ? 'wei' : 'shu')
      const blend = focus ? .23 + .69 * pan : 1
      this.desired.x = MathUtils.lerp(this.desired.x, gate.x + sign * .9, blend)
      this.desired.z = MathUtils.lerp(this.desired.z, gate.z, blend)
      this.desired.y = 1.22 + pan * .32
    }
    const distance = MathUtils.clamp(15 + (a && b ? a.distanceTo(b) * 0.95 : 1), 16, 36)
    const smooth = this.zoom ? 1 - Math.exp(-dt * 6) : 1
    this.zoom = MathUtils.lerp(this.zoom, distance, smooth)
    this.aim.lerp(this.desired, smooth)
    const { camera } = this.stage
    const yaw = flag ? sign * (.21 + pan * .19) : .13
    const pitch = flag ? .56 - pan * .09 : .64
    const radius = this.zoom * Math.cos(pitch)
    camera.position.set(this.aim.x - radius * Math.sin(yaw), this.aim.y + this.zoom * Math.sin(pitch),
      this.aim.z + radius * Math.cos(yaw))
    camera.lookAt(this.aim)
    camera.updateMatrixWorld()
    const positions = [a, b].map(at => {
      if (!at) return
      this.project.copy(at)
      this.project.y += 3.35
      this.project.project(camera)
      return { x: 50 + 50 * this.project.x, y: 50 - 50 * this.project.y }
    })
    const [p, q] = positions
    if (p && q && Math.abs(p.x - q.x) < 15 && Math.abs(p.y - q.y) < 10) q.y = p.y + 10
    this.labels.forEach((el, i) => {
      const pos = positions[i]
      el.hidden = !pos || pos.x < 0 || pos.x > 100 || pos.y > 100
      if (!pos) return
      el.style.left = MathUtils.clamp(pos.x, 7, 93) + '%'
      el.style.top = MathUtils.clamp(pos.y, 8, 90) + '%'
    })
  }

  private draw = (now: number) => {
    if (this.stopped) return
    try {
      const dt = this.previous ? Math.min(0.15, (now - this.previous) / 1000) : 0
      this.previous = now
      this.tick = Math.min(this.end, this.tick + dt / BATTLE_STEP)
      this.field.pose(this.tick)
      const cues = this.clip.cues
      while (this.cue < cues.length && cues[this.cue].tick <= this.tick) {
        const event = cues[this.cue++].event
        this.army.event(event, this.field)
        this.effects.event(event, 1, this.field)
      }
      this.army.update(this.field, dt, this.field.elapsed)
      this.follow(dt)
      this.effects.update(this.field, dt, 0, this.field.pressure)
      this.stage.render(this.field.elapsed)
      const ended = this.tick >= this.end
      if (now >= this.nextLabel || ended) {
        this.changed(this.tick, ended)
        this.nextLabel = now + 60
      }
      if (!ended) this.frame = requestAnimationFrame(this.draw)
    } catch {
      this.pause()
      this.failed()
    }
  }

  play() {
    cancelAnimationFrame(this.frame)
    this.previous = this.nextLabel = 0
    this.stopped = false
    this.frame = requestAnimationFrame(this.draw)
  }

  pause() {
    this.stopped = true
    cancelAnimationFrame(this.frame)
  }

  replay() {
    this.effects.reset()
    this.army.dispose()
    this.army = new ArmyRenderer(this.stage, this.field, this.assets)
    this.cue = this.zoom = 0
    this.tick = this.start
    this.play()
  }

  dispose() {
    this.pause()
    this.army.dispose()
    this.effects.dispose()
    this.stage.dispose()
  }
}
