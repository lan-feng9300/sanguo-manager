import { currentAudioContext, soundOutput } from './sfx'
import { loadSample, type Sample } from './samples'

export function yardAudio(riding: boolean, quiet: boolean) {
  const context = currentAudioContext(), out = soundOutput()
  if (!context || !out || document.hidden) return
  const sources = new Set<AudioBufferSourceNode>()
  let stopped = false
  async function play(sample: Sample, volume: number, rate: number, delay = 0) {
    if (!context || !out || document.hidden) return
    const buffer = await loadSample(context, sample)
    if (stopped || document.hidden || currentAudioContext() !== context) return
    const sound = context.createBufferSource()
    const gain = context.createGain()
    sound.buffer = buffer
    sound.loop = sample === 'wind'
    sound.playbackRate.value = rate
    gain.gain.value = volume
    sound.connect(gain).connect(out)
    sound.onended = () => { sources.delete(sound); sound.disconnect(); gain.disconnect() }
    sources.add(sound)
    sound.start(context.currentTime + delay)
  }
  void play('wind', .15, 1)
  const beat = window.setInterval(() => {
    if (quiet) return
    void play('skillDrum', .16, .95)
    if (riding) {
      for (let n = 0; n < 5; n++) {
        void play('impact', .087, .54, n * .42)
        void play('impact', .061, .63, n * .42 + .14)
      }
    }
  }, 2600)
  return () => {
    stopped = true
    clearInterval(beat)
    sources.forEach(sound => sound.stop())
  }
}
