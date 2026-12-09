import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { chromium } from 'playwright'
import { installBattleProbe } from './playtest/battle3d-probe.mjs'
import { measureCommanderDesk } from './playtest/commander-desk.mjs'

const output = resolve(process.env.PLAYTEST_OUTPUT ?? 'artifacts/playtests/milestone1')
const url = new URL('/?show=battle3d&playtest=1', process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5182')
const viewport = { width: 1280, height: 720 }
const record = process.env.PLAYTEST_RECORD !== '0'
const raw = join(output, 'recording')
const consoleErrors = []
const failedResources = []
const screenshots = []
const actions = []
const laneNames = { top: '左翼', mid: '中军', bot: '右翼' }
const line = (s) => s.state === 'frontline' || s.state === 'flanking'
const clock = (seconds) => Number(seconds.toFixed(3))

await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.PLAYTEST_BROWSER ?? 'chrome',
  headless: true,
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'],
})
const layouts = []
// Keep resolution changes out of the recorded 720p match.
const layoutPage = await browser.newPage()
try {
  await layoutPage.goto(url.href)
  await layoutPage.getByRole('button', { name: '鸣鼓开战' }).waitFor()
  await layoutPage.waitForFunction(() => [...document.querySelectorAll('.b3-card-art img')].every((img) => img.complete))
  for (const [width, height] of [[1440, 900], [1920, 1080]]) {
    await layoutPage.setViewportSize({ width, height })
    layouts.push(await measureCommanderDesk(layoutPage))
  }
} catch (error) {
  await browser.close()
  throw error
} finally {
  if (browser.isConnected()) await layoutPage.close()
}
const context = await browser.newContext({ viewport, deviceScaleFactor: 1, recordVideo: record ? { dir: raw, size: viewport } : undefined })
await context.addInitScript(installBattleProbe)
const page = await context.newPage()
if (record) {
  // Chrome's screencast uses the physical content area, independently of the emulated CSS viewport.
  const devtools = await context.newCDPSession(page)
  const { windowId } = await devtools.send('Browser.getWindowForTarget')
  await devtools.send('Browser.setContentsSize', { windowId, ...viewport })
  await devtools.detach()
}
const createdAt = performance.now()
page.setDefaultTimeout(10_000)
page.on('pageerror', (error) => consoleErrors.push(error.message))
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
page.on('response', (response) => { if (response.status() >= 400) failedResources.push(response.status() + ' ' + response.url()) })
page.on('requestfailed', (request) => {
  if (request.failure()?.errorText !== 'net::ERR_ABORTED') failedResources.push(request.failure()?.errorText + ' ' + request.url())
})

const frame = () => page.evaluate(() => window.sanguoPlaytest.frame)
const events = () => page.evaluate(() => window.sanguoPlaytest.events)
const at = (seconds) => page.waitForFunction((time) => window.sanguoPlaytest.frame?.elapsed >= time, seconds, { timeout: 100_000 })
const cue = (kind, id, timeout = 12_000) => page.waitForFunction(([kind, id]) => window.sanguoPlaytest.events.some((e) =>
  e.kind === kind && (!id || e.unitId === id),
), [kind, id], { timeout })

async function screenshot(name) {
  const state = await frame()
  await page.screenshot({ path: join(output, name + '.jpg'), type: 'jpeg', quality: 92 })
  screenshots.push({ path: name + '.jpg', battleSec: state ? clock(state.elapsed) : undefined })
}

async function captureHero() {
  const eyes = page.locator('.b3-eye[data-hero="zhang-fei"][data-skill="roar"]')
  await page.waitForFunction(() => document.querySelector('.b3-eye[data-hero="zhang-fei"][data-skill="roar"]'), null, { timeout: 32_000 })
  await page.waitForTimeout(145)
  await page.screenshot({ path: join(output, '7star-hero-highlight.png'), clip: { x: 0, y: 130, width: 940, height: 442 } })
  const call = page.locator('[data-unit="zhang-fei"] .b3-skill-call')
  assert.equal(await call.textContent(), '当阳断喝！')
  const blockedBy = await call.evaluate((label) => {
    const a = label.getBoundingClientRect()
    return [...document.querySelectorAll('.b3-unit-badge')].filter((node) => {
      if (node.closest('.b3-unit') === label.closest('.b3-unit') || getComputedStyle(node).visibility !== 'visible') return false
      const b = node.getBoundingClientRect()
      return Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1
    }).map((node) => node.closest('[data-unit]').dataset.unit)
  })
  assert.deepEqual(blockedBy, [], '张飞头顶招式文字应避让其他将牌')
  const box = await eyes.boundingBox()
  assert.ok(box && box.width <= 300 && box.height <= 52 && box.x + box.width <= viewport.width / 3)
  assert.ok(await eyes.locator('img').evaluate((img) => img.complete && img.naturalWidth >= 640))
  screenshots.push({ path: '7star-hero-highlight.png', skill: '张飞 · 当阳断喝', battleSec: clock((await frame()).elapsed) })
}

function verifyRecordedDeck(videoPath) {
  // Compare the encoded bottom 72 rows with real page screenshots; DOM bounds cannot detect screencast padding.
  function bottomPixels(path, time) {
    const seek = time === undefined ? [] : ['-ss', String(time)]
    return execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...seek, '-i', path, '-an', '-frames:v', '1',
      '-vf', 'crop=1280:72:0:648,scale=160:9:flags=area', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'])
  }
  return [[7, '01-0s-沙盘与双营.jpg'], [18, '02-15s-赵云驰援右翼.jpg'], [34, '06-迷雾内将牌与战线.jpg']].map(([time, reference]) => {
    const encoded = bottomPixels(videoPath, time)
    const expected = bottomPixels(join(output, reference))
    assert.equal(encoded.length, 160 * 9 * 3)
    const meanError = encoded.reduce((sum, sample, i) => sum + Math.abs(sample - expected[i]), 0) / expected.length
    assert.ok(meanError < 13, '录像底栏与页面截图不符 ' + time + 's，平均色差 ' + meanError)
    return { time, reference, meanError: Number(meanError.toFixed(2)) }
  })
}

function checkAudio(voices, events) {
  const steel = voices.filter(({ file }) => ['clash.mp3', 'steel-clash-alt.mp3', 'steel-clash.mp3'].includes(file))
  const shouts = voices.filter(({ file }) => file === 'battle-shout.mp3')
  const horns = voices.filter(({ file }) => file === 'horn_charge.mp3')
  const cheers = voices.filter(({ file }) => file === 'capture_cheer.mp3')
  const skills = voices.filter(({ file }) => ['skill_drum.mp3', 'blade_whoosh.mp3'].includes(file))
  function minInterval(list) {
    return Math.min(...list.slice(1).map((voice, i) => voice.at - list[i].at))
  }
  assert.ok(steel.length > 3 && minInterval(steel) >= 0.65 - 1e-6, '普通兵刃须全局间隔 650ms')
  assert.ok(steel.every((v) => Math.abs(v.gain - 0.217) < 0.001 && v.lowpass === 2350 && v.rate >= 0.88 && v.rate <= 1.12))
  assert.ok(new Set(steel.map((v) => v.rate.toFixed(3))).size > 1)
  assert.ok(shouts.length >= 2 && minInterval(shouts) >= 4.5 - 1e-6, '单次呐喊须间隔 4.5s')
  assert.ok(horns.length >= 2 && minInterval(horns) >= 8 - 1e-6, '两军共用八秒号角间隔')
  const hornCauses = horns.map((v) => {
    const cause = events.findLast((e) => e.tick <= v.tick && v.tick - e.tick <= 5 &&
      (e.kind === 'march' && e.side === 'shu' || e.kind === 'enemy-warning'))
    assert.ok(cause, '每一次号角都应对应我方出营或敌方预警，tick ' + v.tick)
    return { at: clock(v.at), tick: v.tick, event: cause.kind, officer: cause.unitId }
  })
  assert.deepEqual(new Set(hornCauses.map((v) => v.event)), new Set(['march', 'enemy-warning']))
  assert.ok(!hornCauses.some((v) => v.officer === 'jiang-wei'), '紧接敌方警报出营，仍须共用号角冷却')
  assert.equal(cheers.length, 1, '一场会战只播放一次生擒欢呼')
  assert.ok(events.some((e) => e.kind === 'capture' && e.tick <= cheers[0].tick && cheers[0].tick - e.tick <= 5))
  assert.ok(skills.length >= 2 && minInterval(skills) >= 2.5 - 1e-6 && skills.every((v) => v.duration <= 0.75))
  const files = [...new Set(voices.map((v) => v.file))]
  for (const name of ['drum_loop', 'field-wind', 'horn_charge', 'gong_retreat', 'fire_wall', 'arrow_volley', 'capture_cheer', 'blade_whoosh', 'skill_drum']) {
    assert.ok(files.includes(name + '.mp3'), '实际播放实录样本 ' + name)
  }
  return { files, steelCount: steel.length, steelGapMs: Math.round(1000 * minInterval(steel)), steelGain: steel[0].gain,
    rateRange: [Math.min(...steel.map((v) => v.rate)), Math.max(...steel.map((v) => v.rate))],
    shoutCount: shouts.length, shoutGapMs: Math.round(1000 * minInterval(shouts)), steelLowPassHz: steel[0].lowpass,
    horns: hornCauses, hornGapMs: Math.round(1000 * minInterval(horns)), cheers: cheers.map((v) => ({ at: clock(v.at), tick: v.tick })),
    skillCount: skills.length, skillGapMs: Math.round(1000 * minInterval(skills)) }
}

async function center(locator) {
  const box = await locator.boundingBox()
  assert.ok(box, '找不到操作目标 ' + locator)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function click(locator) {
  const p = await center(locator)
  await page.mouse.click(p.x, p.y)
}

async function order(lane, stance) {
  const button = page.getByRole('group', { name: laneNames[lane], exact: true }).locator('[data-order="' + stance + '"]')
  await click(button)
  assert.equal(await button.getAttribute('aria-pressed'), 'true')
  actions.push({ order: stance, lane, battleSec: clock((await frame()).elapsed) })
}

async function drag(card, target) {
  const from = await center(card)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  const to = await target()
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
}

async function reinforce(seat, officer, lane) {
  await drag(page.locator('[data-reserve-seat="' + seat + '"]:not(:disabled)'), () =>
    center(page.locator('[data-terrain-lane="' + lane + '"]')),
  )
  await cue('march', officer)
}

async function cast(spell, point) {
  const previous = (await events()).filter((e) => e.kind === 'cast' && e.zone.spell === spell).length
  await drag(page.locator('.b3-tactic.' + spell + ':not(:disabled)'), () =>
    page.evaluate((at) => window.sanguoPlaytest.project(at), point),
  )
  await page.waitForFunction(([spell, previous]) => window.sanguoPlaytest.events.filter((e) => e.kind === 'cast' &&
    e.zone.spell === spell).length > previous, [spell, previous])
}

const campaignRows = (selector) => page.locator(selector).evaluateAll((rows) => rows.map((row) => ({
  id: row.dataset.honor ?? row.dataset.campaignOfficer,
  score: row.dataset.rating,
  stamina: Number(row.dataset.stamina),
  injured: Number(row.dataset.injured),
  captured: row.dataset.captured === 'true',
  survivors: Number(row.dataset.survivors ?? 0),
})))

let telemetry = {}
let audio
let failure
const openAt = performance.now()
try {
  await page.goto(url.href)
  await page.getByRole('button', { name: '调整阵型' }).click()
  await page.getByRole('button', { name: '休整', exact: true }).click()
  await page.getByRole('button', { name: '名册 魏延' }).click()
  await page.getByRole('button', { name: '首发 陈到' }).click()
  await page.getByRole('button', { name: '全部', exact: true }).click()
  const campRoster = page.getByRole('region', { name: '大军名册' })
  const weiYan = campRoster.getByRole('button', { name: '名册 魏延' })
  const nextPage = campRoster.getByRole('button', { name: '下页' })
  while (!(await weiYan.count()) && await nextPage.isEnabled()) {
    await nextPage.click()
  }
  await weiYan.click()
  await page.getByRole('button', { name: '首发 张飞' }).click()
  assert.equal(await page.locator('[data-camp-slot="starter"][data-camp-slot-index="4"]').getAttribute('data-assigned'), 'zhang-fei')
  await screenshot('00-出征编队')
  await page.getByRole('button', { name: '出征宛城' }).click()
  await page.getByRole('button', { name: '鸣鼓开战' }).waitFor()
  await page.waitForFunction(() => window.sanguoPlaytest.metrics().measuredPlateFrames > 1)
  layouts.unshift(await measureCommanderDesk(page))
  await screenshot('01-0s-沙盘与双营')

  await click(page.getByRole('button', { name: '鸣鼓开战' }))
  const highlight = captureHero().then(() => null, (error) => error)
  await at(0.3)
  await order('top', 'guard')
  await order('mid', 'attack')
  await order('bot', 'push')

  await at(12)
  await reinforce(0, 'zhao-yun', 'bot')
  await at(13.15)
  await screenshot('02a-赵云由木栅营门驰出')
  await at(15.17)
  await screenshot('02-15s-赵云驰援右翼')

  await cue('danger', 'wei-yan', 20_000)
  const danger = page.locator('[data-unit="wei-yan"][data-unit-danger="true"]')
  await danger.waitFor({ timeout: 2600 })
  await screenshot('03a-危殆红闪与鸣金按钮')
  await click(danger.getByRole('button', { name: '鸣金撤防 魏延' }))
  await cue('withdraw', 'wei-yan')
  await screenshot('03-危殆鸣金接应')

  await cue('enemy-warning')
  // The warning gets a clear horn. The immediately following friendly sortie shares its cooldown.
  await reinforce(2, 'jiang-wei', 'top')
  await page.locator('[data-enemy-warning]').waitFor({ timeout: 4000 })
  await screenshot('04-敌军变招急报')

  await at(27)
  const left = (await frame()).squads.find((s) => s.id === 'cao-ren')
  await cast('fire', { x: left.x, z: left.z })
  await at(29)
  const beforeFog = await frame()
  const focus = beforeFog.squads.find((s) => s.id === 'yu-jin' && line(s)) ??
    beforeFog.squads.find((s) => s.side === 'wei' && s.lane === beforeFog.ambush.lane && line(s))
  assert.ok(focus, '奇兵袭向的战线已有接战部队')
  await cast('fog', { x: focus.x - 0.6, z: focus.z })
  await at(30.2)
  await screenshot('05-30s-团战火墙与迷雾')
  await at(32)
  await screenshot('06-迷雾内将牌与战线')

  await at(34)
  await order('top', 'attack')
  await order('mid', 'push')
  await order('bot', 'attack')
  await at(35)
  // Send late relief to the right. The exposed center exercises casualty persistence.
  await reinforce(1, 'ma-chao', 'bot')

  await page.waitForFunction(() => {
    const { frame, events } = window.sanguoPlaytest
    return frame.elapsed >= 42 || events.some((e) => e.kind === 'flank' && e.side === 'shu')
  }, null, { timeout: 9000 })
  const flank = (await events()).find((e) => e.kind === 'flank' && e.side === 'shu')
  if (flank && (await frame()).elapsed - flank.elapsed < 1.2) await screenshot('07a-侧背合围命中')

  await at(44)
  const available = page.locator('.b3-reserve-card:not(:disabled)').first()
  if (await available.count()) {
    const seat = await available.getAttribute('data-reserve-seat')
    const officer = await available.locator('[data-officer]').getAttribute('data-officer')
    await reinforce(seat, officer, 'bot')
  }
  await at(45.12)
  await screenshot('07-45s-破路包抄')

  await cue('pursuit', null, 34_000)
  assert.equal((await frame()).pursuit.side, 'shu')
  await cast('fire', await page.evaluate(() => window.sanguoPlaytest.metrics().gateWorld.wei))
  await cue('capture')
  await page.waitForFunction(() => {
    const stamp = document.querySelector('.b3-capture-stamp')
    return stamp && Number(getComputedStyle(stamp).opacity) >= 0.75
  })
  assert.match(await page.locator('.b3-capture-stamp').innerText(), /阵前生擒\s*·\s*\S+/)
  assert.match(await page.getByRole('timer').innerText(), /^胜局已定，追击争取俘将 · 剩余 [1-8] 秒$/)
  await screenshot('08-终盘封门生擒')
  await page.locator('[data-battle-phase=finished]').waitFor({ timeout: 12_000 })
  const final = await frame()
  const timeline = await events()
  const metrics = await page.evaluate(() => window.sanguoPlaytest.metrics())
  const highlightError = await highlight
  if (highlightError) throw highlightError
  assert.equal(metrics.maxBanners, 1)
  assert.equal(metrics.lowerTierCalls, 0, '仅七星将领可显示名将大字与横幅')
  assert.ok(metrics.pursuitLabels.length >= 6 && metrics.pursuitLabels.every((s) => /^胜局已定，追击争取俘将 · 剩余 [1-8] 秒$/.test(s)))
  const capturedNames = timeline.filter((e) => e.kind === 'capture').map((e) => final.squads.find((s) => s.id === e.unitId)?.name)
  assert.ok(capturedNames.length >= 2, '录音复核须覆盖连续生擒')
  assert.ok(metrics.stampLabels.some((label) => label === '阵前生擒 · ' + capturedNames.join('、')))
  assert.ok(metrics.heroBanners.includes('zhang-fei') && metrics.heroBanners.some((id) => ['cao-cao', 'zhang-liao'].includes(id)))
  const signatures = timeline.filter((e) => e.kind === 'signature')
  const skills = new Set(signatures.map((e) => e.skill))
  for (const name of ['glaive', 'command', 'volley', 'roar', 'pierce']) assert.ok(skills.has(name), name)
  for (const tank of metrics.shieldTriggers) {
    assert.equal(signatures.filter((e) => e.skill === 'shield' && e.unitId === tank).length, 1, tank + '在阵中跌破半兵必须发动一次铁壁')
  }
  const tickByCue = (kind, unitId) => timeline.find((event) => event.kind === kind && (!unitId || event.unitId === unitId))
  const launch = tickByCue('march', 'zhao-yun'), arrival = tickByCue('rally', 'zhao-yun')
  const warning = tickByCue('enemy-warning'), strike = tickByCue('enemy-strike')
  const critical = tickByCue('danger', 'wei-yan'), retreat = tickByCue('withdraw', 'wei-yan')
  const audioSamples = metrics.audioLevels.filter((value) => value.tick >= 60 && value.tick <= final.tick - 15)
  const audioQuiet = audioSamples.filter((value) => value.rms < 0.001)

  telemetry = {
    battleDurationSec: clock(final.elapsed),
    maxIdleSecAfterLaneBreak: clock(metrics.maxIdleTicks / 30),
    reinforceTravelSec: clock((arrival.tick - launch.tick) / 30),
    flankEventsCount: timeline.filter((e) => e.kind === 'flank' && e.side === 'shu').length,
    captureWindowTriggered: Boolean(final.pursuit),
    cardOverlapCount: metrics.cardOverlapCount,
    consoleErrors: consoleErrors.length,
    reinforcement: { launch, arrival },
    ambush: { warning, strike, warningSec: clock((strike.tick - warning.tick) / 30) },
    relief: { critical, retreat, secondsToRecall: clock((retreat.tick - critical.tick) / 30), finalState: final.squads.find((s) => s.id === 'wei-yan') },
    pursuit: { durationSec: clock((final.tick - final.pursuit.startTick) / 30), captures: timeline.filter((e) => e.kind === 'capture') },
    winner: final.winner,
    flankEvents: timeline.filter((e) => e.kind === 'flank'),
    gateBounds: metrics.gates,
    gateClipping: metrics.observedGateClipping,
    plateFrames: metrics.measuredPlateFrames,
    recallHitChecks: metrics.hitChecks,
    brokenImages: metrics.brokenImages,
    audio: { observedSamples: audioSamples.length, quietSamples: audioQuiet.length, ...checkAudio(metrics.voices, timeline) },
    pursuitLabels: metrics.pursuitLabels, stampLabels: metrics.stampLabels, lowerTierCalls: metrics.lowerTierCalls,
    commanderDesk: layouts, heroBanners: metrics.heroBanners, maxBanners: metrics.maxBanners, signatures,
    actions, screenshots,
  }

  await page.getByRole('button', { name: '战后论功' }).click()
  const honors = await campaignRows('[data-honor]')
  assert.equal(honors.length, 9)
  assert.equal(new Set(honors.map((officer) => officer.id)).size, 9)
  assert.ok(honors.every(({ score }) => score === 'bench' || (Number(score) >= 0 && Number(score) <= 10)))
  await screenshot('09-战后FM评分')
  await page.getByRole('button', { name: '前往帐前招降' }).click()
  const recruited = []
  for (const capture of telemetry.pursuit.captures) {
    const prisoner = page.locator('.prisoner-name h2')
    await prisoner.waitFor()
    recruited.push({ id: capture.unitId, name: await prisoner.innerText() })
    await page.locator('#tribute').press('ArrowRight')
    await page.getByRole('button', { name: /许以主将之位/ }).click()
    if (recruited.length === 1) await screenshot('10-帐前招降')
    await page.getByRole('button', { name: '招降入营' }).click()
  }
  await page.getByRole('heading', { name: '疆域战报' }).waitFor()
  await screenshot('11-朱印克复宛城')
  await page.getByRole('heading', { name: '天下沙盘' }).waitFor()
  const city = await page.locator('[data-city=wan]').evaluate((node) => ({ owner: node.dataset.owner, soldiers: Number(node.dataset.soldiers) }))
  const roster = await campaignRows('[data-campaign-officer]')
  telemetry.campaign = { honors, city, roster, recruited }
  assert.equal(city.owner, 'shu', '宛城应回写蜀军占领')
  assert.equal(city.soldiers, honors.reduce((total, officer) => total + officer.survivors, 0), '城池驻军应等于战后余兵')
  assert.equal(roster.length, 9)
  for (const own of roster) {
    const rated = honors.find((officer) => officer.id === own.id)
    assert.equal(own.score, rated.score)
    assert.equal(own.stamina, rated.score === 'bench' ? Math.min(100, rated.stamina + 30) : rated.stamina)
    assert.equal(own.injured, rated.injured)
    assert.equal(own.captured, rated.captured)
  }
  const casualties = final.squads.filter((s) => s.side === 'shu' && s.casualty)
  assert.ok(casualties.length > 0, '本局须实际发生战斗伤俘')
  for (const s of casualties) {
    const id = ({ 'zhang-fei': 'fei', 'zhao-yun': 'zhao' })[s.id] ?? s.id
    const officer = roster.find((h) => h.id === id)
    assert.equal(officer.injured, s.casualty === 'injured' ? 3 : 0)
    assert.equal(officer.captured, s.casualty === 'captured')
  }
  await page.getByRole('region', { name: '出征武将状态' }).scrollIntoViewIfNeeded()
  await screenshot('12-沙盘与武将状态回写')
  await page.getByRole('button', { name: '武将营' }).click()
  for (const { name } of recruited) await page.getByRole('button', { name: '名册 ' + name, exact: true }).waitFor()

  assert.equal(consoleErrors.length, 0, consoleErrors.join('\n'))
  assert.deepEqual(failedResources, [])
  assert.deepEqual(metrics.brokenImages, [])
  assert.ok(telemetry.battleDurationSec >= 40 && telemetry.battleDurationSec <= 95)
  assert.ok(telemetry.maxIdleSecAfterLaneBreak <= 3)
  assert.ok(telemetry.reinforceTravelSec >= 2.6 && telemetry.reinforceTravelSec <= 3.2)
  assert.ok(launch.elapsed >= 12 && launch.elapsed <= 12.75)
  assert.equal(launch.at.x, metrics.gateWorld.shu.x)
  assert.ok(critical.tick > arrival.tick && critical.tick < warning.tick, '驰援到阵后，须在敌骑变招前应对前线的真实危殆告警')
  assert.ok(telemetry.relief.secondsToRecall >= 0 && telemetry.relief.secondsToRecall < 2.5)
  assert.ok(!telemetry.relief.finalState.casualty && telemetry.relief.finalState.troops > 0)
  assert.ok(warning.elapsed >= 25 && warning.elapsed <= 35)
  assert.equal(telemetry.ambush.warningSec, 2)
  assert.ok(telemetry.flankEventsCount > 0)
  assert.equal(telemetry.pursuit.durationSec, 8)
  assert.ok(telemetry.pursuit.captures.some((event) => event.method === 'fire'))
  assert.ok(!telemetry.gateClipping)
  assert.equal(telemetry.cardOverlapCount, 0)
  assert.ok(telemetry.recallHitChecks.measured > 0)
  assert.equal(telemetry.recallHitChecks.blocked, 0)
  assert.ok(audioSamples.length >= 30 && audioQuiet.length <= audioSamples.length * 0.05, '战场音轨应持续输出')
} catch (error) {
  failure = error
  console.error(error)
  await screenshot('diagnostic').catch(() => {})
  const observed = await page.evaluate(() => ({ frame: window.sanguoPlaytest?.frame, events: window.sanguoPlaytest?.events, metrics: window.sanguoPlaytest?.metrics() })).catch(() => undefined)
  await writeFile(join(output, 'diagnostic.json'), JSON.stringify(observed ?? {}, null, 2))
} finally {
  audio = await page.evaluate(() => window.sanguoPlaytest?.finishAudio()).catch((error) => {
    consoleErrors.push(error.message)
  })
  const video = page.video()
  await context.close()
  await browser.close()
  if (record) {
    try {
      assert.ok(video && audio, '试玩录像和音轨必须同时生成')
      const audioPath = join(raw, 'game-audio.webm')
      const rawVideo = await video.path()
      await writeFile(audioPath, Buffer.from(audio.data, 'base64'))
      const offset = Math.max(0, openAt - createdAt + audio.startedAt) / 1000
      const finalVideo = join(output, 'sanguo-playtest-latest.webm')
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', rawVideo, '-itsoffset', String(offset), '-i', audioPath,
        '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', finalVideo])
      if (!failure) telemetry.recordedDeck = verifyRecordedDeck(finalVideo)
      await rm(raw, { recursive: true, force: true })
    } catch (error) {
      failure ??= error
      console.error(error)
    }
  }
  const report = { ...telemetry, consoleErrors: consoleErrors.length, consoleErrorMessages: consoleErrors, failedResources, screenshots, passed: !failure && consoleErrors.length === 0 }
  await writeFile(join(output, 'telemetry.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ output, passed: report.passed, battleDurationSec: report.battleDurationSec, failure: failure?.message }))
  if (!report.passed) process.exitCode = 1
}
