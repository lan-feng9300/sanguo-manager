// Keep the original URLs usable by older builds while preferring the battle sound set.
const files = {
  wind: ['field-wind.mp3'],
  drum: ['drum_loop.mp3', 'war-drum.mp3'],
  skillDrum: ['skill_drum.mp3'],
  blade: ['blade_whoosh.mp3'],
  horn: ['horn_charge.mp3', 'camp-horn.mp3'],
  gong: ['gong_retreat.mp3', 'withdraw-gong.mp3'],
  steel: ['clash.mp3', 'steel-clash.mp3'],
  steelAlt: ['steel-clash-alt.mp3', 'clash.mp3'],
  fire: ['fire_wall.mp3', 'campfire.mp3'],
  volley: ['arrow_volley.mp3'],
  impact: ['arrow_hit.mp3'],
  shout: ['battle-shout.mp3'],
  capture: ['capture_cheer.mp3'],
} as const
export type Sample = keyof typeof files
export const samples = Object.keys(files) as Sample[]
const decoded = new WeakMap<AudioContext, Map<Sample, Promise<AudioBuffer>>>()

// Two low passes on white noise. Only the ambience, fire and drum get sustained loops.
function muffledNoise(context: AudioContext, sample: Sample) {
  const ambient = sample === 'wind' || sample === 'fire'
  const drum = sample === 'drum' || sample === 'skillDrum'
  const duration = ambient ? 3.2 : sample === 'drum' ? 3.4 : drum ? 0.7 : 0.24
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate)
  const data = buffer.getChannelData(0)
  const cutoff = sample === 'fire' ? 240 : ambient ? 170 : 115
  const alpha = 1 - Math.exp(-2 * Math.PI * cutoff / context.sampleRate)
  let a = 0, b = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / context.sampleRate
    a += alpha * (Math.random() * 2 - 1 - a)
    b += alpha * (a - b)
    const beat = drum ? t % 1.7 : t
    const envelope = ambient ? 0.34 * Math.min(1, t * 6, (duration - t) * 6)
      : 1.8 * Math.min(1, beat * 95) * Math.exp(-beat * 14)
    data[i] = b * envelope
  }
  return buffer
}

async function decode(context: AudioContext, sample: Sample) {
  const controller = new AbortController()
  const deadline = setTimeout(() => controller.abort(), 4000)
  try {
    for (const file of files[sample]) {
      try {
        const response = await fetch(import.meta.env.BASE_URL + 'audio/' + file, { signal: controller.signal })
        if (response.ok) return await context.decodeAudioData(await response.arrayBuffer())
      } catch {
        // Vite may also return the app's HTML for a missing asset.
        if (controller.signal.aborted) break
      }
    }
  } finally {
    clearTimeout(deadline)
  }
  return muffledNoise(context, sample)
}

export function loadSample(context: AudioContext, sample: Sample) {
  let bank = decoded.get(context)
  if (!bank) {
    bank = new Map()
    decoded.set(context, bank)
  }
  let pending = bank.get(sample)
  if (!pending) {
    pending = decode(context, sample)
    bank.set(sample, pending)
  }
  return pending
}
