import { roads, type City, type Faction } from '../core/model'
import type { Campaign } from '../core/campaign'
export const palette: Record<Faction, string> = {
  shu: '#72b388',
  wei: '#73a2c0',
  wu: '#da8868',
  local: '#cfb480',
}
const terrain = new Image()
terrain.src = '/art/jingxiang.jpg'
export { terrain }
type C = CanvasRenderingContext2D
function polygon(c: C, pts: number[][], fill: string, stroke?: string) {
  c.beginPath()
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
  c.fillStyle = fill
  c.fill()
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = 0.8
    c.stroke()
  }
}
function tower(c: C, x: number, y: number, s: number) {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  polygon(
    c,
    [
      [-7, 1],
      [1, 4],
      [7, 1],
      [7, -6],
      [0, -9],
      [-7, -6],
    ],
    '#d0bd8e',
    '#453d30',
  )
  c.fillStyle = '#382f22'
  c.fillRect(-3, -5, 2, 5)
  c.fillRect(2, -4, 2, 4)
  polygon(
    c,
    [
      [-12, -6],
      [-7, -8],
      [-1, -14],
      [3, -13],
      [9, -8],
      [13, -8],
      [7, -3],
      [1, -2],
    ],
    '#554c3a',
    '#e8d5a0',
  )
  polygon(
    c,
    [
      [-12, -6],
      [-1, -14],
      [3, -13],
      [-3, -6],
      [1, -2],
    ],
    '#a08d67',
  )
  c.restore()
}
function fort(
  c: C,
  x: number,
  y: number,
  s: number,
  color: string,
  t: number,
  capital: boolean,
) {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  const shadow = c.createRadialGradient(0, 6, 3, 0, 6, 32)
  shadow.addColorStop(0, '#151506c2')
  shadow.addColorStop(1, '#15150600')
  c.fillStyle = shadow
  c.save()
  c.scale(1, 0.38)
  c.fillRect(-36, -25, 72, 68)
  c.restore()
  polygon(
    c,
    [
      [-24, -1],
      [0, -10],
      [25, -1],
      [1, 10],
    ],
    '#a29875',
    '#f5deb0',
  )
  polygon(
    c,
    [
      [-24, -2],
      [1, 8],
      [1, 15],
      [-24, 5],
    ],
    '#9a8b66',
    '#453e2d',
  )
  polygon(
    c,
    [
      [1, 8],
      [25, -2],
      [25, 5],
      [1, 15],
    ],
    '#635e48',
    '#ac9b76',
  )
  for (let i = 0; i < 7; i++) {
    c.fillStyle = '#d8c397'
    c.fillRect(-23 + i * 3.5, -4 + i * 1.42, 2.4, 3)
    c.fillStyle = '#a69b78'
    c.fillRect(2 + i * 3.2, 6 - i * 1.34, 2.5, 3)
  }
  tower(c, -11, -3, 0.64)
  tower(c, 12, -2, 0.62)
  tower(c, 0, -7, capital ? 1.4 : 1.06)
  tower(c, 0, 5, 0.58)
  c.strokeStyle = '#ead7aa'
  c.lineWidth = 1.2
  c.beginPath()
  c.moveTo(7, -8)
  c.lineTo(7, -33)
  c.stroke()
  const wave = Math.sin(t * 2 + x) * 1.6
  polygon(
    c,
    [
      [8, -32],
      [23, -32 + wave],
      [20, -27 + wave],
      [23, -23 + wave],
      [8, -23],
    ],
    color,
    '#3e382c',
  )
  c.restore()
}
function orbit(
  c: C,
  x: number,
  y: number,
  r: number,
  col: string,
  angle: number,
) {
  c.save()
  c.translate(x, y)
  c.scale(1, 0.42)
  c.strokeStyle = col
  c.lineWidth = 1.7
  c.beginPath()
  c.ellipse(0, 0, r, r, 0, 0, 2 * Math.PI)
  c.stroke()
  c.lineWidth = 3
  c.setLineDash([8, 12])
  c.lineDashOffset = angle
  c.beginPath()
  c.arc(0, 0, r + 6, 0, 2 * Math.PI)
  c.stroke()
  c.restore()
}
// The eight territorial cells share edges. Conquest ink stops at the captured border.
let cachedSize = '',
  regions = new Map<string, Path2D>()
function borders(cities: City[], w: number, h: number) {
  const size = w + 'x' + h
  if (size === cachedSize) return regions
  cachedSize = size
  regions = new Map()
  for (const city of cities) {
    const x = (city.x * w) / 100,
      y = (city.y * h) / 100
    let vertices = [
      [0, 0],
      [w, 0],
      [w, h],
      [0, h],
    ]
    for (const other of cities) {
      if (other.id === city.id) continue
      const dx = (other.x * w) / 100 - x,
        dy = (other.y * h) / 100 - y
      const signed = ([px, py]: number[]) =>
        (px - x - dx / 2) * dx + (py - y - dy / 2) * dy
      const clipped: number[][] = []
      for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i],
          b = vertices[(i + 1) % vertices.length],
          da = signed(a),
          db = signed(b)
        if (da <= 0) clipped.push(a)
        if (da <= 0 !== db <= 0) {
          const t = da / (da - db)
          clipped.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
        }
      }
      vertices = clipped
    }
    const path = new Path2D()
    vertices.forEach(([px, py], i) =>
      i ? path.lineTo(px, py) : path.moveTo(px, py),
    )
    path.closePath()
    regions.set(city.id, path)
  }
  return regions
}
export function atlas(
  c: C,
  w: number,
  h: number,
  game: Campaign,
  selected: City,
  t: number,
  zoom: number,
  stamp: number | null,
) {
  c.clearRect(0, 0, w, h)
  c.fillStyle = '#565d44'
  c.fillRect(0, 0, w, h)
  const k = zoom * (stamp === null ? 1 : 1 + 0.45 * Math.min(1, stamp / 0.65)),
    fx = zoom === 1 && stamp === null ? w / 2 : (selected.x * w) / 100,
    fy = zoom === 1 && stamp === null ? h / 2 : (selected.y * h) / 100
  c.save()
  c.translate(fx, fy)
  c.scale(k, k)
  c.translate(-fx, -fy)
  if (terrain.complete && terrain.naturalWidth) c.drawImage(terrain, 0, 0, w, h)
  c.fillStyle = 'rgba(18,24,17,.25)'
  c.fillRect(0, 0, w, h)
  const districts = borders(game.cities, w, h)
  for (const v of game.cities) {
    c.fillStyle = palette[v.owner] + '13'
    c.fill(districts.get(v.id)!)
  }
  if (stamp !== null && stamp > 0.3) {
    c.save()
    c.clip(districts.get(selected.id)!)
    const r = Math.max(2, Math.min(1, (stamp - 0.3) / 1.8) * w * 0.42),
      ink = c.createRadialGradient(fx, fy, 0, fx, fy, r)
    ink.addColorStop(0, '#267845aa')
    ink.addColorStop(0.8, '#42885e63')
    ink.addColorStop(1, '#42885e00')
    c.fillStyle = ink
    c.fillRect(0, 0, w, h)
    c.restore()
  }
  const sc = Math.min(1.2, Math.max(0.73, w / 780))
  const coords = (id: string) => {
    const v = game.cities.find((c) => c.id === id)!
    return { x: (v.x * w) / 100, y: (v.y * h) / 100 }
  }
  for (const [a, b] of roads) {
    const p = coords(a),
      q = coords(b),
      attack =
        (a === selected.id || b === selected.id) &&
        (a === game.source(selected)?.id || b === game.source(selected)?.id)
    c.beginPath()
    c.moveTo(p.x, p.y)
    c.quadraticCurveTo((p.x + q.x) / 2 + 14, (p.y + q.y) / 2 + 10, q.x, q.y)
    c.strokeStyle = attack ? '#e7bc68' : '#f2dbad88'
    c.lineWidth = attack ? 2.3 : 1.35
    c.setLineDash(attack ? [6, 5] : [3, 5])
    c.lineDashOffset = attack ? -t * 9 : 0
    c.stroke()
    c.setLineDash([])
  }
  for (const m of game.marches) {
    const p = coords(m.from),
      q = coords(m.to),
      v = (t * 0.12) % 1
    fort(
      c,
      p.x + (q.x - p.x) * v,
      p.y + (q.y - p.y) * v,
      0.35,
      palette[m.owner],
      t,
      false,
    )
  }
  for (const city of game.cities) {
    const x = (w * city.x) / 100,
      y = (h * city.y) / 100,
      sel = city.id === selected.id,
      col = palette[city.owner]
    if (sel || city.owner === 'shu')
      orbit(c, x, y + 5, 34 * sc, sel ? '#f3c676' : '#92d49c', -t * 6)
    fort(
      c,
      x,
      y,
      sc * (sel ? 1.15 : 1),
      col,
      t,
      ['xu', 'jian', 'luo'].includes(city.id),
    )
    const fs = Math.round(sc * 14 + 1),
      width = fs * 2 + 23
    c.font = 'bold ' + fs + 'px "Songti SC",serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = sel ? '#483923' : '#201f17e8'
    c.strokeStyle = sel ? '#e8c17a' : col
    c.lineWidth = 1
    const top = y + 16 * sc
    c.beginPath()
    c.roundRect(x - width / 2, top, width, fs + 8, 2)
    c.fill()
    c.stroke()
    c.fillStyle = col
    c.fillRect(x - width / 2 + 6, top + 6, 3, fs - 3)
    c.fillStyle = '#f9ead0'
    c.fillText(city.name, x + 3, top + fs / 2 + 4)
  }
  c.restore()
  const vignette = c.createRadialGradient(
    w * 0.5,
    h * 0.5,
    h * 0.17,
    w * 0.5,
    h * 0.5,
    w * 0.62,
  )
  vignette.addColorStop(0, 'transparent')
  vignette.addColorStop(1, '#0d100da6')
  c.fillStyle = vignette
  c.fillRect(0, 0, w, h)
}
