import * as T from 'three'
import { Banner, bannerMaterial, disposeTree } from './stage'
import { Figures, horse, soldier } from './drillFigures'
import { trackPose, type Drill } from './drillMotion'

type Frame = (time: number) => void
type Lead = { root: T.Object3D; height: number }
const wood = 0x794529, brass = 0xd49a47, scarlet = 0xa82e1c
const sin = Math.sin, cos = Math.cos

function furnishings(f: Figures) {
  const p = f.part.bind(f)
  for (const s of [-1, 1]) {
    for (const z of [-6, -3, 0, 3, 6]) {
      p(f.root, 'tube', wood, 0, .48, z, .08, .96, .08)
      p(f.root, 'ball', brass, 0, 1, z, .138, .138, .138)
      if (z < 6) {
        for (let k = 0; k < 10; k++) {
          const h = (k - 4.5) * .097
          if (s === 1) p(f.root, 'box', 0x8a5731, 0, .58 + h * h, z + (k + .5) * .3, .03, .03, .32, -.64 * h)
          if (k % 2) p(f.root, 'cone', scarlet, 0, .46 + h * h, z + (k + .5) * .3, .035, .26, .184, Math.PI)
        }
      }
    }
    // Low railing and lacquered drum at the near edge of the viewing stand.
    for (const x of [1.45, 4.42, 7.38]) {
      p(f.root, 'box', wood, s * x, .54, 6, .193, 1.08, .21)
      p(f.root, 'box', brass, s * x, 1.11, 6, .205, .12, .222)
    }
    for (const h of [.4, .94]) p(f.root, 'box', wood, s * 5.15, h, 6, 7.5, .13, .15)
    const drum = f.joint(f.root, s * 7.92, 1.12, 5.76)
    drum.rotation.set(1.296, -s * .65, 0, 'YXZ')
    p(drum, 'tube', scarlet, 0, 0, 0, 1.29, .84, 1.29)
    for (const y of [-.43, .43]) {
      p(drum, 'tube', 0xe2bd81, 0, y, 0, 1.33, .041, 1.33)
      p(drum, 'tube', wood, 0, y * .887, 0, 1.35, .068, 1.35)
    }
    for (let j = 0; j < 20; j++) p(drum, 'ball', brass, .592 * sin(j * .314), .463, .592 * cos(j * .314), .062, .045, .062)
  }
}

function exercise(f: Figures, drill: Drill, base: number, frames: Frame[]): Lead {
  const mode = drill.exercise
  const mounted = mode === 'mobility', circuit = mounted || mode === 'endurance'
  const archer = !!drill.archer && mode === 'siege'
  const p = f.part.bind(f)
  const count = mounted ? 5 : mode === 'recovery' ? 1 : mode === 'endurance' ? 9 : 13
  const arena = f.joint(f.root, base)
  if (mode === 'recovery') {
    for (const s of [-1, 1]) {
      for (const z of [-1.8, 1.8]) p(arena, 'tube', wood, s * 2.17, 1.18, z, .112, 2.36, .112)
      p(arena, 'box', 0xead0a6, s * 1.21, 2.94, 0, 2.75, .103, 4.64).rotation.z = -s * .451
      p(arena, 'box', 0xcbb28c, s * 2.207, 1.1, 0, .05, 2.2, 3.63)
    }
    p(arena, 'box', 0xb99870, 0, 1.14, -1.83, 4.43, 2.28, .07)
    p(arena, 'box', wood, 0, .26, .8, 2.65, .5, 1.04)
    p(arena, 'box', 0xe4d2ae, 0, .533, .8, 2.67, .085, 1.05)
    p(arena, 'tube', wood, 1.56, .314, 1.71, .604, .632, .604)
    p(arena, 'ball', 0x567e79, 1.56, .82, 1.71, .294, .41, .294)
    const healer = f.joint(arena, 1, 0, 1.7)
    healer.rotation.y = -2.2
    const motion = soldier(f, healer, 'composure', false)
    frames.push(t => motion(t, Math.sin(t) * .12, 0))
  }
  if (circuit) {
    for (const x of [-2.4, 2.4]) {
      p(arena, 'tube', wood, x, .68, 0, .065, 1.36, .065)
      p(arena, 'tube', brass, x, .107, 0, .394, .22, .394)
      const cloth = p(arena, 'cone', scarlet, x + .277, 1.184, 0, .398, .6, .086)
      cloth.rotation.z = -Math.PI / 2
      frames.push(t => { cloth.rotation.y = .26 * sin(4 * t + x) })
    }
  }
  if (archer) {
    for (const z of [-2, 0, 2]) {
      const target = f.joint(arena, 3.5, 0, z)
      target.rotation.y = -.94
      p(target, 'tube', wood, 0, .6, 0, .11, 1.2, .11)
      for (let n = 0; n < 4; n++) {
        const size = 1.16 - n * .307
        p(target, 'tube', n % 2 ? scarlet : 0xedd3a1, 0, 1.36, n * .025, size, .064, size, Math.PI / 2)
      }
    }
  }
  const lead = f.joint(arena)
  for (let i = 0; i < count; i++) {
    const unit = i ? f.joint(arena) : lead
    const leader = !i && !!drill.name
    const step = soldier(f, unit, mode, leader, drill.name, archer)
    const trot = mounted && horse(f, unit, leader, i)
    unit.scale.setScalar(leader ? 1.08 : mounted ? .867 : .929)
    const col = (i - 1) % 4 - 1.5, row = Math.floor((i - 1) / 4)
    frames.push(t => {
      const cycle = t * 2.41 + (base > 0 ? 0 : 1.4) - i * .027
      if (circuit) {
        const pos = trackPose(t, mounted, i)
        unit.position.set(pos.x, 0, pos.z)
        unit.rotation.y = pos.yaw
        const u = t * pos.speed * (mounted ? 3 : 5.8) + i * 3.14
        if (trot) trot(u)
        step(u, cycle, 1)
      } else if (mode === 'recovery') {
        unit.position.set(0, .057, 1.195)
        unit.rotation.y = .457
        step(t, t * 1.86, 0)
      } else if (archer) {
        unit.position.set(i ? -2.89 + row * 1.37 : 1.02, 0, i ? col * 1.42 : 1.5)
        unit.rotation.y = 1.39
        step(t, cycle, 0)
      } else {
        const rush = mode === 'siege', pace = t * 1.4 - i * .012
        const spread = mode === 'protection' ? 1.53 - .42 * sin(cycle) : 1.61
        const dz = rush ? 1.23 * sin(pace) : 0
        unit.position.set(i ? col * spread : -.43, 0, (i ? .28 - row * 1.5 : 2.04) + dz)
        unit.rotation.y = (base > 0 ? -.325 : .325) + (rush ? .52 * cos(pace) : 0)
        step(7 * sin(pace), cycle, rush ? Math.abs(cos(pace)) : 0)
      }
    })
  }
  return { root: lead, height: mounted ? 3.04 : mode === 'recovery' ? 1.91 : 2.36 }
}

function dust() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const ctx = c.getContext('2d')!
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, '#ffe4bbbf')
  gradient.addColorStop(1, '#ffdaa000')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
    map, transparent: true, opacity: .41, depthWrite: false,
  }), 100)
}

export class DrillYard {
  private renderer = new T.WebGLRenderer({ alpha: true, antialias: true })
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(29, 2.3, .5, 80)
  private actors = new Figures()
  private banners: Banner[] = []
  private frames: Frame[] = []
  private leads: Lead[] = []
  private dust = dust()
  private resize: ResizeObserver
  private frame = 0
  private last = 0
  private t = .4
  private zoom = 1
  private offset = new T.Vector2(.5, .5)
  private point = new T.Vector3()
  private mote = new T.Object3D()
  private drills: Drill[] = []
  focus: number | null = null
  hidden = false
  paused = false

  constructor(private host: HTMLElement, private labels: HTMLElement[]) {
    const { scene, renderer, camera } = this
    renderer.setPixelRatio(Math.min(1.5, devicePixelRatio))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.domElement.setAttribute('aria-hidden', 'true')
    host.appendChild(renderer.domElement)
    const light = new T.DirectionalLight(0xffe1af, 2.46)
    light.position.set(-10, 14, -7)
    light.castShadow = true
    light.shadow.mapSize.set(1536, 1024)
    Object.assign(light.shadow.camera, { left: -14, right: 14, top: 13, bottom: -13, near: .1, far: 44 })
    light.shadow.camera.updateProjectionMatrix()
    light.shadow.bias = -.0004
    const floor = new T.Mesh(new T.PlaneGeometry(40, 32), new T.ShadowMaterial({ color: 0x351d15, opacity: .43 }))
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    this.dust.frustumCulled = false
    scene.add(floor, light, new T.HemisphereLight(0xfff5e2, 0xf1b98d, 1.79), this.dust)
    camera.position.set(0, 6.8, 19)
    camera.lookAt(0, 1.38, 0)
    camera.updateMatrixWorld()
    this.resize = new ResizeObserver(() => this.size())
    this.resize.observe(host)
    this.size()
  }

  private size() {
    const w = this.host.clientWidth, h = this.host.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = Math.max(2.1, w / h)
    this.camera.updateProjectionMatrix()
  }

  setDrills(drills: Drill[]) {
    if (JSON.stringify(this.drills) === JSON.stringify(drills)) return
    this.drills = drills
    this.frames = []
    this.actors.dispose()
    this.actors = new Figures()
    for (const b of this.banners) {
      disposeTree(b.root)
      b.dispose()
    }
    this.banners = []
    furnishings(this.actors)
    this.leads = drills.map((d, i) => {
      const x = i ? 4.95 : -4.95
      const flag = new Banner(bannerMaterial('shu', d.name?.[0]), new T.MeshStandardMaterial({ color: wood }),
        new T.MeshStandardMaterial({ color: brass }), 4.09, 1.09, 1.47, x)
      flag.root.position.set(x + (i ? 3.57 : -4.17), 0, -3.93)
      this.scene.add(flag.root)
      this.banners.push(flag)
      return exercise(this.actors, d, x, this.frames)
    })
    for (let j = 0; j < 8; j++) {
      const unit = this.actors.joint(this.actors.root)
      unit.scale.setScalar(.79)
      const march = soldier(this.actors, unit, 'endurance', false)
      this.frames.push(t => {
        const a = t * .118 + (j >= 4 ? 3.14 : 0) - .098 * (j % 4)
        unit.position.set(13 * sin(a), 0, -10 + 1.3 * cos(a))
        unit.rotation.y = Math.atan2(13 * cos(a), -1.3 * sin(a))
        march(t * 7 - j, t, .6)
      })
    }
    this.actors.bake(this.scene)
    if (!this.frame) this.frame = requestAnimationFrame(this.animate)
  }

  private animate = (now: number) => {
    this.frame = requestAnimationFrame(this.animate)
    if (this.hidden || document.hidden || now - this.last < 31) return
    const dt = Math.min(.08, (now - this.last) / 1000)
    this.last = now
    if (!this.paused) this.t += dt
    for (const fn of this.frames) fn(this.t)
    for (const flag of this.banners) flag.update(this.t)
    this.actors.sync()
    const { camera, point, offset } = this
    const active = this.focus === null ? undefined : this.leads[this.focus]
    camera.clearViewOffset()
    const blend = 1 - Math.exp(-dt * 5)
    this.zoom += ((active ? 1.75 : 1) - this.zoom) * blend
    const range = .5 / this.zoom
    if (active) active.root.getWorldPosition(point).addScaledVector(T.Object3D.DEFAULT_UP, active.height * .49).project(camera)
    const clamp = (n: number) => T.MathUtils.clamp(n, range, 1 - range)
    offset.x += ((active ? clamp(.5 + point.x * .5) : .5) - offset.x) * blend
    offset.y += ((active ? clamp(.5 - point.y * .5) : .5) - offset.y) * blend
    const left = clamp(offset.x) - range, top = clamp(offset.y) - range
    const aspect = Math.max(2.1, this.host.clientWidth / Math.max(this.host.clientHeight, 1))
    camera.setViewOffset(aspect, 1, left * aspect, top, 2 * range * aspect, 2 * range)
    this.host.style.backgroundSize = (100 * this.zoom) + '% ' + (100 * this.zoom) + '%'
    this.host.style.backgroundPosition = (-left * this.zoom * this.host.clientWidth) + 'px ' + (-top * this.zoom * this.host.clientHeight) + 'px'
    this.dust.count = 0
    this.leads.forEach((lead, i) => {
      const el = this.labels[i]
      lead.root.getWorldPosition(point).addScaledVector(T.Object3D.DEFAULT_UP, lead.height).project(camera)
      el.style.left = T.MathUtils.clamp(50 + point.x * 50, 11, 89) + '%'
      el.style.top = T.MathUtils.clamp(50 - point.y * 50, 14, 88) + '%'
      const drill = this.drills[i].exercise
      if (drill !== 'mobility' && drill !== 'endurance') return
      for (let j = 0; j < 48; j++) {
        const age = (j % 12 + (this.t * 12) % 1) / 12
        const pos = trackPose(this.t - age * .71, drill === 'mobility', Math.floor(j / 12))
        this.mote.position.set(pos.x + (i ? 4.95 : -4.95) + .13 * sin(j), .12 + age * .25, pos.z)
        this.mote.quaternion.copy(camera.quaternion)
        this.mote.scale.setScalar(.82 * sin(age * Math.PI))
        this.mote.updateMatrix()
        this.dust.setMatrixAt(this.dust.count++, this.mote.matrix)
      }
    })
    this.dust.instanceMatrix.needsUpdate = true
    this.renderer.render(this.scene, camera)
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.resize.disconnect()
    this.actors.dispose()
    this.dust.dispose()
    this.scene.traverse(o => { if (o instanceof T.DirectionalLight) o.shadow.dispose() })
    disposeTree(this.scene)
    this.renderer.domElement.remove()
    this.renderer.dispose()
  }
}
