import { Crowd } from './crowd'
import { drawCrowd } from './crowdArt'
import type { Lens } from './cinema'
import { fireRadius, type Battle, type Frame } from '../core/battle'
import { battleLandscape } from './heroArt'
const plain = new Image()
plain.src = battleLandscape
type C = CanvasRenderingContext2D
const crowds = new WeakMap<Battle, Crowd>()
const vignette = new WeakMap<
  C,
  { w: number; h: number; gradient: CanvasGradient }
>()
function edgeShade(c: C, w: number, h: number) {
  const cached = vignette.get(c)
  if (cached?.w === w && cached.h === h) return cached.gradient
  const gradient = c.createRadialGradient(
    w * 0.5,
    h * 0.48,
    h * 0.2,
    w * 0.5,
    h * 0.48,
    Math.max(w, h) * 0.62,
  )
  gradient.addColorStop(0, 'transparent')
  gradient.addColorStop(1, '#1e120c8a')
  vignette.set(c, { w, h, gradient })
  return gradient
}
function crowdFor(b: Battle) {
  let crowd = crowds.get(b)
  if (!crowd) {
    crowd = new Crowd(b.history[0])
    crowds.set(b, crowd)
  }
  crowd.index(b.history)
  return crowd
}
function lineArrow(c: C, x: number, y: number) {
  c.beginPath()
  c.moveTo(x - 3, y - 7)
  c.lineTo(x, y)
  c.stroke()
}
function sparks(c: C, x: number, y: number, p: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.399 + 0.28,
      r = (9 + (i % 6) * 3) * p,
      dx = Math.cos(a),
      dy = Math.sin(a)
    c.strokeStyle = i % 3 ? '#ffd58a' : '#fff7d6'
    c.lineWidth = i % 2 ? 1.2 : 2
    c.beginPath()
    c.moveTo(x + r * dx, y + r * dy + p * p * 7)
    c.lineTo(x + (r + 3) * dx, y + (r + 3) * dy + p * p * 7)
    c.stroke()
  }
}
function report(
  c: C,
  x: number,
  y: number,
  text: string,
  p: number,
  burning = false,
) {
  c.save()
  c.translate(x, y - 28 - p * 28)
  const scale = 1 + Math.sin(Math.min(1, p * 3) * Math.PI) * 0.16
  c.scale(scale, scale)
  c.textAlign = 'center'
  c.font = /^−/.test(text) ? '600 9px sans-serif' : 'bold 12px "Kaiti SC",serif'
  c.strokeStyle = '#3d231c'
  c.lineWidth = 1.4
  c.strokeText(text, 0, 0)
  c.fillStyle = burning
    ? '#ff8a60'
    : text.startsWith('−')
      ? '#ffd1a5'
      : '#ffcb75'
  c.fillText(text, 0, 0)
  c.restore()
}
export function field(
  c: C,
  w: number,
  h: number,
  frame: Frame,
  b: Battle,
  t: number,
  camera?: Lens,
  playback = false,
) {
  c.save()
  if (camera) {
    c.translate(
      w * 0.5 + Math.sin(camera.hitAge * 161) * camera.shake * 6,
      h * 0.5 + Math.cos(camera.hitAge * 137) * camera.shake * 4,
    )
    c.scale(camera.zoom, camera.zoom)
    c.translate((-camera.x * w) / 900, (-camera.y * h) / 420)
  }
  if (plain.complete && plain.naturalWidth) {
    const scale = Math.max(w / plain.width, h / plain.height),
      dw = plain.width * scale,
      dh = plain.height * scale
    c.drawImage(plain, (w - dw) / 2, (h - dh) * 0.12, dw, dh)
  } else {
    c.fillStyle = '#676f57'
    c.fillRect(0, 0, w, h)
  }
  c.scale(w / 900, h / 420)
  const haze = c.createLinearGradient(0, 0, 0, 420)
  haze.addColorStop(0, '#11242628')
  haze.addColorStop(0.45, '#23382400')
  haze.addColorStop(1, '#18271948')
  c.fillStyle = haze
  c.fillRect(0, 0, 900, 420)
  for (const f of frame.fires) {
    const r = fireRadius(f),
      g = c.createRadialGradient(f.x, f.y, 1, f.x, f.y, r)
    g.addColorStop(0, '#20130bd9')
    g.addColorStop(0.66, '#a42b11a8')
    g.addColorStop(1, '#fb9d2200')
    c.fillStyle = g
    c.fillRect(f.x - r, f.y - r, r * 2, r * 2)
    if (f.age < 1.45) {
      c.save()
      c.translate(f.x, f.y)
      c.scale(1, 0.52)
      c.globalCompositeOperation = 'lighter'
      c.strokeStyle = 'rgba(250,190,91,' + Math.max(0, 1 - f.age / 1.45) + ')'
      c.lineWidth = 1.8
      for (let ring = 0; ring < 2; ring++) {
        c.beginPath()
        c.arc(0, 0, r * (0.66 + ring * 0.23), 0, Math.PI * 2)
        c.stroke()
      }
      c.rotate(f.age * 0.6)
      c.beginPath()
      for (let i = 0; i < 9; i++) {
        const angle = (i * 3 * Math.PI) / 4
        c.lineTo(Math.cos(angle) * r * 0.82, Math.sin(angle) * r * 0.82)
      }
      c.stroke()
      c.restore()
      for (let k = 0; k < 7; k++) {
        const px = f.x + Math.cos(k * 2.4) * k * 7,
          py = f.y + Math.sin(k * 2.4) * k * 5
        const height =
          (45 + k * 4) * Math.sin(Math.min(1, f.age / 0.88) * Math.PI)
        if (height < 1) continue
        c.save()
        c.globalCompositeOperation = 'lighter'
        const heat = c.createLinearGradient(px, py, px, py - height)
        heat.addColorStop(0, '#ffa927dd')
        heat.addColorStop(0.4, '#ff7926d0')
        heat.addColorStop(1, '#ff421300')
        c.fillStyle = heat
        c.beginPath()
        c.moveTo(px - 11, py)
        c.bezierCurveTo(
          px - 14,
          py - height * 0.5,
          px + 12,
          py - height * 0.76,
          px,
          py - height,
        )
        c.quadraticCurveTo(px + 22, py - height * 0.35, px + 8, py)
        c.fill()
        c.restore()
      }
    }
    for (let i = 0; i < 75; i++) {
      const a = i * 2.4,
        rr = Math.sqrt(i / 75) * r * 0.95,
        x = f.x + Math.cos(a) * rr,
        y = f.y + Math.sin(a) * rr
      const l = 5 + (1 + Math.sin(i * 12 + t * 12)) * 7
      c.fillStyle = i % 3 ? '#fc812cbb' : '#ffcf62'
      c.beginPath()
      c.moveTo(x - 3, y)
      c.quadraticCurveTo(x + 3, y - 4, x + Math.sin(t * 7 + i) * 4, y - l)
      c.lineTo(x + 3, y)
      c.fill()
      c.fillStyle = '#ffe178'
      c.beginPath()
      c.moveTo(x - 1.6, y)
      c.lineTo(x + 1.5, y - l * 0.62)
      c.lineTo(x + 2, y)
      c.fill()
      if (i % 4 === 0) {
        const rise = (t * 0.7 + i * 0.618) % 1
        c.fillStyle = 'rgba(45,36,28,' + 0.27 * (1 - rise) + ')'
        c.beginPath()
        c.arc(x + rise * 10, y - 12 - rise * 31, 2 + rise * 7, 0, 7)
        c.fill()
        c.fillStyle = '#ffbf49'
        c.fillRect(x + rise * 6, y - rise * 36, 1.3, 2)
      }
    }
  }
  const crowd = crowdFor(b)
  drawCrowd(c, crowd.sample(frame), frame, w, h, camera?.zoom ?? 1)
  for (const e of frame.effects) {
    c.save()
    c.globalAlpha = Math.max(0, e.life / e.max)
    const p = 1 - e.life / e.max
    if (e.kind === 'trail')
      c.globalCompositeOperation = 'lighter'
    if (e.kind === 'report') {
      const label = e.label ?? ''
      if (!label.startsWith('−') || !camera || camera.intensity < 0.1)
        report(c, e.x, e.y, label, p, e.burning)
    } else if (e.kind === 'arrow' && e.to) {
      const age = e.max - e.life,
        travel = Math.min(1, age / 0.45)
      if (travel === 1) {
        c.strokeStyle = '#d4c39b'
        c.lineWidth = 0.8
        for (let j = 0; j < 3; j++)
          lineArrow(c, e.to.x + j * 3, e.to.y + j * 1.8)
        c.restore()
        continue
      }
      const dx = e.to.x - e.x,
        dy = e.to.y - e.y
      for (let i = 0; i < 3; i++) {
        const x = e.x + dx * travel + i * 4,
          y = e.y + dy * travel - Math.sin(travel * Math.PI) * 24 + i * 2
        c.strokeStyle = '#fffae766'
        c.lineWidth = 2
        c.beginPath()
        c.moveTo(x - dx * 0.075, y - dy * 0.075)
        c.lineTo(x, y)
        c.stroke()
        c.strokeStyle = '#fff2ce'
        c.lineWidth = 1.1
        c.beginPath()
        c.moveTo(x - dx * 0.045, y - dy * 0.045)
        c.lineTo(x, y)
        c.stroke()
      }
    } else if (e.kind === 'clash' && e.to) {
      const x = (e.x + e.to.x) / 2,
        y = (e.y + e.to.y) / 2
      sparks(c, x, y, p, 5)
      c.strokeStyle = '#fff4d7'
      c.lineWidth = 1.2
      c.beginPath()
      c.arc(x, y, 8 + 10 * p, -1.8 + p, 1 + p)
      c.stroke()
      c.strokeStyle = '#f4d391'
      c.lineWidth = 1.5
      for (let i = 0; i < 4; i++) {
        const a = i * 1.55 + 0.3
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x + Math.cos(a) * (4 + p * 7), y + Math.sin(a) * (4 + p * 7))
        c.stroke()
      }
    } else if (e.kind === 'trail' && e.to) {
      const ribbon = c.createLinearGradient(e.x, e.y, e.to.x, e.to.y)
      ribbon.addColorStop(0, '#74e5d330')
      ribbon.addColorStop(1, '#f2fff3')
      c.beginPath()
      c.moveTo(e.x, e.y)
      c.lineTo(e.to.x, e.to.y)
      c.lineCap = 'round'
      c.strokeStyle = '#81ffd91c'
      c.lineWidth = 11
      c.stroke()
      c.strokeStyle = ribbon
      c.lineWidth = 3.4
      c.stroke()
    } else if (e.kind === 'wave') {
      c.strokeStyle = '#39251b'
      c.lineWidth = 2
      for (let j = 0; j < 7; j++) {
        const a = (j - 3) * 0.25
        c.beginPath()
        c.moveTo(e.x, e.y)
        for (let k = 1; k <= 5; k++) {
          const r = k * 58 * p
          c.lineTo(
            e.x + Math.cos(a) * r,
            e.y + Math.sin(a) * r + Math.sin(k * 4 + j) * 6 * p,
          )
        }
        c.stroke()
      }
      c.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 3; i++) {
        c.beginPath()
        c.arc(e.x, e.y, Math.max(1, 340 * p - i * 21), -0.96, 0.96)
        c.strokeStyle = i % 2 ? '#ffc66d' : '#e75a33'
        c.lineWidth = 5
        c.stroke()
      }
    } else {
      if (e.kind === 'impact') sparks(c, e.x, e.y, p, 8)
      else if (e.kind === 'panic') report(c, e.x, e.y, '溃败！', p)
      c.beginPath()
      c.ellipse(
        e.x,
        e.y,
        6 + p * (e.kind === 'panic' ? 155 : 14),
        4 + p * (e.kind === 'panic' ? 105 : 9),
        0,
        0,
        7,
      )
      c.strokeStyle = e.kind === 'panic' ? '#fb5335' : '#ffe4a8'
      c.lineWidth = e.kind === 'panic' ? 2.7 : 1.6
      c.stroke()
    }
    c.restore()
  }
  if (!playback && b.opening) {
    const v = frame.units[b.opening.target]
    c.strokeStyle = '#ffd880'
    c.fillStyle = '#ffe1a2'
    c.lineWidth = 3
    c.setLineDash([9, 5])
    c.lineDashOffset = -t * 25
    c.beginPath()
    c.ellipse(v.x, v.y, 37, 24, 0, 0, 7)
    c.stroke()
    c.setLineDash([])
    c.font = 'bold 13px serif'
    c.textAlign = 'center'
    c.fillText('破绽 · ' + b.opening.label, v.x, v.y + 41)
  }
  if (!playback && b.phase === 'chase') {
    const v = frame.units[b.quarry],
      a = frame.units[b.pursuer]
    c.fillStyle = 'rgba(7,9,8,.35)'
    c.beginPath()
    c.rect(0, 0, 900, 420)
    c.moveTo((a.x + v.x) / 2 - 26, 0)
    c.lineTo(Math.max(a.x, v.x) + 52, v.y + 44)
    c.lineTo(Math.min(a.x, v.x) - 55, Math.max(a.y, v.y) + 44)
    c.closePath()
    c.fill('evenodd')
  }
  c.restore()
  if (camera && camera.intensity > 0.02) {
    c.save()
    c.globalAlpha = camera.intensity
    c.fillStyle = edgeShade(c, w, h)
    c.fillRect(0, 0, w, h)
    c.translate(w / 2, h / 2)
    c.scale(w / 900, h / 420)
    c.strokeStyle = '#ffe6ad4a'
    for (let width = 1; width <= 3; width++) {
      c.lineWidth = width
      c.beginPath()
      for (let i = width - 1; i < 38; i += 3) {
        const a = i * 2.399,
          k = 1 - ((t * 1.5 + i * 0.31) % 1) * 0.12
        c.moveTo(Math.cos(a) * 540, Math.sin(a) * 280)
        c.lineTo(Math.cos(a) * 455 * k, Math.sin(a) * 231 * k)
      }
      c.stroke()
    }
    c.restore()
  }
}
