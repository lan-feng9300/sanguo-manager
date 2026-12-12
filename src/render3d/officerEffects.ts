import * as T from 'three'
import { officerTier, onField, type Point, type SignatureEvent, type ThreeLaneBattle } from '../core/threeLaneBattle'
import { type Stage } from './stage'
import { groundHeight } from './terrain'

type Animation = { life: number; update: (age: number) => void; dispose: () => void }
type Shield = { mesh: T.Mesh<T.SphereGeometry, T.ShaderMaterial>; troops: number }
const tau = 2 * Math.PI
const clamp = (n: number) => T.MathUtils.clamp(n, 0, 1)

function painting(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

function seal(capture: boolean) {
  return painting(256, 256, (c) => {
    c.translate(128, 128)
    c.strokeStyle = capture ? '#ffc56a' : '#ddcfa4'
    c.lineWidth = capture ? 4 : 2
    for (const radius of [83, 98, 105]) {
      c.beginPath()
      c.arc(0, 0, radius, 0, tau)
      c.stroke()
    }
    for (let i = 0; i < 8; i++) {
      c.save()
      c.rotate((i * Math.PI) / 4)
      c.fillStyle = capture ? '#fff0b2' : '#ddd7ac'
      c.fillRect(-8, -104, 16, 5)
      c.fillRect(-4, -89, 8, 3)
      if (capture && i % 2 === 0) {
        for (const y of [-75, -59, -43]) {
          c.beginPath()
          c.ellipse(0, y, 6, 11, 0.3, 0, tau)
          c.stroke()
        }
      }
      c.restore()
    }
  })
}

function dragonBrush() {
  return painting(640, 160, (c) => {
    // A single ink stroke forms the spine, with a tapering belly, scales and a horned head.
    const body = new Path2D()
    body.moveTo(3, 112)
    body.bezierCurveTo(140, 138, 182, 20, 316, 58)
    body.bezierCurveTo(402, 88, 430, 88, 508, 54)
    body.lineTo(546, 43)
    body.lineTo(572, 49)
    body.lineTo(626, 67)
    body.lineTo(597, 80)
    body.lineTo(563, 74)
    body.lineTo(587, 86)
    body.lineTo(563, 90)
    body.lineTo(534, 76)
    body.bezierCurveTo(448, 75, 431, 130, 316, 82)
    body.bezierCurveTo(202, 20, 164, 125, 3, 112)
    const ink = c.createLinearGradient(0, 115, 0, 40)
    ink.addColorStop(0, '#446e6a')
    ink.addColorStop(0.45, '#94cfc6')
    ink.addColorStop(1, '#fbffed')
    c.fillStyle = ink
    c.fill(body)
    c.lineWidth = 2
    c.strokeStyle = '#edf8d9'
    c.stroke(body)
    c.strokeStyle = '#dcf3d6'
    c.lineCap = 'round'
    for (const [x, y] of [
      [542, 49],
      [558, 46],
    ]) {
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x - 12, 22, x - 48, 12)
      c.moveTo(x - 20, 28)
      c.lineTo(x - 27, 8)
      c.lineWidth = 3
      c.stroke()
    }
    c.fillStyle = '#223e3c'
    c.beginPath()
    c.moveTo(558, 55)
    c.lineTo(582, 59)
    c.lineTo(568, 63)
    c.fill()
    c.fillStyle = '#fff3ba'
    c.fillRect(572, 57, 5, 4)
    for (let i = 0; i < 4; i++) {
      c.beginPath()
      c.moveTo(577, 70 + i * 2)
      c.bezierCurveTo(605, 95 + i * 3, 626, 44 + i * 9, 639, 47 + i * 12)
      c.lineWidth = 1.6
      c.stroke()
    }
    for (let i = 0; i < 26; i++) {
      const x = 140 + i * 14,
        y = 68 - 23 * Math.sin((x - 160) / 53)
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x - 7, y - 4, x - 12, y - 15 - (i % 3) * 2)
      c.lineWidth = 1.8
      c.stroke()
    }
    for (let i = 0; i < 5; i++) {
      c.beginPath()
      c.moveTo(8 + i * 14, 123 + i * 3)
      c.bezierCurveTo(128, 133 - i * 3, 188, 48 - i * 3, 292, 57 + i * 2)
      c.lineWidth = 1 + i * 0.35
      c.strokeStyle = 'rgba(210,245,222,' + (0.62 - i * 0.075) + ')'
      c.stroke()
    }
  })
}

function trigrams() {
  return painting(512, 128, (c) => {
    c.fillStyle = 'white'
    c.fillRect(0, 119, 512, 2)
    c.fillRect(0, 111, 512, 1)
    c.fillRect(0, 29, 512, 1)
    for (let i = 0; i < 8; i++) {
      const x = i * 64 + 32
      for (let bar = 0; bar < 3; bar++) {
        const y = 82 + bar * 7
        if (i & (1 << bar)) c.fillRect(x - 12, y, 24, 3)
        else {
          c.fillRect(x - 12, y, 9, 3)
          c.fillRect(x + 3, y, 9, 3)
        }
      }
      c.fillRect(x - 31, 20, 1, 91)
    }
  })
}

function floorAt(at: Point, offset = 0.16) {
  return new T.Vector3(at.x, groundHeight(at.x, at.z) + offset, at.z)
}

function sweepGeometry() {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  for (let i = 0; i <= 36; i++) {
    const t = i / 36,
      angle = (t - 0.5) * 2.55,
      thickness = Math.sin(t * Math.PI) ** 0.78
    for (const [radius, height, color] of [
      [2.9 - 0.64 * thickness, 0.52, 0x147962],
      [2.89 - 0.12 * thickness, 0.64, 0x71f0c5],
      [2.9, 0.69, 0xe4ffe2],
    ]) {
      positions.push(radius * Math.cos(angle), height + 0.48 * t, radius * Math.sin(angle))
      const tint = new T.Color(color)
      colors.push(tint.r, tint.g, tint.b)
    }
    if (i < 36)
      for (let k = 0; k < 2; k++) {
        const n = i * 3 + k
        indices.push(n, n + 1, n + 3, n + 1, n + 4, n + 3)
      }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  return geometry
}

export class OfficerEffects {
  private readonly bases = new Map<string, T.Mesh>()
  private readonly shields = new Map<string, Shield>()
  private readonly dial = seal(false)
  private readonly lock = seal(true)
  private readonly dragon = dragonBrush()
  private readonly trigram = trigrams()
  private readonly disk = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  private readonly ring = new T.RingGeometry(0.94, 1, 76).rotateX(-Math.PI / 2)
  private readonly dome = new T.SphereGeometry(1.72, 36, 18, 0, tau, 0, Math.PI / 2)
  private readonly blade = sweepGeometry()
  private readonly bronze = new T.MeshBasicMaterial({
    map: this.dial,
    color: 0xbc9154,
    transparent: true,
    opacity: 0.39,
    depthWrite: false,
  })
  private readonly flare = painting(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#ffead4db')
    g.addColorStop(0.36, '#ffefe5a3')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
  private readonly column = painting(24, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128)
    g.addColorStop(0, '#ffe29600')
    g.addColorStop(0.65, '#ffd27363')
    g.addColorStop(1, '#fff0b6e0')
    c.fillStyle = g
    c.fillRect(0, 0, 24, 128)
  })
  private readonly jade = new T.MeshBasicMaterial({
    map: this.flare, color: 0x6ac5b4, transparent: true, opacity: 0.25, depthWrite: false,
  })
  private readonly pillar = new T.CylinderGeometry(0.34, 0.48, 1.8, 14, 1, true).translate(0, 0.9, 0)
  constructor(
    private root: T.Group,
    private stage: Stage,
    private add: (animation: Animation) => void,
    private glint: T.Texture,
  ) {}

  private mesh(
    geometry: T.BufferGeometry,
    material: T.MeshBasicMaterial,
    at: Point,
    life: number,
    draw: (mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>, t: number) => void,
  ) {
    const mesh = new T.Mesh(geometry, material)
    mesh.position.copy(floorAt(at))
    this.root.add(mesh)
    draw(mesh, 0)
    this.add({
      life,
      update: (t) => draw(mesh, t),
      dispose: () => {
        mesh.removeFromParent()
        material.dispose()
      },
    })
  }

  private wave(at: Point, radius: number, color: number, life: number, delay = 0) {
    const mat = new T.MeshBasicMaterial({
      color,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
    })
    this.mesh(this.ring, mat, at, life + delay, (m, t) => {
      const u = clamp((t - delay) / life)
      const r = 0.32 + (radius - 0.32) * (1 - (1 - u) ** 2)
      m.scale.set(r, 1, r)
      mat.opacity = t < delay ? 0 : (1 - u) ** 0.65 * 0.93
    })
  }

  private flash(at: Point, radius: number, color: number, life: number) {
    const mat = new T.MeshBasicMaterial({
      map: this.flare,
      color,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    this.mesh(this.disk, mat, at, life, (m, t) => {
      const u = t / life
      m.scale.setScalar(radius * (0.72 + u * 0.55))
      mat.opacity = (1 - u) ** 2 * 0.76
    })
  }

  private star(color: number) {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: this.glint,
        color,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }),
    )
    this.root.add(sprite)
    return sprite
  }

  private roar(e: SignatureEvent, game: ThreeLaneBattle) {
    this.flash(e.at, 8.9, 0xab2622, 0.52)
    this.wave(e.at, 4.5, 0xef4c39, 0.69)
    this.wave(e.at, 4.5, 0xf88852, 0.7, 0.15)
    this.stage.shake()
    for (const target of e.targets) {
      const stars = [this.star(0xffd36b), this.star(0xfff5c2), this.star(0xffdc87)]
      this.add({
        life: 0.86,
        update: (t) => {
          const at = game.unit(target.id) ?? target.at
          stars.forEach((s, i) => {
            const a = t * 7 + (i * tau) / 3
            s.position.set(
              at.x + Math.cos(a) * 0.48,
              groundHeight(at.x, at.z) + 1.45 + Math.sin(a) * 0.14,
              at.z + Math.sin(a) * 0.35,
            )
            s.scale.setScalar(0.38)
            s.material.opacity = clamp((0.86 - t) * 6)
          })
        },
        dispose: () =>
          stars.forEach((s) => {
            s.removeFromParent()
            s.material.dispose()
          }),
      })
    }
  }

  private pierce(e: SignatureEvent, identity: string) {
    const target = e.targets[0]?.at ?? e.at
    const silverDragon = identity === 'zhao-yun'
    const length = silverDragon ? 7.8 : 6
    const thickness = silverDragon ? 1.45 : 1.08
    const fade = silverDragon ? 0.7 : 0.42
    const life = 0.4 + fade
    const dir = e.heading
    const start = { x: target.x - dir.x * length * 0.62, z: target.z - dir.z * length * 0.62 }
    const warm = identity === 'ma-chao'
    const pos: number[] = [],
      uv: number[] = [],
      indices: number[] = []
    const points: T.Vector3[] = []
    for (let i = 0; i <= 32; i++) {
      const u = i / 32,
        bend = Math.sin(u * Math.PI) * (silverDragon ? 0.85 : 0.55)
      const x = start.x + dir.x * u * length - dir.z * bend,
        z = start.z + dir.z * u * length + dir.x * bend
      const p = floorAt({ x, z }, 1.03 + 0.45 * Math.sin(u * Math.PI))
      points.push(p)
      for (const edge of [-1, 1]) {
        pos.push(p.x, p.y + edge * thickness, p.z - edge * 0.25)
        uv.push(u, (edge + 1) / 2)
      }
      if (i < 32) {
        const n = i * 2
        indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2)
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geometry.setIndex(indices)
    const mat = new T.MeshBasicMaterial({
      map: this.dragon,
      color: warm ? 0xffdd95 : silverDragon ? 0xdffff8 : 0xc7fff3,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
    })
    const trail = new T.Mesh(geometry, mat)
    this.root.add(trail)
    const sparks = Array.from({ length: 8 }, (_, i) => {
      const p = this.star(i % 3 ? 0xedfffe : 0xffdf9d)
      p.position.copy(points[5 + i * 3])
      return p
    })
    this.add({
      life,
      update: (t) => {
        geometry.setDrawRange(0, Math.ceil(clamp(t / 0.21) * 32) * 6)
        mat.opacity = clamp((life - t) / fade)
        sparks.forEach((s, i) => {
          const u = clamp((t - 0.025 * i) / 0.52),
            p = points[5 + i * 3]
          s.position.y = p.y + u * (1.1 - 0.45 * u)
          s.scale.set(0.19 + 0.34 * (1 - u), 0.14 + 0.48 * (1 - u), 1)
          s.material.opacity = Math.sin(Math.PI * u)
        })
      },
      dispose: () => {
        trail.removeFromParent()
        geometry.dispose()
        mat.dispose()
        sparks.forEach((s) => {
          s.removeFromParent()
          s.material.dispose()
        })
      },
    })
    if (e.damage) this.critical(target, e.damage)
  }

  private critical(at: Point, damage: number) {
    const map = painting(288, 80, (c) => {
      c.font = 'bold italic 49px "Kaiti SC","Songti SC",serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.lineWidth = 5
      c.strokeStyle = '#40291c'
      c.strokeText('暴击 ' + damage, 144, 43)
      c.fillStyle = '#ffe8ad'
      c.fillText('暴击 ' + damage, 144, 43)
    })
    const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }))
    const start = floorAt(at, 1.2)
    this.root.add(s)
    this.add({
      life: 0.76,
      update: (t) => {
        s.position.copy(start)
        s.position.x += 0.65 + t * 0.4
        s.position.y += t * 1.75
        s.scale.set(2.8, 0.78, 1)
        s.material.opacity = clamp((0.76 - t) * 5)
      },
      dispose: () => {
        s.removeFromParent()
        s.material.dispose()
        map.dispose()
      },
    })
  }

  private rally(e: SignatureEvent, game: ThreeLaneBattle) {
    if (e.skill === 'glaive') {
      const mat = new T.MeshBasicMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      })
      const angle = Math.atan2(e.heading.z, e.heading.x)
      const sweep = 0.4, fade = 0.7, life = sweep + fade
      this.mesh(this.blade, mat, e.at, life, (m, t) => {
        const u = clamp(t / sweep)
        const travel = u * 1.65 + clamp((t - sweep) / fade) * 0.55
        m.rotation.y = -angle + 0.85 - u * 1.46
        m.position.x = e.at.x + travel * e.heading.x
        m.position.z = e.at.z + travel * e.heading.z
        m.scale.setScalar(0.9 + 0.6 * u)
        mat.opacity = Math.min(1, t * 18, (life - t) / fade)
      })
    }
    const recipients = e.skill === 'command' ? [{ id: e.unitId, at: e.at }, ...e.targets] : e.targets
    for (const target of recipients) {
      this.wave(target.at, 1.14, 0xe5bf68, 0.72)
      const mat = new T.MeshBasicMaterial({
        map: this.column,
        color: 0xffcf81,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
      })
      this.mesh(this.pillar, mat, target.at, 0.87, (m, t) => {
        m.position.copy(floorAt(game.unit(target.id) ?? target.at, 0.12))
        m.scale.set(1, 0.55 + t, 1)
        mat.opacity = Math.sin((Math.PI * t) / 0.87) * 0.56
      })
    }
  }

  signature(e: SignatureEvent, game: ThreeLaneBattle) {
    const caster = game.unit(e.unitId)
    if (!caster) return
    const tier = officerTier(caster)
    if (tier !== 'legend') {
      if (tier === 'bronze') this.flash(e.at, 1.85, caster.side === 'shu' ? 0xc1cd9c : 0xc6aa82, 0.46)
      return
    }
    switch (e.skill) {
      case 'roar':
        this.roar(e, game)
        break
      case 'pierce':
        this.pierce(e, caster.identity ?? caster.id)
        break
      case 'glaive':
      case 'command':
        this.rally(e, game)
        break
    }
  }

  capture(at: Point) {
    this.wave(at, 2.9, 0xffc75c, 0.82)
    const mat = new T.MeshBasicMaterial({
      map: this.lock,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
    this.mesh(this.disk, mat, at, 1.4, (m, t) => {
      const u = clamp(t / 0.42)
      m.scale.setScalar(4.55 + (1 - u) ** 2 * 1.9)
      m.rotation.y = (1 - u) * 0.45
      mat.opacity = Math.min(1, t * 15, (1.4 - t) * 3)
    })
  }

  arrowImpact(at: Point, delay: number) {
    this.wave(at, 1.72, 0xffc24e, 0.55, delay)
  }

  private shield() {
    return new T.Mesh(
      this.dome,
      new T.ShaderMaterial({
        uniforms: { markings: { value: this.trigram }, hitAge: { value: 10 }, opacity: { value: 1 } },
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 vUv; varying vec3 vNormal; varying vec3 vEye;
      void main(){ vUv=uv; vec4 p=modelViewMatrix*vec4(position,1.); vNormal=normalize(normalMatrix*normal); vEye=-p.xyz; gl_Position=projectionMatrix*p; }`,
        fragmentShader: `uniform sampler2D markings; uniform float hitAge; uniform float opacity;
      varying vec2 vUv; varying vec3 vNormal; varying vec3 vEye;
      void main(){float edge=1.-clamp(abs(dot(normalize(vNormal),normalize(vEye))),0.,1.);
        float rim=edge*edge;
        float lines=texture2D(markings,vUv).a;
        float distanceToWave=(vUv.y-hitAge*2.7)*14.;
        float wave=exp(-distanceToWave*distanceToWave)*max(0.,1.-hitAge*1.9);
        gl_FragColor=vec4(mix(vec3(.85,.45,.09),vec3(1.65,1.27,.58),rim+wave*.45),opacity*(.065+.37*rim+.78*lines+.62*wave));
        #include <colorspace_fragment>
      }`,
      }),
    )
  }

  update(game: ThreeLaneBattle) {
    for (const s of game.squads) {
      const tier = officerTier(s)
      if (tier !== 'legend' && tier !== 'prospect') continue
      const shown = onField(s) || s.state === 'retreating' || s.state === 'routed'
      let base = this.bases.get(s.id)
      if (!base && shown) {
        base = new T.Mesh(this.disk, tier === 'prospect' ? this.jade : this.bronze)
        base.scale.setScalar(tier === 'prospect' ? 2 : 3.35)
        this.root.add(base)
        this.bases.set(s.id, base)
      }
      if (base) {
        base.visible = shown
        if (shown) base.position.set(s.x, groundHeight(s.x, s.z) + 0.115, s.z)
      }
      if (tier !== 'legend') continue
      let guard = this.shields.get(s.id)
      if (!shown || s.shieldUntil <= game.elapsed) {
        if (guard) {
          guard.mesh.removeFromParent()
          guard.mesh.material.dispose()
          this.shields.delete(s.id)
        }
        continue
      }
      if (!guard) {
        guard = { mesh: this.shield(), troops: s.troops }
        guard.mesh.scale.y = 1.13
        this.root.add(guard.mesh)
        this.shields.set(s.id, guard)
      }
      const uniforms = guard.mesh.material.uniforms
      const now = game.elapsed
      if (s.troops < guard.troops && uniforms.hitAge.value > 0.12) guard.mesh.userData.hitAt = now
      guard.troops = s.troops
      uniforms.hitAge.value = now - (guard.mesh.userData.hitAt ?? -10)
      uniforms.opacity.value = clamp((s.shieldUntil - now) * 7)
      guard.mesh.position.set(s.x, groundHeight(s.x, s.z) + 0.12, s.z)
    }
  }

  reset() {
    this.bases.forEach((b) => b.removeFromParent())
    this.bases.clear()
    this.shields.forEach((s) => {
      s.mesh.removeFromParent()
      s.mesh.material.dispose()
    })
    this.shields.clear()
  }

  dispose() {
    this.reset()
    for (const resource of [
      this.jade,
      this.bronze,
      this.dial,
      this.lock,
      this.dragon,
      this.trigram,
      this.flare,
      this.column,
      this.disk,
      this.ring,
      this.dome,
      this.blade,
      this.pillar,
    ])
      resource.dispose()
  }
}
