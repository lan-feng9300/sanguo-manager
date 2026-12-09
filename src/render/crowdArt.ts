import { GROUND_MIN, GROUND_MAX, type Unit, type Frame } from '../core/battle'
import type { Pose } from './crowd'
import { heroArt, type HeroArt } from './heroArt'
type C = CanvasRenderingContext2D
const paths = new Map<string, Path2D>()
const artByName = new Map<string, HeroArt>(Object.entries(heroArt))
const images = new Map<string, HTMLImageElement>()
for (const art of Object.values(heroArt)) {
  for (const frame of art.frames) {
    const image = new Image()
    image.src = frame.url
    images.set(frame.url, image)
  }
}

function paintHero(c: C, art: HeroArt, index: number, height: number) {
  const frame = art.frames[index], image = images.get(frame.url)!
  if (!image.complete || !image.naturalWidth) return false
  const scale = height / art.height
  c.drawImage(image, -frame.x * scale, -frame.y * scale, frame.width * scale, frame.height * scale)
  return true
}
function shape(c: C, d: string, fill: string, outline?: string) {
  let p = paths.get(d)
  if (!p) {
    p = new Path2D(d)
    paths.set(d, p)
  }
  c.fillStyle = fill
  c.fill(p)
  if (outline) {
    c.strokeStyle = outline
    c.lineWidth = 0.55
    c.stroke(p)
  }
}
function line(
  c: C,
  x: number,
  y: number,
  kx: number,
  ky: number,
  ex: number,
  ey: number,
  color: string,
  width: number,
) {
  c.strokeStyle = color
  c.lineWidth = width
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(kx, ky)
  c.lineTo(ex, ey)
  c.stroke()
}
function oval(
  c: C,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
) {
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  c.fill()
}
function mount(
  c: C,
  name: string,
  phase: number,
  motion: number,
  rear: number,
  flash: boolean,
) {
  const white = name === '赵云' || name === '诸葛亮',
    black = name === '曹操' || name === '张飞'
  const coat = flash
      ? '#fff'
      : white
        ? '#cfcbb7'
        : black
          ? '#3b3631'
          : '#74513a',
    light = white ? '#f5ecd2' : black ? '#837354' : '#a48158'
  c.save()
  c.rotate(-rear * 0.48)
  for (let j = 0; j < 4; j++) {
    const stride =
      Math.sin(phase + (j % 2) * Math.PI + Math.floor(j / 2) * 1.9) * motion
    const x = j < 2 ? -6 : 5,
      kx = x + stride * 3 + (j < 2 ? -2 : 2),
      ky = -3 - Math.max(0, stride) * 1.9,
      foot = x - stride * 4.4
    line(
      c,
      x,
      -8,
      kx,
      ky,
      foot,
      -Math.max(0, -stride) * 3,
      j % 2 ? '#2c2924' : coat,
      1.65,
    )
    line(
      c,
      foot - 0.6,
      -Math.max(0, -stride) * 3,
      foot + 0.4,
      -Math.max(0, -stride) * 3,
      foot + 1.5,
      0.3 - Math.max(0, -stride) * 3,
      '#28231e',
      1.3,
    )
  }
  shape(c, 'M-7-12 Q-14-13-15-6 Q-12-10-12-3 Q-8-7-6-10Z', '#38332a')
  shape(
    c,
    'M-9-10 Q-9-15-3-14 Q3-13 5-15 L8-21 9-24 10-21 12-23 12-20 16-17 15-15 10-16 8-11 Q7-5 2-6 L-6-6 Q-9-6-9-10Z',
    coat,
    '#393329',
  )
  shape(c, 'M4-14 Q7-21 10-22 L8-18 7-12Z', white ? '#8c8a7b' : '#252621')
  shape(c, 'M-7-12 Q-3-15 3-12 L0-11Z', light)
  line(c, 15, -16, 10, -17, 4, -13, '#aa8759', 0.65)
  oval(c, 12, -18.6, 0.6, 0.55, '#181817')
  shape(c, 'M-5-13 Q-1-15 4-13 L2-8-4-9Z', '#504136', '#c2a578')
  c.restore()
}
function torso(
  c: C,
  u: Unit,
  leader: boolean,
  phase: number,
  motion: number,
  act: number,
  flash: boolean,
) {
  const name = leader ? u.name : '',
    clan = u.ally ? '#2fa86e' : '#d4453b',
    trim = leader ? '#e1bd74' : '#9e987d'
  const cape =
    name === '赵云'
      ? '#a7c9b1'
      : name === '诸葛亮'
        ? '#3e4a42'
        : name === '曹操'
          ? '#903a30'
          : clan
  const metal = flash
    ? '#fffbe4'
    : name === '赵云'
      ? '#b6c4bf'
      : name === '诸葛亮'
        ? '#586053'
        : '#515951'
  const whip = Math.sin(phase) * motion
  c.beginPath()
  c.moveTo(-1, -12)
  c.quadraticCurveTo(-5, -13, -9 - 4 * motion, -7 + whip * 2)
  c.lineTo(-6, -8 + whip)
  c.lineTo(-6, -5)
  c.lineTo(0, -7)
  c.fillStyle = flash ? '#fffbe4' : cape
  c.fill()
  shape(c, 'M-2-12 Q1-14 4-11 L3-6 4-4-3-4-2-7-3-10Z', metal, '#262d2b')
  shape(c, 'M-3-12 Q0-15 2-12 L1-10-3-10Z', flash ? '#fff' : trim)
  line(c, -2, -6, 0, -5.7, 3, -6.2, '#c3a16b', 0.7)
  oval(c, 1.5, -14.6, 2.1, 2.5, flash ? '#fff' : '#d5ab7c')
  if (name === '诸葛亮') {
    shape(c, 'M-1-16-1-20 1-21 4-20 3-16Z', '#312e29', trim)
    shape(c, 'M2-13 4-13 3-10Z', '#282921')
  } else {
    shape(
      c,
      'M-1.5-14 Q-2-19 1-19 Q4-19 4.4-16 L5-15 1-15-1-12Z',
      metal,
      '#353c36',
    )
    if (leader) {
      c.fillStyle = name === '赵云' ? '#dfebd8' : '#c34c38'
      c.beginPath()
      c.moveTo(0.5, -18)
      c.quadraticCurveTo(-1, -23, -6, -20 + whip)
      c.lineTo(-3, -18)
      c.fill()
    }
  }
  // Shoulder, elbow, wrist and weapon share a single moving grip.
  const wrist = 4 + act * 3.8,
    wy = -9 - act * 2
  line(c, 1, -11, wrist - 2, -8, wrist, wy, flash ? '#fff' : '#a7aba0', 1.8)
  c.save()
  c.translate(wrist, wy)
  c.rotate(-0.28 - act * 0.48 + whip * 0.06)
  if (name === '诸葛亮' && leader) {
    for (let i = 0; i < 7; i++) {
      c.save()
      c.rotate((i - 3) * 0.21)
      shape(c, 'M0 1Q-3-4 0-10Q3-6 0 1Z', '#e7dec4', '#938b72')
      c.restore()
    }
  } else if (
    ((name === '张飞' || name === '赵云') && leader) ||
    u.arm === '枪' ||
    (u.arm === '骑' && name !== '曹操')
  ) {
    line(c, -9, 1, 0, 0, 15, -2, '#796546', 1)
    line(c, 5, -0.9, 10, -1.4, 16, -2, '#e0d9be', 0.65)
    shape(
      c,
      name === '张飞'
        ? 'M13-2q4-4 6-2l4-3q-1 5-10 6Z'
        : 'M14-2 22-5 17-1 14 0Z',
      '#f0f1db',
      '#73807c',
    )
    if (leader) shape(c, 'M14-2Q11 4 7 3L10 0Z', '#b44230')
  } else if (u.arm === '弓' && !leader) {
    c.strokeStyle = '#c0a16e'
    c.lineWidth = 0.9
    c.beginPath()
    c.moveTo(0, -6)
    c.quadraticCurveTo(8, 0, 0, 6)
    c.lineTo(-act * 2, 0)
    c.closePath()
    c.stroke()
  } else {
    shape(c, 'M0 0 5-3 12-4 7-1 0 1Z', flash ? '#fff' : '#dedfca', '#7a8279')
    if (!leader && u.arm === '盾')
      shape(c, 'M-6-3Q-4-5-2-4L0 2-3 5-6 2Z', '#827956', '#c4b17d')
  }
  c.restore()
}
function figure(c: C, p: Pose, u: Unit, t: number, flash: boolean, acting = 0, strike = 0) {
  const m = p.member,
    phase = m.phase + t * (u.charging ? 17 : u.moving ? 10 : 4.1)
  const motion = u.moving || u.charging || p.burning ? 1 : 0.16
  const swing = acting ? Math.sin(acting * Math.PI) * 1.5 : strike
  if (m.mounted) {
    const rear =
      u.hero?.skill === 'roar' && m.leader ? Math.sin(acting * Math.PI) : 0
    mount(c, m.leader ? u.name : '', phase, motion, rear, flash)
    c.translate(-1, -11 + Math.sin(phase * 2) * motion * 0.6)
    line(c, 0, -3, 3, 0, 2, 4, '#35332d', 2)
    if (u.name === '诸葛亮' && m.leader) {
      line(c, -5, -2, -5, -11, -5, -22, '#b2965d', 0.8)
      shape(
        c,
        'M-15-21Q-8-23-5-27Q-2-23 5-22L3-20-12-19Z',
        '#3b3f34',
        '#d4b574',
      )
    }
  } else {
    for (let j = 0; j < 2; j++) {
      const s = Math.sin(phase + j * Math.PI) * motion
      line(
        c,
        0,
        -5,
        2 * s,
        -2.6,
        -2.2 * s,
        -Math.max(0, s) * 2,
        j ? '#34362f' : '#4e5146',
        1.7,
      )
    }
    c.translate(0, Math.sin(phase * 2) * 0.48 * motion)
  }
  torso(c, u, m.leader, phase, motion, swing, flash)
}

export function drawCrowd(
  c: C,
  poses: Pose[],
  frame: Frame,
  w: number,
  h: number,
  zoom: number,
) {
  const px = Math.min(w / 900, h / 420),
    sx = px / (w / 900),
    sy = px / (h / 420)
  const t = frame.time
  const soldiers = poses.filter((p) =>
    p.member.leader || p.member.slot < 9 || p.state === 'airborne' ||
    (p.state === 'fallen' && p.landingAge < 0.8),
  )
  const attacks = new Map(
    frame.effects
      .filter((e) => e.kind === 'clash' || e.kind === 'arrow')
      .map((e) => [e.actor, e]),
  )
  // Shadows are painted on the ground before any body, even when its owner flies above the ranks.
  for (const p of soldiers) {
    const size = p.member.leader ? 19 : p.member.mounted ? 8 : 3.4
    oval(
      c,
      p.x,
      p.y,
      (size * sx) / (1 + p.z * 0.012),
      (size * 0.34 * sy) / (1 + p.z * 0.012),
      'rgba(31,25,17,' +
        (p.state === 'fallen' ? 0.16 : 0.31 / (1 + p.z * 0.018)) +
        ')',
    )
  }
  const leaders: Pose[] = []
  // Sample seven actual positions from the recorded lance sweep, including its return leg.
  const tail = frame.effects.filter(
    (e) => e.kind === 'trail' && e.actor !== undefined && e.to,
  )
  if (tail.length) {
    const actor = tail[0].actor!,
      hero = soldiers.find((p) => p.member.squad === actor && p.member.leader)
    if (hero) {
      for (let j = 0; j < 3; j++) {
        const at = ((j + 0.5) * tail.length) / 3,
          index = Math.floor(at),
          e = tail[index],
          k = at - index
        c.save()
        c.translate(e.x + (e.to!.x - e.x) * k, e.y + (e.to!.y - e.y) * k)
        c.scale((Math.sign(e.to!.x - e.x) || 1) * sx, sy)
        c.globalAlpha = 0.09 + 0.04 * j
        const art = artByName.get(frame.units[actor].name)
        if (art && frame.units[actor].name === '赵云') paintHero(c, art, 2, 67)
        c.restore()
      }
    }
  }
  for (const p of soldiers) {
    const u = frame.units[p.member.squad],
      m = p.member
    const depth = 0.86 + (0.26 * (p.y - GROUND_MIN)) / (GROUND_MAX - GROUND_MIN)
    const art = m.leader ? artByName.get(u.name) ?? (u.id === 6 ? heroArt.魏军骑将 : undefined) : undefined
    const s = depth * (art ? 1 : (m.leader ? 1.7 : 1) * (m.mounted ? 0.83 : 0.89))
    c.save()
    c.translate(p.x, p.y)
    c.scale(sx * s, sy * s)
    if (m.leader) {
      leaders.push(p)
      c.strokeStyle = u.ally ? '#baf4cc' : '#ffc6aa'
      c.lineWidth = 1.3
      c.fillStyle = u.ally ? '#1f674044' : '#8b322844'
      c.beginPath()
      c.ellipse(0, 0, art ? 21 : 14, 4.5, 0, 0, Math.PI * 2)
      c.fill()
      c.stroke()
    }
    if (
      (p.state === 'active' && u.moving && m.id % 3 === 0) ||
      (p.landingAge >= 0 && p.landingAge < 0.28)
    ) {
      for (let k = 0; k < 3; k++) {
        const a =
          p.state === 'active'
            ? (t * 1.7 + m.phase + k * 0.33) % 1
            : p.landingAge / 0.28
        oval(
          c,
          (u.ally ? -1 : 1) * (2 + a * (7 + k * 2)),
          1 - a * 3 + k,
          1.6 + 4 * a,
          1 + 1.8 * a,
          'rgba(201,175,129,' + 0.38 * (1 - a) + ')',
        )
      }
    }
    c.translate(0, -p.z / s)
    c.rotate(p.angle)
    const last = tail.at(-1),
      dashing = m.leader && last?.actor === u.id && last?.to
    const facing = dashing
      ? Math.sign(last!.to!.x - last!.x) || 1
      : (u.ally ? 1 : -1) * (u.routed && p.state === 'active' ? -1 : 1)
    c.scale(facing, 1)
    if (p.state === 'fallen') {
      c.globalAlpha = m.slot < 9 ? 0.48 : 0.48 * Math.max(0, 1 - p.landingAge / 0.8)
      c.scale(1, 0.64)
    }
    const wave =
      m.leader &&
      u.hero?.skill === 'roar' &&
      frame.effects.find((e) => e.kind === 'wave' && e.actor === u.id)
    const acting = wave
      ? 1 - wave.life / wave.max
      : m.leader && u.hero?.skill === 'fire' && frame.fires.length
        ? Math.min(1, frame.fires.at(-1)!.age)
        : 0
    const attack = attacks.get(u.id)
    const strike = attack ? Math.max(0, 1 - (attack.max - attack.life) / 0.21) : 0
    let frameIndex = ((acting > 0 && acting < 0.8) || strike > 0.38) ? 1 : 0
    if (u.name === '赵云') {
      if (dashing) frameIndex = 2
      else if (u.moving) frameIndex = 1 + Math.floor(t * 7) % 3
    }
    if (u.id === 6 && u.moving) frameIndex = 1
    if (!art || !paintHero(c, art, frameIndex, u.name === '赵云' || u.id === 6 ? 70 : 62)) {
      figure(c, p, u, p.state === 'fallen' ? m.phase : t, u.flash > 0 || (p.flightAge >= 0 && p.flightAge < 0.08), acting, strike)
    }
    c.restore()
    if (u.confusion > 0 && m.slot % 5 === 0 && p.state !== 'fallen') {
      c.fillStyle = '#ffe693'
      c.font = 'bold 10px serif'
      c.fillText('✦', p.x + Math.sin(t * 8 + m.phase) * 4, p.y - p.z - 17)
    }
    if (m.flight?.drop && p.state !== 'active') {
      const a = Math.min(1.3, p.flightAge)
      c.save()
      c.translate(
        p.x + (m.id % 2 ? 1 : -1) * a * 16,
        p.y - p.z * 1.24 - 10 * Math.sin(Math.min(1, a) * Math.PI),
      )
      c.rotate(a * (m.id % 2 ? 8 : -8))
      line(c, -4, 1, 1, 0, 9, -1, '#d8ccb1', 1)
      if (m.id % 8 === 0) shape(c, 'M0 0 1-5 8-4 6-1Z', '#9e4935')
      c.restore()
    }
    if (
      p.burning ||
      (m.flight?.burning && p.flightAge >= 0 && p.flightAge < 1.5)
    ) {
      c.fillStyle = '#ffa53e'
      c.fillRect(p.x + Math.sin(t * 15 + m.id) * 2, p.y - p.z - 9, 1.8, 3)
    }
  }
  for (const p of leaders) {
    const u = frame.units[p.member.squad]
    c.save()
    c.translate(p.x, p.y)
    c.scale(sx, sy)
    const fs = Math.max(9, 9.5 / (px * zoom)), label = u.name
    c.font = 'bold ' + fs + 'px "Kaiti SC",serif'
    const width = c.measureText(label).width + 11
    c.translate(-3, artByName.has(u.name) || u.id === 6 ? -29 : -12)
    c.strokeStyle = '#d7b46c'
    c.lineWidth = 1
    line(c, -10, -15, -10, -37, -10, -46, '#c5a162', 1)
    c.fillStyle = u.ally ? '#1a3c30ee' : '#52291fee'
    c.beginPath()
    c.moveTo(-12, -48 - fs)
    c.lineTo(width - 12, -48 - fs)
    c.lineTo(width - 15, -47 - fs / 2)
    c.lineTo(width - 12, -43)
    c.lineTo(-12, -43)
    c.closePath()
    c.fill()
    c.stroke()
    c.textAlign = 'left'
    c.fillStyle = '#f5df9f'
    c.fillText(label, -8, -46)
    c.fillStyle = '#29261f'
    c.fillRect(-11, -41, 30, 4)
    c.fillStyle = u.ally ? '#82ba8c' : '#d77d62'
    c.fillRect(-10, -40, (28 * u.hp) / (u.max || 1), 1.4)
    c.fillStyle = '#d5ae60'
    c.fillRect(-10, -38, (28 * Math.max(0, u.morale)) / 100, 1)
    c.restore()
  }
  for (const u of frame.units) {
    if (u.hero || u.id === 6) continue
    c.fillStyle = '#26241cc9'
    c.fillRect(u.x - 10, u.y - 23, 21, 3)
    c.fillStyle = u.ally ? '#92c398' : '#d99175'
    c.fillRect(u.x - 10, u.y - 23, (21 * u.hp) / (u.max || 1), 1.4)
    c.fillStyle = '#d4b371'
    c.fillRect(u.x - 10, u.y - 21, (21 * Math.max(0, u.morale)) / 100, 0.8)
  }
}
