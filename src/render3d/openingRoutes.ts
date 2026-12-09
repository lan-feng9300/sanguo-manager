import * as T from 'three'
import { THREE_LANE_RULES, type OpeningRoute } from '../core/threeLaneBattle'
import { groundHeight } from './terrain'
import type { Stage } from './stage'

const colors = { push: 0xedbd67, guard: 0xe1ce96, support: 0xffd38a, raid: 0xff6046 }

// Lay the lines at the same ground height as the game paths, including across slopes.
function routeGeometry(route: OpeningRoute) {
  const vertices: number[] = []
  const curve = new T.CatmullRomCurve3(route.points.map(({ x, z }) => new T.Vector3(x, 0, z)))
  // The raid uses distinct waypoints to stay on the outer edge.
  const sample = (t: number) => {
    if (route.kind !== 'raid') return curve.getPointAt(t)
    const stops = [0, 0.22, 0.72, 1]
    const leg = t < stops[1] ? 0 : t < stops[2] ? 1 : 2
    return curve.points[leg].clone().lerp(curve.points[leg + 1], (t - stops[leg]) / (stops[leg + 1] - stops[leg]))
  }
  const reach = curve.getLength()
  const segments = Math.max(2, Math.round(reach / 0.54))
  const push = (v: T.Vector3) => vertices.push(v.x, groundHeight(v.x, v.z) + 0.17, v.z)
  for (let i = 0; i < segments; i++) {
    const a = sample(i / segments * 0.94), b = sample((i + 0.67) / segments * 0.94)
    const tangent = b.clone().sub(a).normalize()
    const normal = new T.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(route.kind === 'raid' ? 0.11 : 0.075)
    const left = a.clone().add(normal), right = a.clone().sub(normal)
    const farLeft = b.clone().add(normal), farRight = b.clone().sub(normal)
    for (const v of [left, right, farLeft, right, farRight, farLeft]) push(v)
  }
  const tip = sample(1)
  const base = sample(Math.max(0.6, 1 - 0.78 / reach))
  const tangent = tip.clone().sub(base).normalize()
  const normal = new T.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(0.3)
  push(base.clone().add(normal))
  push(base.sub(normal))
  push(tip)
  return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
}

export class OpeningRoutes {
  private readonly root = new T.Group()
  private readonly ribbons: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>[]

  constructor(stage: Stage, routes: readonly OpeningRoute[]) {
    this.ribbons = routes.map((route) => new T.Mesh(routeGeometry(route), new T.MeshBasicMaterial({
      color: colors[route.kind], side: T.DoubleSide, transparent: true, opacity: 0, depthWrite: false,
      toneMapped: false,
    })))
    this.root.add(...this.ribbons)
    stage.scene.add(this.root)
  }

  update(elapsed: number) {
    const remaining = THREE_LANE_RULES.opening.preview - elapsed
    this.root.visible = remaining > 0
    const opacity = Math.max(0, Math.min(1, elapsed / 0.48, remaining / 0.79))
    for (const ribbon of this.ribbons) ribbon.material.opacity = opacity * 0.91
  }

  dispose() {
    for (const ribbon of this.ribbons) {
      ribbon.geometry.dispose()
      ribbon.material.dispose()
    }
    this.root.removeFromParent()
  }
}
