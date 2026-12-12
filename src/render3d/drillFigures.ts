import * as T from 'three'
import type { Exercise } from './drillMotion'

const charcoal = 0x28252b, leather = 0x593222, iron = 0x4b5461, trim = 0xe2af56, face = 0xe5a474
const red = 0x9e2921, emerald = 0x1c655b
const sin = Math.sin, cos = Math.cos

// Joint rigs stay outside the scene. Batch rigid parts by shape for the whole courtyard.
export class Figures {
  root = new T.Group()
  private shapes = {
    box: new T.BoxGeometry(), ball: new T.SphereGeometry(.5, 10, 7),
    tube: new T.CylinderGeometry(.5, .5, 1, 10), skirt: new T.CylinderGeometry(.37, .5, 1, 10),
    cone: new T.ConeGeometry(.5, 1, 9),
  }
  private parts = new Map<T.BufferGeometry, { part: T.Object3D; tint: T.Color }[]>()
  private draws: { mesh: T.InstancedMesh; joints: T.Object3D[] }[] = []

  joint(parent: T.Object3D, x = 0, y = 0, z = 0) {
    const node = new T.Object3D()
    node.position.set(x, y, z)
    parent.add(node)
    return node
  }

  part(parent: T.Object3D, kind: keyof Figures['shapes'], color: number,
    x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0) {
    const part = this.joint(parent, x, y, z)
    part.scale.set(w, h, d)
    part.rotation.x = tilt
    const shape = this.shapes[kind]
    if (!this.parts.has(shape)) this.parts.set(shape, [])
    this.parts.get(shape)!.push({ part, tint: new T.Color(color) })
    return part
  }

  bake(scene: T.Object3D, castShadow = true) {
    const material = new T.MeshStandardMaterial({
      roughness: castShadow ? .76 : .6, metalness: castShadow ? 0 : .08, flatShading: castShadow,
    })
    this.parts.forEach((group, shape) => {
      const mesh = new T.InstancedMesh(shape, material, group.length)
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.frustumCulled = false
      mesh.castShadow = castShadow
      mesh.receiveShadow = !castShadow
      group.forEach(({ tint }, i) => mesh.setColorAt(i, tint))
      this.draws.push({ mesh, joints: group.map(g => g.part) })
      scene.add(mesh)
    })
  }

  sync() {
    this.root.updateMatrixWorld()
    for (const { mesh, joints } of this.draws) {
      for (let i = 0; i < joints.length; i++) mesh.setMatrixAt(i, joints[i].matrixWorld)
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  dispose() {
    Object.values(this.shapes).forEach(shape => shape.dispose())
    for (const { mesh } of this.draws) {
      mesh.removeFromParent()
      mesh.dispose()
      ;(mesh.material as T.Material).dispose()
    }
  }
}

export type Regalia = { coat: number; cloth: number; armour: number }

export function horse(f: Figures, root: T.Object3D, leader: boolean, i: number, colors?: Regalia) {
  const coat = colors?.coat ?? (leader ? 0xf1eee1 : [0x643727, 0x984d29, 0x44302b][i % 3])
  const mane = leader && (!colors || colors.coat === 0xf1eee1) ? 0xb2a994 : 0x261a17
  const barrel = f.joint(root, 0, 1.15)
  const p = f.part.bind(f)
  p(barrel, 'ball', coat, 0, 0, 0, .71, .77, 1.69)
  p(barrel, 'ball', coat, 0, .02, -.56, .66, .74, .8)
  p(barrel, 'ball', coat, 0, 0, .5, .62, .8, .72)
  const neck = f.joint(barrel, 0, .06, .52)
  p(neck, 'ball', coat, 0, .34, .14, .45, 1.14, .56, .55)
  p(neck, 'ball', mane, 0, .52, .02, .23, 1, .29, .66)
  p(neck, 'ball', coat, 0, .66, .49, .34, .68, .4, -.84)
  p(neck, 'ball', leather, 0, .47, .71, .33, .085, .32, -.84)
  p(neck, 'ball', 0x68534a, 0, .43, .76, .29, .2, .23)
  const tail = f.joint(barrel, 0, .18, -.88)
  p(tail, 'ball', mane, 0, -.38, 0, .21, 1, .23)
  p(barrel, 'ball', colors?.cloth ?? emerald, 0, .23, -.08, .8, .45, .86)
  p(barrel, 'ball', leather, 0, .36, -.08, .67, .24, .6)
  const legs: { thigh: T.Object3D; shin: T.Object3D; front: number; phase: number }[] = []
  for (const side of [-1, 1]) {
    p(neck, 'cone', coat, side * .11, .96, .32, .13, .27, .14, .12)
    p(neck, 'ball', charcoal, side * .163, .73, .51, .044, .055, .068)
    p(neck, 'box', leather, side * .16, .71, .4, .05, .43, .048, .61)
    if (colors) {
      // Cloth over the flanks, gilded harness studs and a dark mane.
      p(barrel, 'box', colors.cloth, side * .337, .025, -.17, .067, .62, .72, -.09)
      p(barrel, 'box', trim, side * .374, -.243, -.142, .017, .043, .7, -.09)
      p(barrel, 'ball', trim, side * .365, .085, -.36, .07, .183, .177)
      p(barrel, 'tube', leather, side * .281, .045, .577, .077, .88, .096, -.29)
      p(barrel, 'ball', trim, side * .315, .091, .602, .07, .122, .101)
      p(neck, 'ball', trim, side * .177, .589, .577, .083, .112, .1)
      p(neck, 'ball', mane, side * .106, .61, .12, .116, .73, .15, .57)
    }
    p(barrel, 'box', trim, side * .376, .19, -.05, .035, .38, .058)
    p(barrel, 'box', leather, side * .20, .54, .61, .025, .028, 1.08, .07)
    for (const front of [-1, 1]) {
      const thigh = f.joint(barrel, side * .193, 0, front * .56)
      p(thigh, 'ball', coat, 0, -.21, 0, .265, .77, .32)
      const shin = f.joint(thigh, 0, -.54, 0)
      p(shin, 'skirt', coat, 0, -.23, 0, .122, .54, .148)
      p(shin, 'box', charcoal, 0, -.51, .026, .153, .14, .193)
      legs.push({ thigh, shin, front, phase: side * front > 0 ? Math.PI : 0 })
    }
  }
  return (u: number, stride = 1) => {
    // Diagonal pairs alternate in a trot. The softer fetlock flexes on the swing.
    barrel.position.y = 1.117 + stride * .063 * cos(2 * u)
    neck.rotation.x = (.035 + stride * .049) * sin(2 * u)
    tail.rotation.set(.69 + .14 * sin(2 * u), 0, .23 * sin(u))
    for (const { thigh, shin, front, phase } of legs) {
      const angle = u + phase, lift = Math.max(0, -cos(angle))
      shin.rotation.x = front * (.12 + stride * 1.04 * lift)
      thigh.rotation.x = -.43 * stride * sin(angle) - shin.rotation.x * .52
    }
  }
}

export function soldier(f: Figures, root: T.Object3D, drill: Exercise, leader: boolean, name = '', archer = false, colors?: Regalia) {
  const riding = drill === 'mobility', sitting = riding || drill === 'recovery'
  const cloth = colors?.cloth ?? (leader ? ({ 张飞: red, 关羽: 0x1a7044, 赵云: emerald, 黄忠: 0xb67a30 } as Record<string, number>)[name] ?? 0x1c4964
    : drill === 'protection' ? 0x953225 : 0x295147)
  const metal = colors?.armour ?? (leader ? name === '张飞' ? 0x48414a : 0xb1c1c3 : iron)
  const p = f.part.bind(f)
  const hip = f.joint(root, 0, .87)
  const body = f.joint(hip)
  p(body, 'skirt', cloth, 0, .01, 0, .59, .44, .44)
  p(body, 'ball', metal, 0, .34, 0, .56, .75, .398)
  for (let j = 0; j < 4; j++) p(body, 'tube', j === 0 ? leather : metal, 0, .106 + .076 * j, 0, .50, .071, .397)
  p(body, 'box', trim, 0, .114, .206, .11, .079, .039)
  p(body, 'tube', cloth, 0, .598, 0, .433, .115, .393)
  const head = f.joint(body, 0, .76, .021)
  p(head, 'ball', face, 0, 0, 0, .315, .405, .329)
  p(head, 'ball', charcoal, 0, .035, -.066, .344, .403, .297)
  p(head, 'ball', metal, 0, .126, -.01, .399, .28, .4)
  p(head, 'tube', leader ? trim : charcoal, 0, .094, 0, .403, .047, .41)
  if (leader) {
    p(head, 'cone', trim, 0, .275, 0, .104, .218, .113)
    p(head, 'ball', red, 0, .323, -.117, .095, .45, .114, -1.18)
    p(body, 'tube', trim, 0, .488, 0, .519, .036, .388)
    if (['关羽', '张飞', '黄忠', '诸葛亮'].includes(name))
      p(head, 'ball', name === '黄忠' ? 0xd4ccba : charcoal, 0, -.193, .125, .267, name === '关羽' ? .5 : .32, .135, -.36)
  }
  for (const s of [-1, 1]) {
    p(head, 'box', charcoal, .072 * s, .016, .154, .066, .021, .02)
    if (colors) {
      p(head, 'skirt', metal, s * .145, -.094, -.062, .129, .286, .284, .19)
      p(head, 'tube', trim, s * .146, -.213, -.089, .146, .03, .288, .19)
      p(head, 'box', charcoal, s * .064, .052, .16, .087, .024, .021).rotation.z = s * .27
    }
    p(head, 'box', metal, .161 * s, -.006, -.037, .051, .245, .197)
  }
  const cloak = f.joint(body, 0, .55, -.16)
  const folds: T.Object3D[] = []
  if (colors && riding) {
    // Overlapping folds that fan out from the shoulder with the horse's gait.
    for (let i = -2; i <= 2; i++) {
      const panel = f.joint(cloak, i * .103)
      const len = 1.24 - .068 * Math.abs(i)
      const tint = i % 2 ? new T.Color(cloth).multiplyScalar(.68).getHex() : cloth
      p(panel, 'skirt', tint, 0, -len * .5, 0, .251, len, .105)
      p(panel, 'box', trim, 0, -len + .066, -.036, .218, .034, .027)
      folds.push(panel)
    }
  } else if (leader && drill !== 'recovery') {
    p(cloak, 'skirt', cloth, 0, -.5, 0, .75, 1.06, .15)
    p(cloak, 'box', trim, 0, -.97, -.077, .61, .03, .025)
  }
  if (drill === 'endurance') {
    p(body, 'box', leather, 0, .31, -.251, .51, .49, .3)
    p(body, 'tube', 0xb89764, 0, .596, -.26, .201, .63, .201).rotation.z = Math.PI / 2
  }
  const legs: { s: number; thigh: T.Object3D; shin: T.Object3D }[] = []
  const arms: { s: number; arm: T.Object3D; elbow: T.Object3D }[] = []
  for (const s of [-1, 1]) {
    const thigh = f.joint(hip, s * (riding ? .232 : .146), 0, 0)
    p(thigh, 'skirt', charcoal, 0, -.22, 0, .205, .465, .229)
    const shin = f.joint(thigh, 0, -.409)
    p(shin, 'tube', leather, 0, -.19, 0, .149, .394, .154)
    p(shin, 'box', charcoal, 0, -.389, .052, .183, .132, .307)
    legs.push({ s, thigh, shin })
    const arm = f.joint(body, s * .297, .501)
    p(arm, 'tube', cloth, 0, -.166, 0, .174, .325, .175)
    p(arm, 'ball', metal, 0, -.02, 0, .269, .226, .321)
    p(arm, 'tube', leader ? trim : charcoal, 0, -.087, 0, .247, .035, .258)
    if (colors) {
      for (let row = 0; row < 3; row++) {
        p(arm, 'skirt', row === 2 ? trim : metal, 0, -.074 - row * .057, 0, .307 - row * .016, .074, .31, -.21)
      }
    }
    const elbow = f.joint(arm, 0, -.294)
    p(elbow, 'skirt', leather, 0, -.145, 0, .151, .29, .15)
    p(elbow, 'ball', face, 0, -.324, 0, .145, .179, .16)
    arms.push({ s, arm, elbow })
  }
  const guard = f.joint(body, .1, .17, .407)
  if (drill === 'protection') {
    p(guard, 'tube', trim, 0, 0, 0, .764, .102, .776, Math.PI / 2)
    p(guard, 'tube', red, 0, 0, .031, .709, .099, .709, Math.PI / 2)
    p(guard, 'tube', 0x4b3627, 0, 0, .052, .556, .082, .556, Math.PI / 2)
    p(guard, 'ball', trim, 0, 0, .086, .21, .224, .177)
    for (let j = 0; j < 8; j++) p(guard, 'ball', trim, sin(j * .785) * .306, cos(j * .785) * .306, .088, .043, .043, .04)
  }
  if (archer && drill === 'siege') {
    for (const side of [-1, 1]) p(guard, 'tube', leather, 0, side * .335, -.08, .047, .72, .047, -side * .35)
  }
  return (u: number, cycle: number, stride: number, lunge = 0) => {
    const run = drill === 'endurance' || drill === 'siege' && !archer
    const brace = Math.max(0, Math.min(1, 1.4 * sin(cycle)))
    const raise = drill === 'protection' ? brace : 0
    hip.position.y = riding ? 1.54 + stride * .05 * cos(2 * u) : sitting ? .49 :
      .855 - .115 * raise + (run ? .053 * stride * cos(2 * u) : .009 * sin(cycle))
    body.rotation.x = riding ? .09 + stride * (.084 + .068 * sin(2 * u)) + .26 * lunge : sitting ? .14 + .08 * sin(cycle) : .16 * stride + .08 * raise
    head.rotation.y = .164 * sin(cycle)
    if (drill === 'composure') head.rotation.y = .61 * Math.tanh(4 * sin(cycle))
    cloak.rotation.x = .36 + (riding ? .5 + .39 * stride : .5 * stride) + .117 * sin(2 * u)
    for (let index = 0; index < folds.length; index++) {
      const fold = folds[index]
      fold.rotation.x = .105 * sin(cycle * 2.8 + index * .73) + .04 * sin(u * 2 + index)
      fold.rotation.z = (index - 2) * .091 + .064 * cos(cycle * 1.32)
    }
    guard.position.y = .121 + .255 * raise + (archer ? .317 : 0)
    guard.rotation.x = -.415 * raise
    for (const { thigh, shin, s } of legs) {
      thigh.rotation.z = s * (riding ? .39 : .1 + raise * .159)
      shin.rotation.x = riding ? .99 : sitting ? 1.58 : .214 + .84 * raise + (run ? stride * (.304 + .69 * Math.max(0, -s * cos(u))) : 0)
      thigh.rotation.x = sitting ? riding ? -.763 : -1.53 : -shin.rotation.x * .56 - (run ? s * .608 * stride * sin(u) : 0)
    }
    for (const { arm, elbow, s } of arms) {
      elbow.rotation.x = sitting ? -1.1 : run ? -1.42 : -.53
      arm.rotation.x = run ? s * .67 * stride * sin(u) : -.16
      arm.rotation.z = s * .12
      if (riding && s === 1) arm.rotation.x -= lunge * .96
      if (drill === 'protection') arm.rotation.x = -.56 - .62 * raise
      if (drill === 'composure') arm.rotation.z += s * 1.37 * brace
      if (archer && drill === 'siege') {
        arm.rotation.x = s === 1 ? -1.3 : -.87 + 1.34 * brace
        elbow.rotation.x = s === 1 ? -.22 : -1.46 - .78 * brace
      }
    }
  }
}
