import {
  fireRadius,
  focus,
  type Battle,
  type Frame,
  type Unit,
} from '../core/battle'
import { terrain } from './atlas'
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
function formation(c: C, u: Unit, t: number) {
  c.save()
  c.translate(u.x, u.y)
  const special = !!u.hero && (u.star >= 6 || u.id === 0),
    s = special ? 1.6 : 1
  c.scale(s, s)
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
      t,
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
  c.restore()
  if (special || u.id === 6) {
    const label = (special ? '★' + u.star + ' ' : '') + u.name
    c.font = 'bold 11px "Songti SC",serif'
    const w = c.measureText(label).width + 12
    c.fillStyle = '#171a16ed'
    c.fillRect(u.x - w / 2, u.y - 51, w, 15)
    c.strokeStyle = special ? '#b79553' : '#a6634d'
    c.strokeRect(u.x - w / 2, u.y - 51, w, 15)
    c.fillStyle = '#f0dbab'
    c.textAlign = 'center'
    c.fillText(label, u.x, u.y - 40)
  }
}
export function field(
  c: C,
  w: number,
  h: number,
  frame: Frame,
  b: Battle,
  t: number,
  replay?: [number, number],
) {
  c.save()
  c.scale(w / 900, h / 420)
  if (replay) {
    const f = focus(frame, ...replay),
      a = frame.units[replay[0]],
      d = frame.units[replay[1]],
      z = Math.min(
        1.75,
        750 / (Math.abs(a.x - d.x) + 85),
        350 / (Math.abs(a.y - d.y) + 70),
      )
    c.translate(450, 210)
    c.scale(z, z)
    c.translate(-f.x, -f.y)
  }
  c.fillStyle = '#44452e'
  c.fillRect(-900, -420, 2700, 1260)
  if (terrain.complete && terrain.naturalWidth) {
    c.globalAlpha = 0.4
    c.drawImage(terrain, 180, 430, 1050, 410, -160, -80, 1220, 580)
    c.globalAlpha = 1
  }
  c.fillStyle = '#25291f88'
  c.fillRect(-160, -80, 1220, 580)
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
    }
  }
  for (const u of [...frame.units].sort((a, b) => a.y - b.y)) formation(c, u, t)
  for (const e of frame.effects) {
    c.save()
    c.globalAlpha = Math.max(0, e.life / e.max)
    const p = 1 - e.life / e.max
    if (e.kind === 'arrow' && e.to) {
      const dx = e.to.x - e.x,
        dy = e.to.y - e.y
      for (let i = 0; i < 3; i++) {
        const x = e.x + dx * p + i * 4,
          y = e.y + dy * p - Math.sin(p * Math.PI) * 24 + i * 2
        c.strokeStyle = '#e8d1a0'
        c.lineWidth = 1.1
        c.beginPath()
        c.moveTo(x - dx * 0.045, y - dy * 0.045)
        c.lineTo(x, y)
        c.stroke()
      }
    } else if (e.kind === 'clash' && e.to) {
      const x = (e.x + e.to.x) / 2,
        y = (e.y + e.to.y) / 2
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
      c.shadowColor = '#ffd169'
      c.shadowBlur = 13
      c.strokeStyle = '#fff0ba'
      c.lineWidth = 6
      c.beginPath()
      c.moveTo(e.x, e.y)
      c.lineTo(e.to.x, e.to.y)
      c.stroke()
    } else if (e.kind === 'wave') {
      for (let i = 0; i < 3; i++) {
        c.beginPath()
        c.arc(e.x, e.y, Math.max(1, 340 * p - i * 21), -0.96, 0.96)
        c.strokeStyle = '#ff8356'
        c.lineWidth = 5
        c.stroke()
      }
    } else {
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
  if (!replay && b.opening) {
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
  if (!replay && b.phase === 'chase') {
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
