export function installBattleProbe() {
  const events = []
  const brokenImages = []
  const idle = new Map()
  const audioLevels = []
  const voices = []
  const heroBanners = new Set()
  const shieldTriggers = new Set()
  let maxBanners = 0
  let initialGap, fullRanks, gateWorld, prevPlayingAt
  let maxRankDraws = 0, shadowMismatches = 0, lowerTierCalls = 0
  const minActiveRanks = {}, frameIntervals = []
  const pursuitLabels = new Set(), stampLabels = new Set()
  const raidTracks = []
  const opening = { seconds: 0, routes: [], samples: 0 }
  const layout = { measured: 0, bottom: 0, violations: [] }
  const hitChecks = { measured: 0, blocked: 0 }
  let frame
  let maxIdleTicks = 0
  let cardOverlapCount = 0
  let measuredPlateFrames = 0
  let gates
  let observedGateClipping = false
  let audio
  const active = (s) => ['frontline', 'flanking', 'marching', 'raiding'].includes(s.state)

  document.addEventListener('error', (event) => {
    if (event.target instanceof HTMLImageElement) brokenImages.push(event.target.currentSrc || event.target.src)
  }, true)

  window.addEventListener('sanguo:battle-opening', ({ detail }) => {
    opening.seconds = detail.elapsed
    opening.routes = detail.routes
    opening.samples++
  })

  window.addEventListener('sanguo:battle-step', ({ detail }) => {
    frame = detail
    const { squads, tick, elapsed, pursuit } = frame
    for (const event of frame.events) events.push({ ...event, tick, elapsed, wallMs: performance.now() })
    for (const s of squads) {
      if (s.arm === 'shield' && s.stars >= 5 && active(s) && s.morale > 0 && s.troops > 0 && s.troops < s.maxTroops / 2) shieldTriggers.add(s.id)
    }
    if (tick % 6 === 0) for (const { id, state, x, z } of squads) {
      if (state === 'raiding') raidTracks.push({ id, elapsed, x, z })
    }
    const threats = squads.filter((s) => s.side === 'wei' && active(s))
    for (const squad of squads.filter((s) => s.side === 'shu')) {
      const openLane = active(squad) && !pursuit && threats.length && !threats.some((s) => s.lane === squad.lane)
      if (!openLane || squad.fighting) {
        idle.delete(squad.id)
        continue
      }
      const previous = idle.get(squad.id)
      if (!previous || Math.hypot(squad.x - previous.x, squad.z - previous.z) > 0.075) {
        idle.set(squad.id, { tick, x: squad.x, z: squad.z })
      } else maxIdleTicks = Math.max(maxIdleTicks, tick - previous.tick)
    }
  })

  const visible = (element) => element && getComputedStyle(element).visibility === 'visible' && Number(getComputedStyle(element).opacity) > 0
  function collision(a, b) {
    return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
  }

  window.addEventListener('sanguo:battle-layout', ({ detail }) => {
    const deck = document.querySelector('.b3-deck')
    if (!deck) return
    const now = performance.now()
    if (detail.tick && !frame?.winner) {
      if (prevPlayingAt !== undefined) frameIntervals.push(now - prevPlayingAt)
      prevPlayingAt = now
    }
    gateWorld = detail.gateWorld
    initialGap = detail.initialGap
    if (detail.ranks) {
      if (!detail.tick) fullRanks = detail.ranks
      maxRankDraws = Math.max(maxRankDraws, detail.ranks.draws)
      if (detail.ranks.figures !== detail.ranks.shadows) shadowMismatches++
      for (const s of frame?.squads ?? []) {
        if (s.state !== 'frontline' || s.troops < 1) continue
        const count = detail.ranks.counts[s.id]
        minActiveRanks[s.id] = Math.min(minActiveRanks[s.id] ?? Infinity, count)
      }
    }
    if (document.querySelector('.b3-unit:not([data-tier="legend"]) .b3-skill-call')) lowerTierCalls++
    for (const control of document.querySelectorAll('.b3-deck button, .b3-unit-badge, .b3-recall, [data-raid-entrance]')) {
      if (!visible(control)) continue
      const bounds = control.getBoundingClientRect()
      layout.measured++
      layout.bottom = Math.max(layout.bottom, bounds.bottom)
      if (bounds.bottom > innerHeight + 0.1 || bounds.top < -0.1 || bounds.left < -0.1 || bounds.right > innerWidth + 0.1) {
        const id = control.getAttribute('aria-label') || control.className
        if (!layout.violations.includes(id)) layout.violations.push(id)
      }
    }
    const banners = document.querySelectorAll('.b3-eye')
    maxBanners = Math.max(maxBanners, banners.length)
    for (const banner of banners) heroBanners.add(banner.dataset.hero)
    const timer = document.querySelector('.b3-pursuit-status')
    const stamp = document.querySelector('.b3-capture-stamp')
    if (timer) pursuitLabels.add(timer.textContent.trim())
    if (stamp) stampLabels.add(stamp.textContent.trim())
    const deckTop = deck.getBoundingClientRect().top
    const envelope = (corners) => ({
      left: Math.min(...corners.map((p) => p.x)), top: Math.min(...corners.map((p) => p.y)),
      right: Math.max(...corners.map((p) => p.x)), bottom: Math.max(...corners.map((p) => p.y)),
    })
    const boundaries = Object.fromEntries(Object.entries(detail.gates).map(([side, corners]) => [side, envelope(corners)]))
    const gateClipping = Object.values(boundaries).some((bounds) =>
      bounds.top <= 0 || bounds.left <= 0 || bounds.right >= innerWidth || bounds.bottom >= deckTop,
    )
    gates ??= { viewport: [innerWidth, innerHeight], deckTop, ...boundaries }
    observedGateClipping ||= gateClipping

    const plates = [...document.querySelectorAll('.b3-unit')].filter(visible).map((plate) => {
      const badge = plate.querySelector('.b3-unit-badge')
      const recall = plate.querySelector('.b3-recall')
      if (visible(recall) && getComputedStyle(recall).pointerEvents !== 'none') {
        const rect = recall.getBoundingClientRect()
        const hit = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2)
        hitChecks.measured++
        if (hit?.closest('.b3-recall') !== recall) hitChecks.blocked++
        return [badge.getBoundingClientRect(), rect]
      }
      return [badge.getBoundingClientRect()]
    })
    if (plates.length) measuredPlateFrames++
    let pairs = 0
    for (const [index, rectangles] of plates.entries()) {
      for (const other of plates.slice(index + 1)) {
        if (rectangles.some((a) => other.some((b) => collision(a, b)))) pairs++
      }
    }
    cardOverlapCount = Math.max(cardOverlapCount, pairs)
    const lastLevel = audioLevels.at(-1)
    if (audio && (!lastLevel || detail.tick - lastLevel.tick >= 12)) {
      audio.analyser.getFloatTimeDomainData(audio.samples)
      const rms = Math.sqrt(audio.samples.reduce((sum, value) => sum + value * value, 0) / audio.samples.length)
      audioLevels.push({ tick: detail.tick, rms })
    }
  })

  // Observe decoded, actually started sources. Requests alone also include preloaded samples.
  const downloads = new WeakMap(), samples = new WeakMap(), outputs = new WeakMap()
  const arrayBuffer = Response.prototype.arrayBuffer
  Response.prototype.arrayBuffer = async function (...args) {
    const bytes = await arrayBuffer.apply(this, args)
    if (this.url.includes('/audio/')) downloads.set(bytes, new URL(this.url).pathname.split('/').pop())
    return bytes
  }
  const decode = BaseAudioContext.prototype.decodeAudioData
  BaseAudioContext.prototype.decodeAudioData = async function (bytes, ...args) {
    const name = downloads.get(bytes)
    const buffer = await decode.call(this, bytes, ...args)
    if (name) samples.set(buffer, name)
    return buffer
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function (when, ...args) {
    const result = start.call(this, when, ...args)
    const file = samples.get(this.buffer)
    if (file) {
      const gain = outputs.get(this), next = outputs.get(gain)
      const filter = next instanceof BiquadFilterNode ? next : outputs.get(next)
      voices.push({ file, at: Math.max(this.context.currentTime, when || 0), rate: this.playbackRate.value,
        gain: gain?.gain.value, lowpass: filter?.type === 'lowpass' ? filter.frequency.value : undefined,
        duration: this.buffer.duration, loop: this.loop, tick: frame?.tick })
    }
    return result
  }
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (destination, ...ports) {
    const connected = connect.call(this, destination, ...ports)
    if (destination instanceof AudioNode) outputs.set(this, destination)
    if (!(destination instanceof AudioDestinationNode)) return connected
    if (!audio) {
      const { context } = this
      const input = context.createGain()
      const analyser = context.createAnalyser()
      const stream = context.createMediaStreamDestination()
      const recorder = new MediaRecorder(stream.stream, { mimeType: 'audio/webm;codecs=opus' })
      const chunks = []
      recorder.addEventListener('dataavailable', ({ data }) => { if (data.size) chunks.push(data) })
      input.connect(analyser).connect(stream)
      audio = { input, analyser, recorder, chunks, samples: new Float32Array(analyser.fftSize), startedAt: performance.now() }
      recorder.start()
    }
    connect.call(this, audio.input, ports[0] ?? 0, 0)
    return connected
  }

  window.sanguoPlaytest = {
    get frame() { return frame },
    get events() { return events },
    project(at) {
      const detail = { at }
      window.dispatchEvent(new CustomEvent('sanguo:project', { detail }))
      return detail.screen
    },
    metrics() {
      const intervals = frameIntervals.slice().sort((a, b) => a - b)
      const frames = { count: intervals.length, medianMs: intervals[Math.floor(intervals.length * 0.5)],
        p95Ms: intervals[Math.floor(intervals.length * 0.95)], over50ms: intervals.filter((time) => time > 50).length }
      return { brokenImages, gates, observedGateClipping, maxIdleTicks, cardOverlapCount, measuredPlateFrames, hitChecks,
        audioLevels, voices, heroBanners: [...heroBanners], shieldTriggers: [...shieldTriggers], maxBanners, lowerTierCalls, gateWorld,
        initialGap, fullRanks, minActiveRanks, shadowMismatches, maxRankDraws, frames,
        pursuitLabels: [...pursuitLabels], stampLabels: [...stampLabels], opening, raidTracks, layout }
    },
    finishAudio() {
      if (!audio) return null
      return new Promise((resolve, reject) => {
        audio.recorder.addEventListener('stop', () => {
          const reader = new FileReader()
          reader.onloadend = () => resolve({ startedAt: audio.startedAt, data: reader.result.split(',')[1] })
          reader.onerror = reject
          reader.readAsDataURL(new Blob(audio.chunks, { type: audio.recorder.mimeType }))
        }, { once: true })
        audio.recorder.stop()
      })
    },
  }
}
