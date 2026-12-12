import * as T from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { campGate, type Point, type Side } from '../core/threeLaneBattle'
import type { ArmyAssets } from './unitAssets'
import { bannerName, flagAt, type FlagCapture } from './campSignals'
import { CAMP_SCALE, addCamps, addTerrain, groundHeight, paintSky } from './terrain'

export function disposeTree(root: T.Object3D) {
  const materials = new Set<T.Material>(), geometries = new Set<T.BufferGeometry>(), textures = new Set<T.Texture>()
  root.traverse((object) => {
    if (object instanceof T.InstancedMesh) object.dispose()
    const mesh = object as T.Mesh
    if (mesh.geometry) geometries.add(mesh.geometry)
    if (mesh.customDepthMaterial) materials.add(mesh.customDepthMaterial)
    if (!mesh.material) return
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(material)
  })
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof T.Texture) textures.add(value)
    }
    material.dispose()
  }
  for (const geometry of geometries) geometry.dispose()
  for (const texture of textures) texture.dispose()
}

export function bannerMaterial(side: Side, surname?: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 192
  canvas.height = 238
  const c = canvas.getContext('2d')!
  const cloth = c.createLinearGradient(0, 0, 192, 238)
  cloth.addColorStop(0, side === 'shu' ? '#163c34' : '#632e27')
  cloth.addColorStop(0.53, side === 'shu' ? '#208871' : '#c43928')
  cloth.addColorStop(1, side === 'shu' ? '#24463b' : '#4d2723')
  c.save()
  c.beginPath()
  c.moveTo(0, 2)
  c.lineTo(192, 2)
  c.lineTo(177, 120)
  c.lineTo(192, 227)
  c.lineTo(147, 229)
  c.lineTo(105, 208)
  c.lineTo(49, 236)
  c.lineTo(0, 230)
  c.closePath()
  c.clip()
  c.fillStyle = cloth
  c.fillRect(0, 0, 192, 238)
  c.lineWidth = 5
  c.strokeStyle = '#cfaf76'
  c.strokeRect(10, 10, 169, 213)
  c.lineWidth = 1.5
  c.strokeRect(17, 17, 154, 200)
  c.fillStyle = '#241b2580'
  for (let y = 5; y < 238; y += 3) c.fillRect(0, y, 192, 1)
  const fontSize = surname ? (surname.length > 1 ? 78 : 143) : 105
  c.font = 'bold ' + fontSize + 'px "Kaiti SC", "Songti SC", "Noto Serif CJK SC", serif'
  c.textAlign = 'center'
  c.fillStyle = '#f1d9ab'
  c.fillText(surname ?? (side === 'shu' ? '蜀' : '魏'), 94, surname?.length === 1 ? 171 : 156)
  c.restore()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0x827464, alphaTest: 0.47, side: T.DoubleSide, roughness: 0.97 })
}

export class Banner {
  readonly root = new T.Group()
  private fabric: T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial>
  private pole: T.Mesh<T.CylinderGeometry, T.MeshStandardMaterial>
  private tip: T.Mesh<T.SphereGeometry, T.MeshStandardMaterial>

  constructor(
    cloth: T.MeshStandardMaterial, wood: T.MeshStandardMaterial, gilt: T.MeshStandardMaterial,
    private height: number, width: number, flagHeight: number, private phase: number,
  ) {
    this.pole = new T.Mesh(new T.CylinderGeometry(0.024, 0.042, height, 7), wood)
    this.pole.position.y = height / 2
    this.tip = new T.Mesh(new T.SphereGeometry(0.055, 8, 5), gilt)
    this.tip.position.y = height + 0.03
    this.fabric = new T.Mesh(new T.PlaneGeometry(width, flagHeight, 9, 8).translate(width / 2, height - flagHeight / 2 - 0.09, 0), cloth)
    this.root.add(this.pole, this.fabric, this.tip)
  }

  hoist(cloth: T.MeshStandardMaterial, raise: number) {
    this.fabric.material = cloth
    this.fabric.visible = raise > .04
    this.fabric.position.y = -(1 - raise) * this.height * .65
  }

  update(time: number) {
    const geometry = this.fabric.geometry
    const pos = geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      pos.setZ(i, x * .21 * Math.sin(time * 3.8 + this.phase - x * 5.2) + .034 * Math.cos(pos.getY(i) * 3 + time) * x)
    }
    pos.needsUpdate = true
    geometry.computeVertexNormals()
  }

  dispose() {
    this.pole.geometry.dispose()
    this.tip.geometry.dispose()
    this.fabric.geometry.dispose()
    this.root.removeFromParent()
  }
}

export class Stage {
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(34, 1, 0.2, 135)
  readonly renderer: T.WebGLRenderer
  private readonly composer: EffectComposer
  private readonly resize: ResizeObserver
  private readonly backdrop: T.Texture
  private readonly bannerCloth: Record<Side, T.MeshStandardMaterial>
  private readonly wind: { value: number }
  private readonly officerCloth = new Map<string, T.MeshStandardMaterial>()
  private shakeUntil = 0
  private readonly pole = new T.MeshStandardMaterial({ color: 0x84694a, roughness: 0.9 })
  private readonly tip = new T.MeshStandardMaterial({ color: 0xb4965f, metalness: 0.45, roughness: 0.53 })
  readonly mainStandards = new Map<Side, T.Vector3>()
  private readonly campBanners: { flag: Banner; side: Side }[] = []
  private readonly ray = new T.Raycaster()
  private readonly plane = new T.Plane(new T.Vector3(0, 1, 0), 0)
  private readonly sample = new T.Vector3()
  private readonly ndc = new T.Vector2()

  constructor(readonly host: HTMLElement, assets: Pick<ArmyAssets, 'terrain' | 'sky' | 'woodland'>,
    names?: { friendlyName: string; enemyName: string }) {
    this.bannerCloth = {
      shu: bannerMaterial('shu', bannerName(names?.friendlyName || '蜀')),
      wei: bannerMaterial('wei', bannerName(names?.enemyName || '魏')),
    }
    this.renderer = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.4))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.1
    this.renderer.domElement.setAttribute('aria-hidden', 'true')
    host.append(this.renderer.domElement)
    this.backdrop = paintSky(assets.sky)
    this.scene.background = this.backdrop
    this.scene.fog = new T.Fog(0xd8b68e, 55, 86)

    const sun = new T.DirectionalLight(0xffd29a, 3.75)
    sun.position.set(24, 16, -19)
    sun.castShadow = true
    // Palisades, trees and rocks are static. Moving formations use instanced contact shadows.
    sun.shadow.autoUpdate = false
    sun.shadow.needsUpdate = true
    sun.shadow.mapSize.set(1536, 1536)
    Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 20, bottom: -20, near: 0.4, far: 66 })
    sun.shadow.bias = -0.00018
    sun.shadow.normalBias = 0.027
    sun.shadow.radius = 2.4
    const fill = new T.DirectionalLight(0xffeee0, 0.81)
    fill.position.set(-7, 7, 12)
    this.scene.add(sun, fill, new T.HemisphereLight(0xc6ddff, 0x958476, 1.5))

    this.wind = addTerrain(this.scene, assets.terrain, assets.woodland)
    addCamps(this.scene)
    for (const side of ['shu', 'wei'] as const) {
      const sign = side === 'shu' ? -1 : 1
      for (const [along, across, height] of [[2.3, -3.38, 5.6], [2.35, 3.18, 4.45], [5.5, -2.95, 4.25]]) {
        const x = campGate(side).x + sign * along * CAMP_SCALE, z = across * CAMP_SCALE
        const flag = this.banner(side, height * CAMP_SCALE, height * .32 * CAMP_SCALE, height * .4 * CAMP_SCALE, x + z)
        flag.root.position.set(x, groundHeight(x, z), z)
        flag.root.rotation.y = -0.28 * sign
        if (!this.mainStandards.has(side)) {
          this.mainStandards.set(side, flag.root.position.clone().add(new T.Vector3(.72, height * CAMP_SCALE * .6, 0)))
        }
        this.scene.add(flag.root)
        this.campBanners.push({ flag, side })
      }
    }

    const buffer = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 2 })
    this.composer = new EffectComposer(this.renderer, buffer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(new UnrealBloomPass(new T.Vector2(1, 1), 0.34, 0.49, 1.07))
    this.composer.addPass(new OutputPass())
    this.resize = new ResizeObserver(() => this.fit())
    this.resize.observe(host)
    this.fit()
  }

  banner(side: Side, height: number, width: number, flagHeight: number, phase: number, surname?: string) {
    let cloth = this.bannerCloth[side]
    if (surname) {
      const key = side + surname
      cloth = this.officerCloth.get(key) ?? bannerMaterial(side, surname)
      this.officerCloth.set(key, cloth)
    }
    return new Banner(cloth, this.pole, this.tip, height, width, flagHeight, phase)
  }

  updateCampFlags(seconds: number, capture?: FlagCapture) {
    for (const { side, flag } of this.campBanners) {
      const state = flagAt(side, seconds, capture)
      flag.hoist(this.bannerCloth[state.side], state.raise)
    }
  }

  private fit() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1
    const aspect = this.camera.aspect = w / h
    const pitch = T.MathUtils.degToRad(39), yaw = -0.06
    const target = new T.Vector3(-0.22, 0.05, .72)
    const distance = Math.max(46.8, 92 / Math.max(aspect, 1.43))
    // Keep the haze behind the front lines on narrower screens as the
    // tactical camera moves back to keep both camps in the frame.
    const fog = this.scene.fog as T.Fog
    fog.near = distance + 3.3
    fog.far = distance + 34.3
    this.camera.zoom = Math.min(1, aspect / 1.43)
    this.backdrop.repeat.y = T.MathUtils.clamp(aspect / 1.15, 0.51, 1)
    this.backdrop.offset.y = 1 - this.backdrop.repeat.y
    this.camera.position.set(
      target.x + distance * Math.cos(pitch) * Math.sin(yaw),
      target.y + distance * Math.sin(pitch),
      target.z + distance * Math.cos(pitch) * Math.cos(yaw),
    )
    this.camera.lookAt(target)
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
    this.renderer.setSize(w, h)
    this.composer.setSize(w, h)
  }

  ground(clientX: number, clientY: number): Point | undefined {
    const rect = this.host.getBoundingClientRect()
    const x = (clientX - rect.left) / rect.width, y = (clientY - rect.top) / rect.height
    if (x < 0 || x > 1 || y < 0 || y > 1) return
    this.ray.setFromCamera(this.ndc.set(x * 2 - 1, 1 - y * 2), this.camera)
    this.plane.constant = 0
    if (!this.ray.ray.intersectPlane(this.plane, this.sample)) return
    for (let i = 0; i < 2; i++) {
      this.plane.constant = -groundHeight(this.sample.x, this.sample.z)
      this.ray.ray.intersectPlane(this.plane, this.sample)
    }
    return { x: this.sample.x, z: this.sample.z }
  }

  shake() {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.shakeUntil = performance.now() + 120
  }

  render(time: number) {
    this.wind.value = time
    for (const { flag } of this.campBanners) flag.update(time)
    const remaining = this.shakeUntil - performance.now()
    if (remaining > 0) {
      const { clientWidth: w, clientHeight: h } = this.host
      const fade = remaining / 120
      this.camera.setViewOffset(w, h, Math.sin(remaining * .17) * 2.4 * fade, Math.sin(remaining * .21) * 1.7 * fade, w, h)
    }
    this.composer.render()
    if (remaining > 0) this.camera.clearViewOffset()
  }

  dispose() {
    this.resize.disconnect()
    this.backdrop.dispose()
    disposeTree(this.scene)
    for (const cloth of Object.values(this.bannerCloth)) { cloth.map?.dispose(); cloth.dispose() }
    this.officerCloth.forEach((cloth) => { cloth.map?.dispose(); cloth.dispose() })
    this.composer.passes.forEach((pass) => pass.dispose())
    this.composer.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
