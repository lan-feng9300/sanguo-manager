import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { audioCheck, verifyVideo } from './playtest/battle3d-media.mjs'
import { installBattleProbe } from './playtest/battle3d-probe.mjs'

const dir = resolve(process.env.PLAYTEST_OUTPUT ?? 'artifacts/playtests/milestone2')
const origin = process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5182'
const url = new URL('/?playtest=1', origin).href
const viewport = { width: 1280, height: 720 }
const record = process.env.PLAYTEST_RECORD !== '0'
const videoDir = join(dir, 'recording')
const videoPath = join(dir, 'sanguo-m2-full-loop.webm')
const screenshots = []
const consoleErrors = [], broken = []
const isOnLine = (s) => ['frontline', 'flanking', 'raiding'].includes(s.state)
const fixed = (value) => Number(value.toFixed(3))
const campaignControls = '.campaign-app button, .campaign-app .dispatch a'
const campControls = '.camp-shell button, .camp-field, .camp-member, .camp-portrait-card, .camp-totals'
const rewardControls = 'main.spoils button, main.spoils input, .fm-honors, .negotiation, .stamp-stage'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PLAYTEST_BROWSER ?? 'chrome', headless: true,
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'] })
const context = await browser.newContext({ viewport, deviceScaleFactor: 1,
  recordVideo: record ? { dir: videoDir, size: viewport } : undefined })
await context.addInitScript(installBattleProbe)
const page = await context.newPage()

function observe(tab) {
  tab.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()) })
  tab.on('pageerror', (err) => consoleErrors.push(err.message))
  tab.on('response', (res) => { if (res.url().startsWith(origin) && res.status() >= 400) broken.push(res.url()) })
  tab.setDefaultTimeout(8000)
}
observe(page)
if (record) {
  const cdp = await context.newCDPSession(page)
  const { windowId } = await cdp.send('Browser.getWindowForTarget')
  await cdp.send('Browser.setContentsSize', { windowId, ...viewport })
  await cdp.detach()
}
const openedAt = performance.now()
const frame = () => page.evaluate(() => window.sanguoPlaytest.frame)
const events = () => page.evaluate(() => window.sanguoPlaytest.events)
const at = (seconds) => page.waitForFunction((seconds) => window.sanguoPlaytest.frame?.elapsed >= seconds, seconds, { timeout: 30_000 })
const cue = (kind, id, timeout = 8500) => page.waitForFunction(([kind, id]) => window.sanguoPlaytest.events.some((e) =>
  e.kind === kind && (!id || e.unitId === id),
), [kind, id], { timeout })
const rosterOfficer = (name, tab = page) => tab.getByRole('button', { name: '名册 ' + name, exact: true })

async function selectStarter(name) {
  await page.getByRole('button', { name: '首发 ' + name, exact: true }).click()
  await page.getByRole('dialog', { name: name + ' · 五维雷达' }).getByRole('button', { name: '关闭' }).click()
}

async function shot(name) {
  const wallSec = fixed((performance.now() - openedAt) / 1000)
  await page.screenshot({ path: join(dir, name + '.png') })
  screenshots.push({ name: name + '.png', wallSec })
  return wallSec
}

async function fit(selector, tab = page) {
  const result = await tab.locator(selector).evaluateAll((items) => {
    const measured = items.filter((item) => item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden')
    const boxes = measured.map((item) => ({ name: item.getAttribute('aria-label') ?? item.textContent.trim(), rect: item.getBoundingClientRect() }))
    return { measured: measured.length, bottom: Math.max(0, ...boxes.map(({ rect }) => rect.bottom)),
      violations: boxes.filter(({ rect }) => rect.y < -0.1 || rect.bottom > innerHeight + 0.1 ||
        rect.left < -0.1 || rect.right > innerWidth + 0.1).map(({ name }) => name) }
  })
  assert.ok(result.measured > 0)
  assert.deepEqual(result.violations, [], '720p 可视区内应容纳全部核心卡片和按钮')
  return result
}

async function center(locator) {
  const box = await locator.boundingBox()
  assert.ok(box, '缺少操作目标 ' + locator)
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
async function click(locator) {
  const target = await center(locator)
  await page.mouse.click(target.x, target.y)
}
async function drag(locator, target) {
  const start = await center(locator)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  const landing = await target()
  await page.mouse.move(landing.x, landing.y, { steps: 3 })
  await page.mouse.up()
}

async function deploy(seat, lane, officer, secret = false) {
  const selector = secret ? '[data-raid-entrance="' + lane + '"]' : '[data-terrain-lane="' + lane + '"]'
  await drag(page.locator('[data-reserve-seat="' + seat + '"]:not(:disabled)'), async () => {
    if (secret) await page.waitForFunction((selector) => document.querySelector(selector)?.style.transform, selector)
    return center(page.locator(selector))
  })
  await cue('march', officer)
}
async function cast(spell, point) {
  const count = (await events()).filter((e) => e.kind === 'cast' && e.zone.spell === spell).length
  await drag(page.locator('.b3-tactic.' + spell + ':not(:disabled)'), () =>
    page.evaluate((point) => window.sanguoPlaytest.project(point), point))
  await page.waitForFunction(([spell, count]) => window.sanguoPlaytest.events.filter((e) =>
    e.kind === 'cast' && e.zone.spell === spell).length > count, [spell, count])
}

function clusterFire(units) {
  const points = units.flatMap((s) => [-0.6, 0, 0.9].flatMap((dx) => [-0.45, 0, 0.45].map((dz) => ({ x: s.x + dx, z: s.z + dz }))))
  const score = (p) => units.filter((s) => {
    const x = s.x - p.x, z = s.z - p.z
    return Math.abs(x * Math.cos(-0.94) + z * Math.sin(-0.94)) <= 3.55 &&
      Math.abs(-x * Math.sin(-0.94) + z * Math.cos(-0.94)) <= 0.83
  }).length
  return points.sort((a, b) => score(b) - score(a))[0]
}

let report = { layouts: {}, screenshots }
let failure, audio, deckSec
try {
  await page.goto(url)
  await page.getByRole('button', { name: '原版战役', exact: true }).click()
  await page.getByRole('button', { name: '察看宛城' }).click()
  report.layouts.map = await fit(campaignControls)
  await shot('00-天下沙盘')
  await page.getByRole('button', { name: '进入中军大帐' }).click()
  await selectStarter('魏延')
  await page.getByRole('button', { name: '奇袭密道绕后' }).click()
  await selectStarter('典韦')
  await page.getByRole('button', { name: '原地固守' }).click()
  await selectStarter('黄忠')
  await page.getByRole('button', { name: '斜向协防' }).click()
  assert.equal(await page.getByLabel('协防目标战线').inputValue(), 'mid')
  assert.equal(await page.locator('[data-arrow="wei-yan"]').getAttribute('data-intent'), 'raid')
  assert.equal(await page.locator('[data-arrow="huang-zhong"]').getAttribute('data-target-lane'), 'mid')
  report.layouts.camp = await fit(campControls)
  await shot('sanguo-camp-formation')
  await page.waitForTimeout(650)
  await page.getByRole('button', { name: '出征宛城' }).click()
  await page.locator('[data-battle-phase=opening]').waitFor()
  await page.waitForFunction(() => window.sanguoPlaytest.metrics().opening.seconds >= 0.85)
  await shot('01-开战前路线')
  await page.locator('[data-battle-phase=battle]').waitFor()
  await at(2.1)
  await shot('02a-魏延沿外缘潜行')
  await cue('support', 'huang-zhong')
  await page.getByText(/黄忠斜射支援中军/).waitFor({ timeout: 3000 })
  await shot('02b-黄忠实际斜射中军')
  await cue('raid-impact', 'wei-yan')
  await page.getByText(/魏延自林间密道奇袭敌后/).waitFor({ timeout: 3000 })
  await shot('03-魏延背击')
  await at(8)
  const firstColumn = (await frame()).squads.filter((s) => s.side === 'wei' && s.lane === 'top' && isOnLine(s))
  await cast('fire', clusterFire(firstColumn))
  await at(12)
  await deploy(0, 'bot', 'zhao-yun')
  await cue('rally', 'zhao-yun')
  await at(15.16)
  deckSec = await shot('03a-备用赵云驰援')
  await at(17)
  for (const name of ['左翼', '中军', '右翼']) {
    await click(page.getByRole('group', { name, exact: true }).getByRole('button', { name: '攻' }))
  }
  await at(24)
  await deploy(2, 'bot', 'jiang-wei')
  await at(26)
  const left = (await frame()).squads.filter((s) => s.side === 'wei' && s.lane === 'top' && isOnLine(s))
  await cast('fire', clusterFire(left))
  await at(29)
  await shot('04-前线火墙')
  await at(32)
  await deploy(1, 'bot', 'ma-chao', true)
  await cue('raid-start', 'ma-chao')
  await shot('05-后营密道驰援')
  await at(40)
  const warned = await frame()
  const fogTarget = warned.squads.find((s) => s.side === 'wei' && s.lane === warned.ambush.lane && isOnLine(s))
  if (fogTarget) await cast('fog', { x: fogTarget.x, z: fogTarget.z })
  const nextSeat = page.locator('.b3-reserve-card:not(:disabled)').first()
  if (await nextSeat.count()) await deploy(await nextSeat.getAttribute('data-reserve-seat'), 'top', await nextSeat.locator('[data-officer]').getAttribute('data-officer'))
  await cue('raid-impact', 'ma-chao')
  for (let second = 43; !(await frame()).pursuit; second++) {
    const live = await frame()
    assert.ok(!live.winner && second < 85, '三路压阵应当进入追击')
    const foe = live.squads.find((s) => s.side === 'wei' && isOnLine(s))
    const ready = page.locator('.b3-reserve-card:enabled').first()
    if (foe && live.squads.filter((s) => s.side === 'shu' && isOnLine(s)).length < 4 && await ready.count()) {
      await deploy(await ready.getAttribute('data-reserve-seat'), foe.lane, await ready.getAttribute('data-reserve-officer'))
    }
    await page.waitForFunction((t) => window.sanguoPlaytest.frame.elapsed >= t || !!window.sanguoPlaytest.frame.pursuit, second)
  }
  assert.equal((await frame()).pursuit.side, 'shu')
  await cast('fire', await page.evaluate(() => window.sanguoPlaytest.metrics().gateWorld.wei))
  await cue('pursuit', null)
  await cue('capture', null, 11000)
  await page.locator('.b3-capture-stamp').waitFor()
  await shot('06-火墙封门生擒')
  await page.locator('[data-battle-phase=finished]').waitFor({ timeout: 15_000 })

  const final = await frame(), timeline = await events()
  const metrics = await page.evaluate(() => window.sanguoPlaytest.metrics())
  const event = (kind, id) => timeline.find((e) => e.kind === kind && (!id || e.unitId === id))
  const mainRaid = event('raid-impact', 'wei-yan'), reserveRaid = event('raid-impact', 'ma-chao')
  const captures = timeline.filter((e) => e.kind === 'capture' && e.side === 'shu')
  const signatures = [...new Set(timeline.filter((e) => e.kind === 'signature').map((e) => e.skill))]
  Object.assign(report, {
    battleDurationSec: fixed(final.elapsed), maxIdleSecAfterLaneBreak: fixed(metrics.maxIdleTicks / 30),
    flankEventsCount: timeline.filter((e) => e.kind === 'flank' && e.side === 'shu').length,
    reinforceTravelSec: fixed((event('rally', 'zhao-yun').tick - event('march', 'zhao-yun').tick) / 30),
    captureWindowTriggered: !!final.pursuit, captureWindowSec: (final.tick - final.pursuit.startTick) / 30,
    cardOverlapCount: metrics.cardOverlapCount, opening: { ...metrics.opening, seconds: fixed(metrics.opening.seconds) },
    tactics: { mainRaid, reserveRaid, scoutRaidSec: (mainRaid.tick - event('raid-start', 'wei-yan').tick) / 30,
      reserveRaidSec: (reserveRaid.tick - event('raid-start', 'ma-chao').tick) / 30,
      support: event('support', 'huang-zhong'), raidTracks: metrics.raidTracks, captures },
    gateBounds: metrics.gates, plates: metrics.hitChecks, signatures, heroBanners: metrics.heroBanners,
    maxBanners: metrics.maxBanners, audio: audioCheck(metrics, final.tick),
  })
  report.layouts.battle = metrics.layout
  assert.ok(report.battleDurationSec >= 40 && report.battleDurationSec <= 95)
  assert.ok(report.maxIdleSecAfterLaneBreak <= 3)
  assert.ok(report.reinforceTravelSec >= 2.6 && report.reinforceTravelSec <= 3.2)
  assert.equal(report.captureWindowSec, 8)
  assert.ok(metrics.opening.samples >= 30 && metrics.opening.seconds >= 3.5 && metrics.opening.seconds <= 3.68)
  assert.deepEqual(new Set(metrics.opening.routes.map((route) => route.kind)), new Set(['push', 'guard', 'raid', 'support']))
  assert.equal(report.tactics.support.lane, 'mid')
  assert.equal(report.tactics.scoutRaidSec, 6)
  assert.equal(report.tactics.reserveRaidSec, 6)
  assert.ok(metrics.raidTracks.some((p) => p.id === 'wei-yan' && p.z < -9 && p.x > 1))
  assert.ok(timeline.some((e) => e.kind === 'flank' && e.tick === mainRaid.tick && e.unitId === mainRaid.unitId && e.targetId === mainRaid.targetId))
  assert.ok(event('withdraw', 'huang-zhong'))
  assert.ok(event('enemy-strike').tick - event('enemy-warning').tick === 60)
  assert.equal(final.winner, 'shu')
  assert.ok(captures.some((e) => e.method === 'fire'))
  assert.ok(report.flankEventsCount > 0)
  assert.equal(metrics.maxBanners, 1)
  assert.deepEqual(new Set(signatures), new Set(['glaive', 'command', 'shield', 'volley', 'roar', 'pierce']))
  assert.ok(metrics.heroBanners.includes('zhang-fei'))
  assert.deepEqual(metrics.brokenImages, [])
  assert.equal(metrics.observedGateClipping, false)
  assert.equal(metrics.cardOverlapCount, 0)
  assert.equal(metrics.hitChecks.blocked, 0)
  assert.deepEqual(metrics.layout.violations, [])

  await page.getByRole('button', { name: '战后论功' }).click()
  const honors = await page.locator('[data-honor]').evaluateAll((rows) => rows.map((row) => ({
    id: row.dataset.honor, rating: row.dataset.rating, name: row.querySelector('th').textContent,
    stamina: Number(row.dataset.stamina), injured: Number(row.dataset.injured), survivors: Number(row.dataset.survivors),
  })))
  assert.equal(new Set(honors.map((h) => h.id)).size, 9)
  assert.ok(honors.every((h) => h.rating === 'bench' || Number(h.rating) >= 0 && Number(h.rating) <= 10))
  report.layouts.honors = await fit(rewardControls)
  await shot('07-FM论功与MVP')
  await page.waitForTimeout(1350)
  await page.getByRole('button', { name: '前往帐前招降' }).click()
  const recruited = []
  for (const capture of captures) {
    const prisoner = page.locator('.prisoner-name h2')
    await prisoner.waitFor()
    recruited.push({ id: 'capt-' + capture.unitId, name: await prisoner.innerText() })
    await page.locator('#tribute').press('ArrowRight')
    await page.getByRole('button', { name: /许以主将之位/ }).click()
    if (recruited.length === 1) {
      report.layouts.recruit = await fit(rewardControls)
      await shot('08-帐前招降')
      await page.waitForTimeout(650)
    }
    await page.getByRole('button', { name: '招降入营' }).click()
  }
  await page.getByRole('heading', { name: '疆域战报' }).waitFor()
  await page.locator('.seal-news').waitFor()
  report.layouts.stamp = await fit(rewardControls)
  await shot('09-朱印克复宛城')
  await page.getByRole('heading', { name: '天下沙盘' }).waitFor()
  const city = await page.locator('[data-city="wan"]').evaluate((node) => ({ owner: node.dataset.owner, soldiers: Number(node.dataset.soldiers) }))
  assert.equal(city.owner, 'shu')
  assert.equal(city.soldiers, honors.reduce((sum, h) => sum + h.survivors, 0))
  report.layouts.mapAfter = await fit(campaignControls)
  await shot('10-沙盘已回写')
  const rests = honors.find((h) => h.injured === 3)
  assert.ok(rests, '本场须实际发生重伤，以核查下一旬伤病回写')
  await page.getByRole('button', { name: '休整一旬' }).click()
  const turn = Number(await page.locator('[data-campaign-turn]').getAttribute('data-campaign-turn'))
  await page.getByRole('button', { name: '察看洛阳' }).click()
  await page.getByRole('button', { name: '进入中军大帐' }).click()
  await page.getByRole('button', { name: '休整', exact: true }).click()
  const healed = rosterOfficer(rests.name)
  assert.equal(Number(await healed.getAttribute('data-injured')), 2)
  assert.equal(Number(await healed.getAttribute('data-stamina')), Math.min(100, rests.stamina + 30))
  assert.equal(await healed.getAttribute('aria-disabled'), 'true')
  await page.getByRole('button', { name: '全部', exact: true }).click()
  for (const recruit of recruited) await rosterOfficer(recruit.name).waitFor()
  await rosterOfficer(recruited[0].name).click()
  const used = page.locator('[data-camp-slot="starter"]').first()
  await used.click()
  assert.equal(await used.getAttribute('data-assigned'), recruited[0].id)
  report.layouts.campAfter = await fit(campControls)
  await shot('11-大帐抽换降将')
  await page.waitForTimeout(1400)
  audio = await page.evaluate(() => window.sanguoPlaytest.finishAudio())
  await page.close()

  const reload = await context.newPage()
  observe(reload)
  await reload.goto(url)
  assert.equal(Number(await reload.locator('[data-campaign-turn]').getAttribute('data-campaign-turn')), turn)
  assert.equal(await reload.locator('[data-city="wan"]').getAttribute('data-owner'), 'shu')
  await reload.getByRole('button', { name: '察看洛阳' }).click()
  await reload.getByRole('button', { name: '进入中军大帐' }).click()
  assert.equal(await reload.locator('[data-camp-slot="starter"]').first().getAttribute('data-assigned'), recruited[0].id)
  assert.ok(Number(await rosterOfficer(recruited[0].name, reload).getAttribute('data-troops')) > 0)
  assert.deepEqual(await reload.evaluate(() => window.sanguoPlaytest.metrics().brokenImages), [])
  await reload.close()
  report.campaign = { city, honors, turn, restedOfficer: rests.name, restedAfter: Math.min(100, rests.stamina + 30),
    injuryAfter: 2, recruited, firstRecruitAssignedAndReloaded: true }

  assert.deepEqual(consoleErrors, [])
  assert.deepEqual(broken, [])
} catch (error) {
  failure = error
  console.error(error)
  if (!page.isClosed()) {
    await shot('diagnostic').catch(() => {})
    const diag = await page.evaluate(() => ({ frame: window.sanguoPlaytest?.frame,
      metrics: window.sanguoPlaytest?.metrics(), events: window.sanguoPlaytest?.events })).catch(() => null)
    await writeFile(join(dir, 'diagnostic.json'), JSON.stringify(diag, null, 2))
  }
} finally {
  if (!audio && !page.isClosed()) audio = await page.evaluate(() => window.sanguoPlaytest.finishAudio()).catch(() => null)
  const video = page.video()
  await context.close()
  await browser.close()
  if (record && (!failure || (video && audio))) {
    try {
      assert.ok(video && audio, '必须采集实际 720p 画面与游戏混音')
      const audioPath = join(videoDir, 'game-audio.webm')
      await writeFile(audioPath, Buffer.from(audio.data, 'base64'))
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', await video.path(), '-itsoffset',
        String(Math.max(0, audio.startedAt) / 1000), '-i', audioPath, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', videoPath])
      if (!failure) report.video = verifyVideo(videoPath, join(dir, '03a-备用赵云驰援.png'), deckSec + 0.3)
      await rm(videoDir, { recursive: true, force: true })
    } catch (error) {
      failure ??= error
      console.error(error)
    }
  }
  report = { ...report, passed: !failure && consoleErrors.length === 0 && broken.length === 0,
    consoleErrors: consoleErrors.length, consoleErrorMessages: consoleErrors, failedResources: broken, failure: failure?.message }
  await writeFile(join(dir, 'telemetry.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ output: dir, passed: report.passed, battleSec: report.battleDurationSec, error: failure?.message }))
  if (!report.passed) process.exitCode = 1
}
