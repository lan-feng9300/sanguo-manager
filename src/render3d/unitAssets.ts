import * as T from 'three'
import type { Arm } from '../core/threeLaneBattle'

const files = {
  shield: 'infantry_shield',
  spear: 'infantry_spear',
  archer: 'archer',
  cavalry: 'cavalry_zhaoyun',
} as const

type Sheet = keyof typeof files
const sheets: Record<Arm, Sheet> = {
  shield: 'shield',
  spear: 'spear',
  infantry: 'spear',
  archer: 'archer',
  lightCavalry: 'cavalry',
  spearCavalry: 'cavalry',
}

export const FIELD_PAINTING = '/art/battlefield-plain.jpg'

async function readImage(url: string) {
  const img = new Image()
  img.src = url
  await img.decode()
  return img
}

function cutout(img: HTMLImageElement) {
  const work = document.createElement('canvas')
  const w = work.width = 512, h = work.height = Math.round(512 * img.height / img.width)
  const ctx = work.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, w, h)
  const frame = ctx.getImageData(0, 0, w, h), pixels = frame.data
  const seen = new Uint8Array(w * h), queue = new Int32Array(w * h)
  let head = 0, tail = 0
  // Remove white connected to the canvas border. White armour inside the figure stays opaque.
  function visit(index: number) {
    if (seen[index]) return
    seen[index] = 1
    const p = 4 * index, light = Math.min(pixels[p], pixels[p + 1], pixels[p + 2])
    if (light < 207) return
    const alpha = Math.max(0, Math.min(1, (251 - light) / 44))
    pixels[p + 3] = Math.round(255 * alpha)
    if (alpha > 0) {
      for (let channel = 0; channel < 3; channel++) {
        pixels[p + channel] = (pixels[p + channel] - 255 * (1 - alpha)) / alpha
      }
    }
    queue[tail++] = index
  }
  for (let x = 0; x < w; x++) {
    visit(x)
    visit((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    visit(y * w)
    visit(y * w + w - 1)
  }
  while (head < tail) {
    const index = queue[head++]
    if (index % w) visit(index - 1)
    if (index % w < w - 1) visit(index + 1)
    if (index >= w) visit(index - w)
    if (index < w * (h - 1)) visit(index + w)
  }
  let left = w, right = 0, top = h, bottom = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels[(y * w + x) * 4 + 3] < 120) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  ctx.putImageData(frame, 0, 0)
  if (right <= left || bottom <= top) return work
  const crop = document.createElement('canvas')
  crop.width = right - left + 9
  crop.height = bottom - top + 9
  crop.getContext('2d')!.drawImage(work, 4 - left, 4 - top)
  return crop
}

export async function loadArmyAssets() {
  const results = await Promise.allSettled((Object.keys(files) as Sheet[]).map(async (sheet) => {
    const canvas = cutout(await readImage('/art/units/' + files[sheet] + '.jpg'))
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    return { sheet, map, image: canvas.toDataURL('image/png'), ratio: canvas.width / canvas.height }
  }))
  const available = results.flatMap((r) => r.status === 'fulfilled' ? [r.value] : [])
  const fallback = available[0]
  if (!fallback) throw new Error('兵种画册无法载入')
  const [terrain, woodland] = await Promise.all([
    readImage(FIELD_PAINTING).catch(() => undefined),
    readImage('/art/battle3d/woodland.webp').catch(() => undefined),
  ])
  return {
    terrain,
    woodland,
    sprite(arm: Arm) {
      return available.find((art) => art.sheet === sheets[arm]) ?? fallback
    },
    dispose() {
      available.forEach(({ map }) => map.dispose())
    },
  }
}

export type ArmyAssets = Awaited<ReturnType<typeof loadArmyAssets>>
