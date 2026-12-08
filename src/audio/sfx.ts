let ctx: AudioContext | undefined
let enabled = true
export function soundOn(on: boolean) {
  enabled = on
  if (on) unlock()
}
export function unlock() {
  if (!enabled) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  } catch {
    /* Silent mode when Web Audio is unavailable. */
  }
}
function tone(
  freq: number,
  end: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
  delay = 0,
) {
  if (!enabled || !ctx) return
  const at = ctx.currentTime + delay,
    o = ctx.createOscillator(),
    g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, at)
  o.frequency.exponentialRampToValueAtTime(end, at + duration)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(volume, at + 0.009)
  g.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  o.connect(g).connect(ctx.destination)
  o.start(at)
  o.stop(at + duration + 0.01)
  return o
}
function noise(
  filter: BiquadFilterType,
  start: number,
  end: number,
  duration: number,
  volume: number,
) {
  if (!enabled || !ctx) return
  const buf = ctx.createBuffer(
      1,
      Math.ceil(ctx.sampleRate * duration),
      ctx.sampleRate,
    ),
    data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = ctx.createBufferSource(),
    f = ctx.createBiquadFilter(),
    g = ctx.createGain(),
    t = ctx.currentTime
  f.type = filter
  f.frequency.setValueAtTime(start, t)
  f.frequency.exponentialRampToValueAtTime(end, t + duration)
  g.gain.setValueAtTime(volume, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  src.buffer = buf
  src.connect(f).connect(g).connect(ctx.destination)
  src.start()
}
export function playWarDrum() {
  tone(120, 42, 0.58, 0.38)
  noise('lowpass', 820, 90, 0.25, 0.2)
}
export function playSlash() {
  noise('bandpass', 6700, 720, 0.35, 0.35)
  tone(1400, 420, 0.16, 0.035, 'triangle')
}
export function playScaleTick(step: number, delay = 0) {
  const n = Math.max(0, Math.floor(step)) % 15,
    f = 261.63 * [1, 1.125, 1.25, 1.5, 1.667][n % 5] * 2 ** Math.floor(n / 5)
  tone(f, f, 0.42, 0.13, 'sine', delay)
  tone(f * 2, f * 2, 0.2, 0.04, 'sine', delay)
}
export function playGongStamp() {
  if (!ctx || !enabled) return
  const t = ctx.currentTime
  for (const [i, r] of [1, 1.48, 2.36, 3.87, 5.14].entries()) {
    const base = 112 * r,
      o = tone(base * 0.94, base, 2.3 - i * 0.22, 0.18 / (i + 1))
    if (o) {
      const mod = ctx.createOscillator(),
        g = ctx.createGain()
      mod.frequency.value = base * 1.43
      g.gain.setValueAtTime(35, t)
      g.gain.exponentialRampToValueAtTime(0.1, t + 1.8)
      mod.connect(g).connect(o.frequency)
      mod.start()
      mod.stop(t + 2)
    }
  }
  noise('lowpass', 2200, 120, 0.4, 0.12)
}
