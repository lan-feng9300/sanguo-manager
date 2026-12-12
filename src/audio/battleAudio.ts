import type { BattleEvent, Point, ThreeLaneBattle } from '../core/threeLaneBattle'
import { admitSound, currentAudioContext, firstCaptureCheer, MELEE_GAIN, soundOutput, steelLowPass, steelRate } from './sfx'
import { loadSample, samples, type Sample } from './samples'
type Voice = { source: AudioBufferSourceNode; gain: GainNode }
type Layer = 'bed' | 'field' | 'feature'
type Mix = { context: AudioContext; gain: GainNode; limiter: DynamicsCompressorNode; bed: GainNode; field: GainNode; feature: GainNode; steel: BiquadFilterNode }

export class BattleAudio {
  private disposed = false
  private readonly voices = new Set<Voice>()
  private readonly loops = new Map<string, Voice | null>()
  private readonly lastPlayed = new Map<string, number>()
  private mix?: Mix
  private generation = 0
  private intensity = 0
  private alternateSteel = false
  private priority = 0
  private priorityUntil = 0

  start() {
    const context = currentAudioContext(), output = soundOutput()
    if (!context || !output || this.mix || this.disposed) return
    const gain = context.createGain()
    const limiter = context.createDynamicsCompressor()
    gain.gain.value = 0.83
    limiter.threshold.value = -14
    limiter.ratio.value = 3
    gain.connect(limiter).connect(output)
    const bed = context.createGain(), field = context.createGain(), feature = context.createGain()
    for (const bus of [bed, field, feature]) bus.connect(gain)
    const steel = steelLowPass(context)
    steel.connect(field)
    this.mix = { context, gain, limiter, bed, field, feature, steel }
    this.loop('wind', 'wind', 0.34)
    this.loop('drum', 'drum', 0.4)
    for (const sample of samples) void loadSample(context, sample)
  }

  private async play(sample: Sample, volume: number, at?: Point, key?: string, duration?: number, layer: Layer = 'field') {
    const mix = this.mix
    if (!mix) return
    const { context } = mix
    const requested = context.currentTime
    const generation = this.generation
    const buffer = await loadSample(context, sample)
    if (this.generation !== generation || (key ? !this.loops.has(key) : context.currentTime - requested > 0.65)) return
    const steel = sample === 'steel' || sample === 'steelAlt'
    const signature = sample === 'skillDrum' || sample === 'blade'
    const group = steel ? 'melee' : sample === 'shout' ? 'crowd' : sample === 'horn' ? 'horn' : signature ? 'signature' : undefined
    const start = context.currentTime
    if (group && !admitSound(context, group, start)) return
    if (sample === 'horn') this.foreground(2, 0.72)
    if (signature && !this.foreground(3, 0.7)) return
    const source = context.createBufferSource()
    const gain = context.createGain()
    const pan = context.createStereoPanner()
    const voice = { source, gain }
    source.buffer = buffer
    if (steel) source.playbackRate.value = steelRate()
    source.loop = key !== undefined
    pan.pan.value = at ? Math.max(-0.7, Math.min(0.7, at.x / 25)) : 0
    gain.gain.value = source.loop ? 0 : volume
    source.connect(gain).connect(pan).connect(steel ? mix.steel : mix[layer])
    source.onended = () => {
      this.voices.delete(voice)
      source.disconnect()
      gain.disconnect()
      pan.disconnect()
    }
    this.voices.add(voice)
    if (key) {
      this.loops.set(key, voice)
      if (key === 'drum') this.score(voice)
      else gain.gain.setTargetAtTime(volume, context.currentTime, .32)
    }
    source.start(start, 0, duration)
  }

  private cue(sample: Sample, volume: number, gap: number, at?: Point, duration?: number, layer: Layer = 'field') {
    const now = this.mix?.context.currentTime
    const key = layer + '/' + sample
    if (now === undefined || now - (this.lastPlayed.get(key) ?? -Infinity) < gap) return
    this.lastPlayed.set(key, now)
    void this.play(sample, volume, at, undefined, duration, layer)
  }

  private loop(key: string, sample: Sample, level: number, at?: Point) {
    if (this.loops.has(key)) return
    this.loops.set(key, null)
    void this.play(sample, level, at, key, undefined, sample === 'fire' ? 'feature' : 'bed')
  }

  private fade(key: string, seconds: number) {
    const voice = this.loops.get(key)
    this.loops.delete(key)
    if (!voice || !this.mix) return
    const now = this.mix.context.currentTime
    voice.gain.gain.setTargetAtTime(0, now, seconds / 5)
    voice.source.stop(now + seconds)
  }

  private foreground(priority: number, seconds: number) {
    if (!this.mix) return false
    const now = this.mix.context.currentTime
    if (now < this.priorityUntil && priority < this.priority) return false
    this.priority = priority
    this.priorityUntil = now + seconds
    for (const [bus, level] of [[this.mix.field, priority >= 3 ? 0.32 : 0.54], [this.mix.bed, 0.78]] as const) {
      bus.gain.cancelScheduledValues(now)
      bus.gain.setTargetAtTime(level, now, 0.025)
      bus.gain.setTargetAtTime(1, this.priorityUntil, 0.19)
    }
    return true
  }

  event(event: BattleEvent, game: ThreeLaneBattle) {
    if (!this.mix) return
    switch (event.kind) {
      case 'signature': {
        if (game.unit(event.unitId)?.stars === 7) {
          const sample = event.skill === 'pierce' || event.skill === 'glaive' ? 'blade' : 'skillDrum'
          this.cue(sample, 0.76, 0, event.at, undefined, 'feature')
        } else if (this.foreground(2, 0.42)) {
          const sample = event.skill === 'volley' ? 'volley' : event.skill === 'shield' ? 'gong' : 'drum'
          this.cue(sample, 0.56, 0.42, event.at, sample === 'drum' ? 0.72 : undefined, 'feature')
        }
        break
      }
      case 'march':
        if (event.side === 'shu') this.cue('horn', 0.65, 0, event.at, undefined, 'feature')
        break
      case 'withdraw': this.cue('gong', 0.71, 0.44, event.at, undefined, 'feature'); break
      case 'volley':
        // The signature owns the golden volley sound, including multi-target shots.
        if (!event.gold) this.cue('volley', 0.46, 0.28, event.from)
        break
      case 'clash':
        if (event.ranged) this.cue('impact', 0.37, 0.28, event.at)
        else {
          this.alternateSteel = !this.alternateSteel
          this.cue(this.alternateSteel ? 'steel' : 'steelAlt', MELEE_GAIN, 0.65, event.at)
        }
        break
      case 'enemy-warning':
        this.cue('horn', 0.68, 0, event.at, undefined, 'feature')
        break
      case 'enemy-strike': this.cue('drum', 0.71, 0.45, event.at, 1.18, 'feature'); break
      case 'activate':
        if (event.zone.spell === 'fire') {
          this.foreground(2, 0.72)
          this.cue('drum', 0.52, 0.5, event.zone.point, 0.68, 'feature')
          this.loop('fire-' + event.zone.id, 'fire', 0.76, event.zone.point)
        }
        break
      case 'charge':
      case 'turn':
      case 'flank':
        this.cue('shout', 0.4, 4.5, event.at)
        break
      case 'objective':
        if (event.phase === 'flag') this.cue('gong', .58, .5, undefined, 1.9, 'feature')
        break
      case 'pursuit':
        this.foreground(3, 1.1)
        this.cue('shout', 0.44, 4.5, event.at)
        break
      case 'seal': this.cue('drum', 0.7, 0.5, event.at, 1.35, 'feature'); break
      case 'capture':
        if (!firstCaptureCheer(game)) break
        this.foreground(4, 1.4)
        this.cue('capture', 0.83, 0, event.at, undefined, 'feature')
        break
      case 'victory':
        this.cue('gong', 0.65, 0.3, event.at, undefined, 'feature')
        for (const key of this.loops.keys()) this.fade(key, 2.25)
        break
    }
  }

  private score(drum: Voice) {
    const now = drum.source.context.currentTime
    drum.gain.gain.setTargetAtTime(.4 + .06 * this.intensity, now, .38)
    drum.source.playbackRate.setTargetAtTime(1 + .052 * this.intensity, now, .6)
  }

  update(game: ThreeLaneBattle, pressure?: 'siege' | 'critical') {
    if (!this.mix) return
    const intensity = game.winner ? 0 : game.pursuit ? 3 : pressure === 'critical' ? 2 : pressure === 'siege' ? 1 : 0
    if (this.intensity !== intensity) {
      this.intensity = intensity
      const drum = this.loops.get('drum')
      if (drum) this.score(drum)
    }
    for (const key of this.loops.keys()) {
      if (key.startsWith('fire-') && !game.zones.some((zone) => key === 'fire-' + zone.id)) this.fade(key, 0.58)
    }
  }

  reset() {
    this.generation++
    this.priority = this.priorityUntil = 0
    this.intensity = 0
    this.alternateSteel = false
    this.loops.clear()
    this.lastPlayed.clear()
    for (const voice of this.voices) voice.source.stop()
    this.voices.clear()
    this.mix?.gain.disconnect()
    this.mix?.bed.disconnect()
    this.mix?.field.disconnect()
    this.mix?.feature.disconnect()
    this.mix?.steel.disconnect()
    this.mix?.limiter.disconnect()
    this.mix = undefined
  }

  dispose() {
    this.disposed = true
    this.reset()
  }
}
