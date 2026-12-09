import { loadSample, type Sample } from './samples'
import type { ThreeLaneBattle } from '../core/threeLaneBattle'

let context: AudioContext | undefined
let output: GainNode | undefined
let enabled = true
let lastTickAt = -Infinity
const soundGaps = { melee: 0.65, crowd: 4.5, horn: 8, signature: 2.5 } as const
type SoundGroup = keyof typeof soundGaps
const lastSound = new WeakMap<AudioContext, Partial<Record<SoundGroup, number>>>()
const cheeredBattles = new WeakSet<ThreeLaneBattle>()
export const MELEE_GAIN = 0.217

export function admitSound(ctx: AudioContext, group: SoundGroup, when: number) {
  const last = lastSound.get(ctx) ?? {}
  if (when - (last[group] ?? -Infinity) < soundGaps[group]) return false
  last[group] = when
  lastSound.set(ctx, last)
  return true
}

export function firstCaptureCheer(battle: ThreeLaneBattle) {
  if (cheeredBattles.has(battle)) return false
  cheeredBattles.add(battle)
  return true
}

export function steelLowPass(ctx: AudioContext) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 2350
  filter.Q.value = 0.67
  return filter
}

export const steelRate = () => 0.88 + Math.random() * 0.24

export function soundOn(on: boolean) {
  enabled = on
  if (on) unlock()
  if (context && output) {
    output.gain.setTargetAtTime(on ? 1 : 0, context.currentTime, 0.012)
  }
}

export function unlock() {
  if (!enabled) return
  try {
    if (!context || context.state === 'closed') {
      context = new AudioContext()
      output = context.createGain()
      output.connect(context.destination)
      lastTickAt = -Infinity
    }
    if (context.state !== 'running') void context.resume().catch(() => {})
  } catch {
    /* Audio requires a supported browser and a user gesture. */
  }
}

export function currentAudioContext() {
  return enabled ? context : undefined
}

export function soundOutput() {
  return enabled ? output : undefined
}

async function cue(sample: Sample, level: number, duration?: number, delay = 0) {
  const ctx = currentAudioContext(), bus = soundOutput()
  if (!ctx || !bus) return
  const requested = ctx.currentTime + delay
  const buffer = await loadSample(ctx, sample)
  if (currentAudioContext() !== ctx || ctx.currentTime - requested > 0.7) return
  const start = Math.max(requested, ctx.currentTime)
  if (sample === 'steel' && !admitSound(ctx, 'melee', start)) return
  const rate = sample === 'steel' ? steelRate() : 1
  const length = Math.min(duration ?? buffer.duration, buffer.duration) / rate
  const source = ctx.createBufferSource()
  const gain = ctx.createGain()
  source.buffer = buffer
  source.playbackRate.value = rate
  gain.gain.setValueAtTime(level, start)
  gain.gain.setValueAtTime(level, start + length * 0.76)
  gain.gain.linearRampToValueAtTime(0, start + length)
  source.connect(gain)
  const filter = sample === 'steel' ? steelLowPass(ctx) : undefined
  if (filter) gain.connect(filter).connect(bus)
  else gain.connect(bus)
  source.onended = () => { source.disconnect(); gain.disconnect(); filter?.disconnect() }
  source.start(start, 0, length * rate)
}

export function playWarDrum() { void cue('drum', 0.62, 1.3) }
export function playSlash() { void cue('steel', MELEE_GAIN) }
export function playBowRelease() { void cue('volley', 0.5) }
export function playArrowImpact() { void cue('impact', 0.45) }
export function playGongStamp() { void cue('gong', 0.57) }

export function playScaleTick(_step: number, delay = 0) {
  const ctx = currentAudioContext()
  if (!ctx) return
  const when = ctx.currentTime + delay
  if (when - lastTickAt < 0.15) return
  lastTickAt = when
  void cue('drum', 0.19, 0.19, delay)
}
