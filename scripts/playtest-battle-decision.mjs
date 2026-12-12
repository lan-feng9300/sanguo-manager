import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { installBattleProbe } from './playtest/battle3d-probe.mjs'

const output = resolve(process.env.PLAYTEST_OUTPUT ?? 'artifacts/playtests/battle-decision')
const server = process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5182'
const viewport = { width: 1280, height: 720 }
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PLAYTEST_BROWSER ?? 'chrome',
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'] })

async function play(scenario) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
  await page.addInitScript(installBattleProbe)
  if (scenario === 'timeout') await page.addInitScript(() => {
    // Activate the same two buttons as a keyboard player, on the precise simulation
    // tick of each recorded order. Browser frame scheduling can combine several ticks.
    const commands = new Map([[180, [0, 'mid']], [690, [1, 'mid']], [960, [2, 'bot']]])
    window.addEventListener('sanguo:battle-step', ({ detail }) => {
      const command = commands.get(detail.tick)
      if (!command) return
      commands.delete(detail.tick)
      document.querySelector('[data-reserve-seat="' + command[0] + '"]:enabled').click()
      document.querySelector('[data-terrain-lane="' + command[1] + '"]').click()
    })
  })
  const shot = (name) => page.screenshot({ path: join(output, scenario + '-' + name + '.png'), fullPage: true })
  const frame = () => page.evaluate(() => window.sanguoPlaytest.frame)
  const elapsed = (time) => page.waitForFunction((t) => window.sanguoPlaytest.frame?.elapsed >= t, time, { timeout: 85000 })
  const order = (lane, stance) => page.getByRole('group', { name: lane, exact: true }).locator('[data-order="' + stance + '"]').click()
  async function center(locator) {
    const rect = await locator.boundingBox()
    assert.ok(rect)
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  }
  async function drag(from, to) {
    const start = await center(from)
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 3 })
    await page.mouse.up()
  }
  const reserve = (seat) => page.locator('[data-reserve-seat="' + seat + '"]:enabled')
  const lane = (lane) => page.locator('[data-terrain-lane="' + lane + '"]')
  const cast = async (point) => drag(page.locator('.b3-tactic.fire:enabled'), await page.evaluate((p) => window.sanguoPlaytest.project(p), point))
  async function fireOn(lane) {
    const target = (await frame()).squads.find((s) => s.side === 'wei' && s.lane === lane && s.state === 'frontline')
    assert.ok(target)
    await cast(target)
  }
  async function clipCheck() {
    const problems = await page.evaluate(() => {
      const elements = [...document.querySelectorAll('.battle-explanation, .battle-turns li, .b3-result button, .spoils button, .fm-honors tr, .b3-score')]
      return elements.filter((e) => {
        const r = e.getBoundingClientRect()
        return r.width && (r.top < -1 || r.left < -1 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1)
      }).map((e) => e.textContent)
    })
    assert.deepEqual(problems, [])
  }

  try {
    await page.goto(new URL(scenario === 'loss' ? '/?playtest=1' : '/?show=battle3d&playtest=1', server).href)
    if (scenario === 'loss') {
      await page.getByRole('button', { name: '原版战役', exact: true }).click()
      await page.getByRole('button', { name: '察看宛城' }).click()
      await page.getByRole('button', { name: '进入中军大帐' }).click()
      await page.getByRole('button', { name: '出征宛城' }).click()
    } else await page.getByRole('button', { name: '鸣鼓开战' }).click()
    if (scenario === 'win') {
      await elapsed(5.2)
      await order('左翼', 'push')
      await order('中军', 'attack')
      await elapsed(6.2)
      await drag(reserve(0), await center(page.locator('[data-unit="huang-zhong"] .b3-unit-badge')))
      await elapsed(7.1)
      await fireOn('mid')
      await elapsed(10.6)
      await page.getByRole('button', { name: '1.5×', exact: true }).click()
      await elapsed(12.2)
      await fireOn('bot')
      await elapsed(23)
      await drag(reserve(1), await center(lane('mid')))
      await elapsed(24.7)
      await order('左翼', 'attack')
      await drag(reserve(2), await center(lane('bot')))
      await elapsed(34)
      await fireOn('top')
      const gong = page.locator('[data-unit="chen-dao"][data-unit-danger="true"] .b3-recall')
      await gong.click({ timeout: 10000 })
      await page.locator('[data-pursuer="shu"]').waitFor({ timeout: 40000 })
      await cast(await page.evaluate(() => window.sanguoPlaytest.metrics().gateWorld.wei))
      await shot('pursuit')
    } else if (scenario === 'loss') {
      const relief = page.locator('.b3-relief-status')
      await relief.waitFor({ timeout: 75000 })
      assert.match(await relief.innerText(), /还可下令 [1-5] 秒\s*可派赵云、马超、姜维接应/)
      assert.equal(await page.locator('[data-reserve-seat]:enabled').count(), 3)
      assert.ok(await page.locator('.b3-advantages').getByText('无人交锋').count() > 0)
      await shot('relief')
      await page.locator('[data-pursuer="wei"]').waitFor()
      assert.match(await page.locator('[data-pursuer="wei"]').innerText(), /我军退败，魏军正在追击/)
      await shot('pursuit')
    } else {
      await page.locator('.b3-limit-status').waitFor({ timeout: 90000 })
      await shot('score')
    }

    await page.locator('[data-battle-phase="finished"]').waitFor({ timeout: 25000 })
    const finalFrame = await frame()
    const { decision, winner } = finalFrame
    const explanation = page.getByLabel('胜败复盘')
    assert.equal(winner, scenario === 'win' ? 'shu' : 'wei')
    assert.equal(decision.reason, scenario === 'timeout' ? 'time' : 'pursuit')
    assert.equal(await explanation.locator('li').count(), decision.turns.length)
    assert.ok(decision.turns.length > 0 && decision.turns.length <= 2)
    assert.equal(await explanation.locator('.battle-cause').innerText(), (decision.objective ? '决胜 · ' : '') + decision.summary)
    if (scenario === 'loss') {
      assert.equal(decision.time, 50)
      assert.deepEqual(decision.turns.map((t) => t.kind), ['rout', 'relief-expired'])
    } else if (scenario === 'timeout') {
      assert.equal(decision.forces.shu.score.toFixed(2), '957.24')
      assert.equal(decision.forces.wei.score.toFixed(2), '1017.51')
      for (const side of ['shu', 'wei']) assert.equal(decision.forces[side].fieldCount, 1)
      assert.match(await explanation.innerText(), /被俘计零/)
    } else assert.match(await explanation.locator('.battle-spoils').innerText(), /火墙封门生擒/)
    const resultText = await explanation.innerText()
    const turns = await explanation.locator('.battle-turns li').allInnerTexts()
    await clipCheck()
    await shot('result')
    const evidence = await page.evaluate(() => {
      const m = window.sanguoPlaytest.metrics()
      const events = window.sanguoPlaytest.events.filter((e) => ['march', 'rally', 'turn', 'withdraw', 'flank', 'rout', 'cast', 'pursuit', 'capture'].includes(e.kind))
      return { layout: m.layout, brokenImages: m.brokenImages, recallHitTests: m.hitChecks, pursuitLabels: m.pursuitLabels,
        maxBanners: m.maxBanners, lowerTierCalls: m.lowerTierCalls, events: events.map(({ kind, side, tick, elapsed, unitId, targetId, method }) =>
          ({ kind, side, tick, elapsed, unitId, targetId, method })) }
    })
    await page.getByRole('button', { name: '战后论功' }).click()
    await page.getByRole('heading', { name: '战后论功' }).waitFor()
    const details = explanation.locator('#honors-details')
    async function checkHonors() {
      assert.equal(await explanation.locator('.battle-cause').innerText(), decision.summary)
      if (decision.advice) assert.equal(await explanation.locator('.battle-advice').innerText(), decision.advice)
      assert.equal(await details.isVisible(), false)
      await explanation.getByRole('button', { name: '战况详情' }).click()
      assert.equal(await details.isVisible(), true)
      assert.deepEqual(await details.locator('.battle-turns li').allInnerTexts(), turns)
      assert.equal(await details.locator('[data-result-lane]').count(), decision.objective?.lanes.length ?? 0)
      await explanation.getByRole('button', { name: '收起详情' }).click()
      assert.equal(await details.isVisible(), false)
    }
    await checkHonors()
    assert.equal(await page.locator('[data-honor]').count(), 9)
    await clipCheck()
    await shot('honors')
    if (scenario === 'loss') {
      await page.reload()
      await checkHonors()
    }
    assert.deepEqual(evidence.layout.violations, [])
    assert.equal(evidence.recallHitTests.blocked, 0)
    assert.equal(evidence.maxBanners, 1)
    assert.equal(evidence.lowerTierCalls, 0)
    for (const turn of decision.turns) {
      const kind = { captured: 'rout', 'relief-expired': 'pursuit' }[turn.kind] ?? turn.kind
      assert.ok(evidence.events.some((e) => e.kind === kind && e.elapsed === turn.time &&
        e.unitId === turn.unitId && e.targetId === turn.targetId), '转折与实机事件对应 · ' + turn.text)
    }
    if (scenario === 'win') {
      const pursuit = evidence.events.find((e) => e.kind === 'pursuit')
      const gateFire = evidence.events.find((e) => e.kind === 'cast' && e.tick >= pursuit.tick)
      const capture = evidence.events.find((e) => e.kind === 'capture' && e.method === 'fire')
      assert.ok(gateFire && capture && capture.tick > gateFire.tick)
      assert.equal(finalFrame.tick - pursuit.tick, 240)
    }
    assert.deepEqual(evidence.brokenImages, [])
    assert.deepEqual(errors, [])
    return { scenario, viewport, decision, resultText, ...evidence, consoleErrors: errors.length }
  } catch (error) {
    await shot('diagnostic').catch(() => {})
    throw error
  } finally { await page.close() }
}

try {
  for (const name of ['loss', 'timeout', 'win']) {
    const report = await play(name)
    await writeFile(join(output, name + '.json'), JSON.stringify(report, null, 2))
    console.log(name, report.decision.summary)
  }
} finally { await browser.close() }
