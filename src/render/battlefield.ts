import {
  GROUND_MIN,
  GROUND_MAX,
  fireRadius,
  focus,
  type Battle,
  type Frame,
  type Unit,
} from '../core/battle'
const plain = new Image()
plain.src = '/art/battlefield-plain.jpg'
type C = CanvasRenderingContext2D
function soldier(c: C, u: Unit, x: number, y: number, i: number, t: number) {
  const side = u.ally ? 1 : -1,
    fill = u.routed ? '#d0c4a4' : u.ally ? '#66938b' : '#b76446'
  c.save()
  c.translate(x, y + Math.sin(t * 7 + i) * 0.55)
  c.scale(side, 1)
  c.fillStyle = '#18191060'
  c.beginPath()
  c.ellipse(0, 3, 5.8, 1.8, -0.12, 0, 7)
  c.fill()
  const stroke = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    col: string,
    width: number,
  ) => {
    c.beginPath()
    c.moveTo(x1, y1)
    c.lineTo(x2, y2)
    c.strokeStyle = col
    c.lineWidth = width
    c.stroke()
  }
  stroke(-1, 0, -2.2, 4, '#332d21', 1.6)
  stroke(1, 0, 2.2, 3.5, '#332d21', 1.5)
  if (u.arm === '骑') {
    c.fillStyle = i % 3 ? '#766041' : '#938264'
    c.beginPath()
    c.ellipse(-0.5, 0, 5.4, 2.4, 0, 0, 7)
    c.fill()
    c.beginPath()
    c.moveTo(2, 0)
    c.lineTo(4, -6)
    c.lineTo(7, -5)
    c.lineTo(7, -3)
    c.lineTo(5, -3)
    c.lineTo(4, 1)
    c.fill()
    stroke(-4, 0, -7, 2, '#3a3528', 1.6)
    c.translate(0, -2)
  }
  c.fillStyle = fill
  c.beginPath()
  c.moveTo(-2.3, -5)
  c.quadraticCurveTo(0, -6.5, 2.1, -5)
  c.lineTo(2.7, 0.8)
  c.lineTo(-3, 0.5)
  c.fill()
  stroke(-1.7, -1.7, 1.8, -1.7, '#dfc092', 0.7)
  c.fillStyle = '#dfbe8c'
  c.beginPath()
  c.arc(0.35, -6.3, 1.55, 0, 7)
  c.fill()
  c.fillStyle = u.ally ? '#575e53' : '#625347'
  c.beginPath()
  c.arc(0, -7, 2, Math.PI, 2 * Math.PI)
  c.fill()
  stroke(-2, -7, 2.5, -7, '#c7b48d', 0.65)
  if (u.arm === '弓') {
    c.strokeStyle = '#d2b583'
    c.lineWidth = 0.8
    c.beginPath()
    c.moveTo(3, -7)
    c.quadraticCurveTo(8, -4, 3, 0)
    c.lineTo(3, -7)
    c.stroke()
  } else if (u.arm === '盾') {
    c.fillStyle = '#8c7853'
    c.strokeStyle = '#c6ad7d'
    c.lineWidth = 0.65
    c.beginPath()
    c.ellipse(2.9, -2, 2.2, 3.4, -0.2, 0, 7)
    c.fill()
    c.stroke()
  } else {
    stroke(1.4, -1.5, 7, -9.4, '#bda47b', 0.8)
    stroke(6, -8, 8, -11, '#f0d6a0', 1.1)
  }
  c.restore()
}
function formation(c: C, u: Unit, t: number, screenScale: number) {
  c.save()
  c.translate(u.x, u.y)
  const special = !!u.hero && (u.star >= 6 || u.id === 0),
    s = special ? 1.38 : 1
  c.scale(s, s)
  c.fillStyle = '#1a130d65'
  c.beginPath()
  c.ellipse(0, 2, 20, 8, 0, 0, 2 * Math.PI)
  c.fill()
  if (special) {
    c.lineWidth = 0.9
    c.strokeStyle = '#ecc97a'
    c.fillStyle = '#d2b36215'
    c.beginPath()
    c.ellipse(0, 0, 22, 14, 0, 0, 7)
    c.fill()
    c.stroke()
  }
  const count = Math.max(1, Math.ceil((u.hp / u.max) * 16))
  for (let i = 0; i < count; i++) {
    const drift = u.routed ? Math.sin(i * 4) * 10 : 0
    soldier(
      c,
      u,
      ((i % 4) - 1.5) * 7 + drift,
      (Math.floor(i / 4) - 1.5) * 5 + drift,
      i,
      u.moving ? t : i * 0.13,
    )
  }
  c.strokeStyle = '#d8c38d'
  c.beginPath()
  c.moveTo(-13, 1)
  c.lineTo(-13, -25)
  c.stroke()
  c.fillStyle = u.routed ? '#ece7cf' : u.ally ? '#327e6c' : '#a6482d'
  c.beginPath()
  c.moveTo(-12, -25)
  c.lineTo(2, -24 + Math.sin(t * 4))
  c.lineTo(-2, -19)
  c.lineTo(2, -15)
  c.lineTo(-12, -16)
  c.fill()
  if (u.flash > 0) {
    c.globalCompositeOperation = 'screen'
    c.fillStyle = 'rgba(255,248,214,' + (u.flash / 0.08) * 0.78 + ')'
    for (let i = 0; i < count; i++) {
      const x = ((i % 4) - 1.5) * 7,
        y = (Math.floor(i / 4) - 1.5) * 5
      c.beginPath()
      c.ellipse(x, y - 3, 2.2, 5, 0, 0, 7)
      c.fill()
    }
  }
  c.restore()
  const barY = special ? -34 : -28
  c.fillStyle = '#171612e8'
  c.fillRect(u.x - 19, u.y + barY, 38, 6)
  c.fillStyle = u.ally ? '#72cbb0' : '#e58a71'
  c.fillRect(u.x - 18, u.y + barY + 1, (36 * u.hp) / (u.max || 1), 2)
  c.fillStyle = '#e2bd68'
  c.fillRect(u.x - 18, u.y + barY + 4, (36 * Math.max(0, u.morale)) / 100, 1)
  if (u.confusion > 0) {
    c.font = 'bold 14px serif'
    c.fillStyle = '#ffe69b'
    c.fillText('✦', u.x + 14 * Math.cos(t * 6), u.y + barY - 6)
  }
  if (special || u.id === 6) {
    const label = (special ? '★' + u.star + ' ' : '') + u.name
    const fontSize = Math.max(11, 10 / screenScale),
      height = fontSize + 4,
      top = u.y + barY - 3 - height
    c.font = 'bold ' + fontSize + 'px "Songti SC",serif'
    const w = c.measureText(label).width + 12
    c.fillStyle = '#171a16ed'
    c.fillRect(u.x - w / 2, top, w, height)
    c.strokeStyle = special ? '#b79553' : '#a6634d'
    c.strokeRect(u.x - w / 2, top, w, height)
    c.fillStyle = '#f0dbab'
    c.textAlign = 'center'
    c.fillText(label, u.x, top + fontSize + 1)
  }
}
export interface Camera {
  x: number
  y: number
  zoom: number
}
export function replayCamera(
  frame: Frame,
  actor: number,
  target: number,
): Camera {
  const center = focus(frame, actor, target),
    a = frame.units[actor],
    b = frame.units[target]
  const zoom = Math.max(
    1,
    Math.min(
      1.95,
      740 / (Math.abs(a.x - b.x) + 95),
      310 / (Math.abs(a.y - b.y) + 85),
    ),
  )
  return {
    x: Math.max(450 / zoom, Math.min(900 - 450 / zoom, center.x)),
    y: Math.max(210 / zoom, Math.min(420 - 210 / zoom, center.y - 15)),
    zoom,
  }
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
  const scale = 1 + Math.sin(Math.min(1, p * 3) * Math.PI) * 0.32
  c.scale(scale, scale)
  c.textAlign = 'center'
  c.font = 'bold 14px "Kaiti SC",serif'
  c.strokeStyle = '#3d231c'
  c.lineWidth = 2.4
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
  camera?: Camera,
) {
  c.save()
  if (camera) {
    c.translate(w * 0.5, h * 0.5)
    c.scale(camera.zoom, camera.zoom)
    c.translate((-camera.x * w) / 900, (-camera.y * h) / 420)
  }
  if (plain.complete && plain.naturalWidth) {
    const scale = Math.max(w / plain.width, h / plain.height),
      dw = plain.width * scale,
      dh = plain.height * scale
    c.drawImage(plain, (w - dw) / 2, (h - dh) / 2, dw, dh)
  } else {
    c.fillStyle = '#66533b'
    c.fillRect(0, 0, w, h)
  }
  c.scale(w / 900, h / 420)
  const haze = c.createLinearGradient(0, 0, 0, 420)
  haze.addColorStop(0, '#251c1640')
  haze.addColorStop(0.45, '#38241008')
  haze.addColorStop(1, '#1a130e42')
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
  const pixelScale = Math.min(w / 900, h / 420)
  for (const e of frame.effects
    .filter((e) => e.kind === 'trail' && e.actor !== undefined)
    .slice(-8)) {
    const life = e.life / e.max
    c.save()
    c.globalAlpha = life * 0.35
    c.translate(e.x, e.y)
    c.scale(pixelScale / (w / 900), pixelScale / (h / 420))
    for (let i = 0; i < 7; i++)
      soldier(
        c,
        frame.units[e.actor!],
        (i % 3) * 5 - 5,
        Math.floor(i / 3) * 4,
        i,
        t,
      )
    c.restore()
  }
  for (const u of [...frame.units].sort((a, b) => a.y - b.y)) {
    c.save()
    c.translate(u.x, u.y)
    const depth =
      0.88 +
      0.2 *
        Math.max(0, Math.min(1, (u.y - GROUND_MIN) / (GROUND_MAX - GROUND_MIN)))
    c.scale((depth * pixelScale) / (w / 900), (depth * pixelScale) / (h / 420))
    if (u.moving) {
      for (let i = 0; i < 9; i++) {
        const k = (t * (u.charging ? 1.8 : 0.95) + i * 0.618) % 1
        c.fillStyle = 'rgba(201,176,133,' + 0.32 * (1 - k) + ')'
        c.beginPath()
        c.ellipse(
          (u.ally ? -1 : 1) * (8 + k * 22),
          Math.sin(i * 3) * 5 - k * 3,
          2 + k * 6,
          1 + k * 3,
          0,
          0,
          7,
        )
        c.fill()
      }
    }
    if (u.flash > 0.001)
      c.translate((u.ally ? -1 : 1) * Math.sin(u.flash * 75) * 2, 0)
    c.translate(-u.x, -u.y)
    formation(c, u, t, depth * pixelScale * (camera?.zoom ?? 1))
    c.restore()
  }
  for (const e of frame.effects) {
    c.save()
    c.globalAlpha = Math.max(0, e.life / e.max)
    const p = 1 - e.life / e.max
    if (e.kind === 'report') {
      report(c, e.x, e.y, e.label ?? '', p, e.burning)
    } else if (e.kind === 'arrow' && e.to) {
      const dx = e.to.x - e.x,
        dy = e.to.y - e.y
      for (let i = 0; i < 6; i++) {
        const x = e.x + dx * p + i * 4,
          y = e.y + dy * p - Math.sin(p * Math.PI) * 24 + i * 2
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
      sparks(c, x, y, p, 12)
      c.strokeStyle = '#fff4d7'
      c.lineWidth = 2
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
      c.shadowColor = '#81ffd9'
      c.shadowBlur = 13
      const ribbon = c.createLinearGradient(e.x, e.y, e.to.x, e.to.y)
      ribbon.addColorStop(0, '#74e5d330')
      ribbon.addColorStop(1, '#f2fff3')
      c.strokeStyle = ribbon
      c.lineWidth = 9
      c.beginPath()
      c.moveTo(e.x, e.y)
      c.lineTo(e.to.x, e.to.y)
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
      for (let i = 0; i < 4; i++) {
        c.beginPath()
        c.arc(e.x, e.y, Math.max(1, 340 * p - i * 21), -0.96, 0.96)
        c.strokeStyle = i % 2 ? '#ffc66d' : '#e75a33'
        c.lineWidth = 5
        c.stroke()
      }
    } else {
      if (e.kind === 'impact') sparks(c, e.x, e.y, p, 22)
      else if (e.kind === 'panic') report(c, e.x, e.y, '溃败！', p)
      c.beginPath()
      c.ellipse(
        e.x,
        e.y,
        6 + p * (e.kind === 'panic' ? 155 : 25),
        4 + p * (e.kind === 'panic' ? 105 : 15),
        0,
        0,
        7,
      )
      c.strokeStyle = e.kind === 'panic' ? '#fb5335' : '#ffe4a8'
      c.lineWidth = 4
      c.stroke()
    }
    c.restore()
  }
  if (!camera && b.opening) {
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
  if (!camera && b.phase === 'chase') {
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
}
