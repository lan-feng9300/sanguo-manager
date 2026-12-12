import * as T from 'three'
import { LANES, LANE_INFO, campGate, type Side } from '../core/threeLaneBattle'
import { SIDES } from '../core/battleEngineV3Rules'
import { CAMP_SCALE, groundHeight } from './terrain'
import { gatePressure, type FlagCapture } from './campSignals'

// Four watch fires share a smoke batch. Their intensity follows the strongest
// threat to that camp, while the moving arcs identify the actual approach lane.
export class CampBeacons {
  private readonly fires: { side: Side; light: T.Sprite; fire: T.Sprite; phase: number }[] = []
  private readonly smoke: T.InstancedMesh<T.PlaneGeometry, T.MeshBasicMaterial>
  private readonly puff = new T.Object3D()
  private readonly heat = { shu: 0, wei: 0 }
  private readonly arc = new T.RingGeometry(1.46, 1.59, 36, -1.15, 2.3).rotateX(-Math.PI / 2)
  private readonly lanes = LANES.map(() => new T.Mesh(this.arc, new T.MeshBasicMaterial({
    blending: T.AdditiveBlending, transparent: true, depthWrite: false,
  })))

  constructor(parent: T.Group, flames: T.Texture[], halo: T.Texture, plume: T.Texture) {
    this.smoke = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
      map: plume, color: 0x463933, opacity: .28, transparent: true, depthWrite: false,
    }), 24)
    this.smoke.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.smoke.frustumCulled = false
    parent.add(this.smoke, ...this.lanes)
    for (const side of SIDES) {
      const gate = campGate(side).x
      const x = gate - Math.sign(gate) * .64 * CAMP_SCALE
      for (const dir of [-1, 1]) {
        const z = dir * 2.62 * CAMP_SCALE
        const phase = this.fires.length * 2.14
        const fire = new T.Sprite(new T.SpriteMaterial({
          map: flames[this.fires.length % flames.length], depthWrite: false, color: new T.Color(1.95, 1.28, .78),
        }))
        fire.center.set(.5, .03)
        fire.position.set(x, groundHeight(x, z) + 1.78 * CAMP_SCALE, z)
        const light = new T.Sprite(new T.SpriteMaterial({
          map: halo, color: 0xff8328, blending: T.AdditiveBlending, depthWrite: false,
        }))
        light.position.copy(fire.position)
        parent.add(fire, light)
        this.fires.push({ side, light, fire, phase })
      }
    }
  }

  update(camera: T.Camera, time: number, dt: number, pressure?: readonly number[], capture?: FlagCapture) {
    let left = 0, right = 0
    for (const [i, lane] of LANES.entries()) {
      const score = pressure?.[i] ?? 0
      const alert = gatePressure(score)
      const arc = this.lanes[i]
      arc.visible = !!alert && !capture
      if (!arc.visible) continue
      const critical = alert === 'critical'
      const sign = Math.sign(score)
      const target = critical ? .88 : .48
      if (sign > 0) right = Math.max(right, target)
      else left = Math.max(left, target)
      const f = time * (critical ? 1.45 : .86) % 1
      const x = campGate(sign > 0 ? 'wei' : 'shu').x - 1.5 * sign, z = LANE_INFO[lane].z
      arc.position.set(x, groundHeight(x, z) + .15, z)
      arc.rotation.y = sign > 0 ? 0 : Math.PI
      arc.scale.setScalar(.68 + .64 * f)
      arc.material.color.setHex(sign > 0 ? 0xffd071 : 0xff5326)
      arc.material.opacity = Math.sin(Math.PI * f) * target
    }
    if (capture) {
      const burst = .55 + .65 * (1 - T.MathUtils.smoothstep(time - capture.time, .45, 1.95))
      if (capture.side === 'shu') right = burst
      else left = burst
    }
    this.heat.shu = T.MathUtils.damp(this.heat.shu, left, 5, dt)
    this.heat.wei = T.MathUtils.damp(this.heat.wei, right, 5, dt)
    this.smoke.count = 0
    for (const { light, fire, phase, side } of this.fires) {
      const heat = this.heat[side]
      const flicker = Math.sin(time * 15 + phase) * .13 + Math.sin(time * 8 - phase) * .16
      const h = (.64 + heat * 1.18) * (1 + flicker)
      fire.scale.set(.43 + heat * .85, h, 1)
      fire.material.rotation = -.15 + flicker
      light.scale.setScalar(1.28 + .85 * h)
      light.material.opacity = .44 + .18 * heat + .27 * flicker
      light.position.y = fire.position.y + h * .36
      for (let j = 0; j < 6; j++) {
        const age = (time * .32 + phase + j / 6) % 1
        const scale = (.85 + heat * 1.5) * Math.sin(Math.PI * age) * (.73 + age)
        this.puff.position.copy(fire.position)
        this.puff.position.x += age * (1.48 + heat) + .15 * Math.sin(age * 8 + phase)
        this.puff.position.y += .34 + age * (2.85 + heat * 2.25)
        this.puff.scale.set(scale * 1.4, scale, 1)
        this.puff.quaternion.copy(camera.quaternion)
        this.puff.rotateZ(age * 2 + phase)
        this.puff.updateMatrix()
        this.smoke.setMatrixAt(this.smoke.count++, this.puff.matrix)
      }
    }
    this.smoke.instanceMatrix.needsUpdate = true
  }

  reset() {
    this.heat.shu = this.heat.wei = 0
  }
}
