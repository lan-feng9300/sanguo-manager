import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { audioCheck, verifyVideo } from './playtest/battle3d-media.mjs'
import { installBattleProbe } from './playtest/battle3d-probe.mjs'
import { measureCommanderDesk } from './playtest/commander-desk.mjs'

const dir = resolve(process.env.PLAYTEST_OUTPUT ?? 'artifacts/playtests/epic-scale')
const url = new URL('/?show=battle3d&playtest=1', process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5182')
const viewport = { width: 1280, height: 720 }
const record = process.env.PLAYTEST_RECORD !== '0'
const raw = await mkdtemp(join(tmpdir(), 'sanguo-epic-'))
const path = (name) => join(dir, name)
const fixed = (n) => Number(n.toFixed(3))
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PLAYTEST_BROWSER ?? 'chrome', headless: true,
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'] })
const context = await browser.newContext({ viewport, deviceScaleFactor: 1, recordVideo: record ? { dir: raw, size: viewport } : undefined })
await context.addInitScript(installBattleProbe)
const page = await context.newPage(), video = page.video()
page.setDefaultTimeout(12000)
const errors = [], failedResources = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('requestfailed', (r) => { if (r.failure()?.errorText !== 'net::ERR_ABORTED') failedResources.push(r.url()) })
page.on('response', (r) => { if (r.status() >= 400) failedResources.push(r.status() + ' ' + r.url()) })

const waitTime = (seconds) => page.waitForFunction((t) => window.sanguoPlaytest.frame?.elapsed >= t, seconds, { timeout: 30000 })
const waitCue = (kind, id) => page.waitForFunction(([k, id]) => window.sanguoPlaytest.events.some((e) => e.kind === k && (!id || e.unitId === id)),
  [kind, id], { timeout: 40000 })
const frame = () => page.evaluate(() => window.sanguoPlaytest.frame)
const metrics = () => page.evaluate(() => window.sanguoPlaytest.metrics())
async function center(locator) {
  const rect = await locator.boundingBox()
  assert.ok(rect, '操作目标应可见')
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}
async function drag(from, where) {
  const start = await center(from)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  const to = await where()
  await page.mouse.move(to.x, to.y, { steps: 3 })
  await page.mouse.up()
}
const plate = (id) => page.locator('[data-unit="' + id + '"]')
const reserve = (i) => page.locator('[data-reserve-seat="' + i + '"]:enabled')
const lane = (id) => page.locator('[data-terrain-lane="' + id + '"]')
const order = (name, value) => page.getByRole('group', { name, exact: true }).locator('[data-order="' + value + '"]').click()
async function fire(at) {
  await drag(page.locator('.b3-tactic.fire:enabled'), () => page.evaluate((p) => window.sanguoPlaytest.project(p), at))
}
async function fireOn(id) {
  const s = (await frame()).squads.find((s) => s.side === 'wei' && s.lane === id && s.state === 'frontline')
  assert.ok(s, '火墙应瞄准仍在场的敌军')
  await fire({ x: s.x, z: s.z })
}

const report = {}
let audio, failure, drumAt, endAt, deckAt
try {
  if (record) {
    const cdp = await context.newCDPSession(page)
    const { windowId } = await cdp.send('Browser.getWindowForTarget')
    await cdp.send('Browser.setContentsSize', { windowId, ...viewport })
    await cdp.detach()
  }
  await page.goto(url.href)
  const drum = page.getByRole('button', { name: '鸣鼓开战' })
  await drum.waitFor()
  await page.waitForFunction(() => window.sanguoPlaytest.metrics().measuredPlateFrames > 3)
  report.desk = await measureCommanderDesk(page)
  assert.equal((await frame()).tick, 0)
  assert.equal(await page.locator('.b3-unit.wei, .b3-advantages').count(), 0)
  assert.ok((await frame()).squads.every(({ side }) => side === 'shu'))
  assert.equal(await page.getByRole('button', { name: /暂停/ }).count(), 0)
  drumAt = await page.evaluate(() => performance.now())
  await drum.click()
  await page.locator('.b3-unit.wei').first().waitFor()
  await page.waitForFunction(() => Number.isFinite(window.sanguoPlaytest.metrics().initialGap?.fraction))
  const initial = await metrics()
  report.gap = initial.initialGap
  assert.ok(report.gap.fraction >= 0.4 && report.gap.fraction <= 0.45, '以最靠近中线的小兵投影边缘测量中央空地')
  report.openingRanks = initial.fullRanks
  assert.ok(report.openingRanks.figures >= 200 && report.openingRanks.draws <= 9)
  const tiers = await page.locator('.b3-unit').evaluateAll((nodes) => nodes.map((n) => ({
    id: n.dataset.unit, side: n.classList.contains('shu') ? 'shu' : 'wei', tier: n.dataset.tier, stars: Number(n.dataset.stars),
    portraitPx: n.querySelector('.b3-portrait')?.getBoundingClientRect().width ?? 0,
    smallBadge: !!n.querySelector('.b3-arm-badge'), bars: n.querySelectorAll('.b3-vitals i').length,
    title: n.querySelector('.b3-unit-badge').title,
  })))
  report.tiers = tiers
  for (const side of ['shu', 'wei']) assert.deepEqual(tiers.filter((t) => t.side === side).map((t) => t.stars).sort(), [4, 5, 6, 7, 7])
  assert.deepEqual(new Set(tiers.map((t) => t.tier)), new Set(['legend', 'bronze', 'line', 'prospect']))
  const full = tiers.find((t) => t.tier === 'legend').portraitPx
  for (const unit of tiers) {
    assert.equal(unit.bars, unit.stars <= 4 ? 2 : 3)
    assert.equal(unit.smallBadge, unit.stars <= 4)
    if (unit.smallBadge) assert.equal(unit.portraitPx, 0)
    if (unit.tier === 'bronze') assert.ok(Math.abs(unit.portraitPx / full - 0.8) < 0.005)
  }
  await page.screenshot({ path: path('sanguo-epic-standoff.png'), fullPage: true })

  // Check the small officer's independent recall hit target under an actual mouse.
  const youth = plate('chen-dao'), gong = youth.getByRole('button', { name: '鸣金撤防 陈到' })
  await youth.locator('.b3-unit-badge').hover()
  report.hoverGong = await gong.evaluate((n) => {
    const r = n.getBoundingClientRect()
    return getComputedStyle(n).pointerEvents === 'auto' && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.b3-recall') === n
  })
  assert.equal(report.hoverGong, true)
  await page.mouse.move(632, 126)
  await waitTime(5.2)
  await order('左翼', 'push')
  await order('中军', 'attack')
  await waitTime(6.2)
  await drag(reserve(0), () => center(plate('huang-zhong').locator('.b3-unit-badge')))
  await waitTime(7.1)
  await fireOn('mid')
  await waitCue('rally', 'zhao-yun')
  deckAt = await page.evaluate(() => performance.now())
  await page.screenshot({ path: path('01-赵云到阵.png') })
  await waitTime(10.6)
  await page.getByRole('button', { name: '1.5×', exact: true }).click()
  await waitTime(12.2)
  await fireOn('bot')
  await waitTime(23)
  await drag(reserve(1), () => center(lane('mid')))
  await waitTime(24.7)
  await order('左翼', 'attack')
  await order('右翼', 'attack')
  assert.equal(await reserve(2).getAttribute('data-reserve-officer'), 'jiang-wei')
  assert.match(await reserve(2).innerText(), /100%/)
  await drag(reserve(2), () => center(lane('bot')))
  await waitCue('march', 'jiang-wei')
  report.jiangWeiDispatched = true
  await waitTime(34)
  await fireOn('top')
  await youth.locator('.b3-recall').evaluate((n) => n.blur())
  await page.mouse.move(632, 126)
  await waitCue('danger', 'chen-dao')
  await page.waitForFunction(() => document.querySelector('[data-unit="chen-dao"]')?.dataset.unitDanger === 'true')
  const hit = await center(gong)
  report.dangerGong = await page.evaluate((p) => document.elementFromPoint(p.x, p.y)?.closest('.b3-recall')?.getAttribute('aria-label'), hit)
  assert.equal(report.dangerGong, '鸣金撤防 陈到')
  await page.mouse.click(hit.x, hit.y)
  await waitCue('withdraw', 'chen-dao')
  await waitCue('pursuit')
  await fire(initial.gateWorld.wei)
  await waitCue('capture')
  await page.locator('[data-battle-phase="finished"]').waitFor({ timeout: 16000 })
  endAt = await page.evaluate(() => performance.now())
  const final = await frame(), data = await metrics()
  const events = await page.evaluate(() => window.sanguoPlaytest.events)
  const cue = (kind, unit) => events.find((e) => e.kind === kind && (!unit || e.unitId === unit))
  const melee = events.find((e) => e.kind === 'clash' && !e.ranged), launch = cue('march', 'zhao-yun'), arrival = cue('rally', 'zhao-yun')
  const trouble = cue('danger', 'chen-dao'), recall = cue('withdraw', 'chen-dao')
  Object.assign(report, {
    firstVolley: cue('volley').elapsed, firstMelee: melee.elapsed, firstMeleeWallSec: fixed((melee.wallMs - drumAt) / 1000),
    marchSec: fixed((arrival.tick - launch.tick) / 30), marchWallSec: fixed((arrival.wallMs - launch.wallMs) / 1000),
    marshalAt: launch.at, reactionSec: fixed((recall.tick - trouble.tick) / 30), minActiveRanks: data.minActiveRanks,
    frameTiming: data.frames, soldierDraws: data.maxRankDraws, shadowMismatches: data.shadowMismatches,
    battleSec: fixed(final.elapsed), realBattleSec: fixed((endAt - drumAt) / 1000), winner: final.winner,
    captures: events.filter((e) => e.kind === 'capture').map(({ unitId, method }) => ({ unitId, method })),
    flanks: events.filter((e) => e.kind === 'flank' && e.side === 'shu').length,
    pursuitSec: (final.tick - final.pursuit.startTick) / 30, maxFlankIdleSec: fixed(data.maxIdleTicks / 30),
    heroBanners: data.heroBanners, maxBanners: data.maxBanners, lowerTierCalls: data.lowerTierCalls,
    overlap: data.cardOverlapCount, gatesClipped: data.observedGateClipping, recallHitTests: data.hitChecks,
    layout: data.layout, brokenImages: data.brokenImages,
  })
  report.audio = audioCheck(data, final.tick)
  assert.ok(report.firstMelee >= 4 && report.firstMelee <= 5 && report.firstVolley < report.firstMelee)
  assert.ok(report.marchSec >= 2.6 && report.marchSec <= 3.2 && report.marchWallSec >= 2.55 && report.marchWallSec <= 3.25)
  assert.deepEqual(launch.at, initial.gateWorld.shu)
  assert.ok(report.reactionSec < 2.5 && !final.squads.find((s) => s.id === 'chen-dao').casualty)
  assert.ok(data.minActiveRanks['chen-dao'] < initial.fullRanks.counts['chen-dao'] / 2)
  assert.equal(report.shadowMismatches, 0)
  assert.ok(data.frames.medianMs < 34 && data.frames.p95Ms < 42, '演武录制时亦须流畅')
  assert.equal(data.maxBanners, 1)
  assert.equal(data.lowerTierCalls, 0)
  assert.ok(data.heroBanners.length > 0 && data.heroBanners.every((id) => final.squads.find((s) => s.id === id)?.stars === 7))
  assert.ok(report.flanks > 0 && report.maxFlankIdleSec <= 3 && report.pursuitSec === 8)
  assert.ok(report.captures.some((e) => e.method === 'fire'))
  assert.equal(report.winner, 'shu')
  assert.equal(data.cardOverlapCount, 0)
  assert.equal(data.hitChecks.blocked, 0)
  assert.equal(data.observedGateClipping, false)
  assert.deepEqual(data.layout.violations, [])
  assert.deepEqual(data.brokenImages, [])
  assert.deepEqual(failedResources, [])
  assert.deepEqual(errors, [])
  await page.waitForTimeout(500)
} catch (error) {
  failure = error
  console.error(error)
  await page.screenshot({ path: path('diagnostic.png') }).catch(() => {})
  const diagnostic = await page.evaluate(() => ({ frame: window.sanguoPlaytest?.frame, events: window.sanguoPlaytest?.events,
    metrics: window.sanguoPlaytest?.metrics() })).catch(() => ({}))
  await writeFile(path('diagnostic.json'), JSON.stringify(diagnostic))
} finally {
  if (record) audio = await page.evaluate(() => window.sanguoPlaytest?.finishAudio()).catch(() => null)
  await context.close()
  await browser.close()
  try {
    if (record && !failure) {
      assert.ok(video && audio)
      const rawVideo = await video.path(), audioPath = join(raw, 'mix.webm'), finalVideo = path('sanguo-epic-scale-playtest.webm')
      await writeFile(audioPath, Buffer.from(audio.data, 'base64'))
      const start = Math.max(0, drumAt / 1000 - 0.35)
      const length = Math.max(35, Math.min(44.8, (endAt - drumAt) / 1000 + 0.8))
      const offset = audio.startedAt / 1000 - start
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', String(start), '-i', rawVideo, '-i', audioPath,
        '-filter_complex', '[1:a]atrim=start=' + Math.max(0, -offset) + ',asetpts=PTS-STARTPTS,adelay=' +
          Math.round(Math.max(0, offset) * 1000) + ':all=1,apad[mix]', '-map', '0:v:0', '-map', '[mix]', '-t', String(length),
        '-c:v', 'libvpx-vp9', '-crf', '26', '-b:v', '0', '-cpu-used', '5', '-row-mt', '1', '-threads', '4', '-c:a', 'libopus', finalVideo])
      report.video = verifyVideo(finalVideo, path('01-赵云到阵.png'), (deckAt - drumAt) / 1000 + 0.4)
      assert.ok(report.video.durationSec >= 35 && report.video.durationSec <= 45)
      report.video.includesResult = report.realBattleSec + 0.35 < report.video.durationSec
    }
  } catch (error) { failure = error; console.error(error) }
  await rm(raw, { recursive: true, force: true })
  Object.assign(report, { passed: !failure, consoleErrors: errors.length, errors, failedResources, failure: failure?.message })
  await writeFile(path('telemetry.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ passed: report.passed, firstMelee: report.firstMelee, marchSec: report.marchSec,
    figures: report.openingRanks?.figures, performance: report.frameTiming, video: report.video, failure: report.failure }))
  if (failure) process.exitCode = 1
}
