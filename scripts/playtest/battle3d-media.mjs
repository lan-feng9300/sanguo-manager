import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const fixed = (value) => Number(value.toFixed(3))

export function audioCheck(metrics, endTick) {
  const audible = metrics.audioLevels.filter(({ tick }) => tick >= 45 && tick <= endTick - 15)
  assert.ok(audible.length > 60)
  assert.equal(audible.filter(({ rms }) => rms < 0.001).length, 0)
  const voices = metrics.voices
  const heard = new Set(voices.map((v) => v.file))
  for (const name of ['field-wind', 'drum_loop', 'horn_charge', 'gong_retreat', 'fire_wall', 'arrow_volley', 'capture_cheer']) {
    assert.ok(heard.has(name + '.mp3'), '应实际听到 ' + name)
  }
  const gaps = {}
  for (const [name, files, minimum] of [
    ['melee', ['clash.mp3', 'steel-clash-alt.mp3', 'steel-clash.mp3'], 0.65],
    ['crowd', ['battle-shout.mp3'], 4.5],
    ['horn', ['horn_charge.mp3'], 8],
    ['signature', ['skill_drum.mp3', 'blade_whoosh.mp3'], 2.5],
  ]) {
    const group = voices.filter((v) => files.includes(v.file))
    assert.ok(group.length >= 2, name)
    const gap = Math.min(...group.slice(1).map((v, i) => v.at - group[i].at))
    assert.ok(gap >= minimum - 1e-6, name + '音效触发未遵守节流')
    gaps[name] = fixed(gap)
    if (name === 'melee') assert.ok(group.every((v) => Math.abs(v.gain - 0.217) < 0.001 && v.lowpass === 2350 && v.rate >= 0.88 && v.rate <= 1.12))
  }
  assert.equal(voices.filter((v) => v.file === 'capture_cheer.mp3').length, 1)
  return { samples: audible.length, silent: 0, files: [...heard], minGapsSec: gaps, captureCheer: 1 }
}

export function verifyVideo(path, reference, deckSec) {
  const inspected = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height',
    '-of', 'json', path], { encoding: 'utf8' }))
  assert.ok(inspected.streams.some((stream) => stream.codec_type === 'audio'))
  const video = inspected.streams.find((stream) => stream.codec_type === 'video')
  assert.deepEqual([video.width, video.height], [1280, 720])
  const pixels = (file, seek) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error',
    ...seek, '-i', file, '-an', '-frames:v', '1', '-vf', 'crop=1280:72:0:648,scale=160:9:flags=area',
    '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'])
  const encoded = pixels(path, ['-ss', String(deckSec)])
  const expected = pixels(reference, [])
  assert.equal(encoded.length, 160 * 9 * 3)
  const deckMeanError = encoded.reduce((sum, sample, i) => sum + Math.abs(sample - expected[i]), 0) / expected.length
  assert.ok(deckMeanError < 13, '录像底栏被裁切或填黑，平均色差 ' + deckMeanError)
  return { durationSec: Number(inspected.format.duration), width: video.width, height: video.height, deckMeanError: fixed(deckMeanError) }
}
