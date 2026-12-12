// Use an isolated browser profile. All movement, cues and results come from the game.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { installBattleProbe } from './playtest/battle3d-probe.mjs'

const base = process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5173'
const output = resolve(process.env.PLAYTEST_OUTPUT ?? 'artifacts/playtests/battle-visuals')
const viewport = { width: Number(process.env.WIDTH ?? 1280), height: Number(process.env.HEIGHT ?? 720) }
const recordVideo = process.env.PLAYTEST_RECORD === '1' ? { dir: output, size: viewport } : undefined
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PLAYTEST_BROWSER ?? 'chrome',
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'] })

async function run(mode) {
  const context = await browser.newContext({ viewport, recordVideo })
  await context.addInitScript(installBattleProbe)
  const videoStart = Date.now()
  const page = await context.newPage()
  if (recordVideo) {
    // Headless Chrome can leave a gray strip where the browser chrome would sit.
    // Match the actual captured surface to the battle viewport.
    const session = await context.newCDPSession(page)
    const { windowId } = await session.send('Browser.getWindowForTarget')
    await session.send('Browser.setContentsSize', { windowId, ...viewport })
    await session.detach()
  }
  const scenes = {}
  const errors = []
  const path = name => join(output, mode + '-' + name)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()) })
  const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  const shot = name => {
    scenes[name] = (Date.now() - videoStart) / 1000
    return page.screenshot({ path: path(name + '.png') })
  }
  const order = (name, stance) => page.getByRole('group', { name, exact: true }).locator('[data-order="' + stance + '"]').click()
  const at = sec => page.waitForFunction(t => window.sanguoPlaytest.frame?.elapsed >= t, sec, { timeout: 65000 })
  async function cast(spell, x, z) {
    const card = page.locator('.b3-tactic.' + spell + ':enabled')
    const start = await card.boundingBox()
    const end = await page.evaluate(p => window.sanguoPlaytest.project(p), { x, z })
    await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
    await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 4 })
    await page.mouse.up()
    await page.mouse.move(360, 110)
  }
  const campaign = mode === 'xiangyang'
  try {
    if (campaign) {
      await page.goto(base + '/?playtest=1')
      await page.locator('[data-legend]').first().waitFor()
      await page.evaluate(() => localStorage.setItem('sanguo-manager:opening-v1',
        JSON.stringify({ seed: 13456, lord: '刘备', choice: 'zhao' })))
      await page.reload()
      await click('开启新生涯')
      await click('进入中军大帐')
      await click('出征襄阳')
    } else {
      await page.goto(base + '/?show=battle3d&playtest=1' + (mode === 'wancheng' || mode === 'melee' ? '&camp=1' : ''))
      if (mode === 'wancheng' || mode === 'melee') {
        await page.getByRole('combobox', { name: '预备队接应预案' }).selectOption({ label: '赵云接应左翼' })
        await click('出征宛城')
      }
      await click('鸣鼓开战')
    }
    await at(.12)
    await shot('01-opening')
    await at(2.6)
    await shot('02-march')
    await at(4.8)
    await shot('03-contact')
    if (mode === 'opening') return
    if (campaign) {
      await at(7.75)
      await shot('03-charge')
      await at(15.5)
      await order('右翼', 'attack')
      await at(22)
      await shot('04-gate')
      await page.locator('[data-pressure=critical]').first().waitFor({ timeout: 12000 })
      await shot('05-critical')
    } else {
      await at(8)
      await order('中军', 'attack')
      await at(11)
      await order('左翼', 'guard')
      await cast('fire', 1.4, 0)
      await at(13.4)
      await shot('04-fire')
      if (mode === 'effects') return
      await cast('fog', 1, -6.2)
      await at(16)
      await shot('05-mist')
      if (mode === 'melee') return
      await at(25)
      await order('右翼', 'attack')
      await at(45)
      await cast('fire', -1, -6.2)
      await shot('06-gate')
    }
    await page.locator('[data-battle-phase=pursuit]').waitFor({ timeout: 95000 })
    await page.locator('.b3-flag-call').waitFor()
    await page.waitForTimeout(1030)
    await shot('07-capture')
    await page.locator('[data-battle-phase=finished]').waitFor({ timeout: 35000 })
    await page.waitForTimeout(470)
    await shot('08-result')
    if (campaign) {
      await click('战后论功')
      await click(/回看.+破营夺旗/)
      await page.locator('.clip-dialog[data-playback=playing]').waitFor()
      await page.waitForTimeout(1450)
      await shot('09-replay')
      await page.locator('.clip-dialog[data-playback=ended]').waitFor()
      await shot('10-replay-end')
      await click('重播')
      await page.locator('.clip-dialog[data-playback=playing]').waitFor()
      await click('暂停')
      await page.locator('.clip-dialog[data-playback=paused]').waitFor()
      await shot('11-rewind')
      await click('继续')
      await page.locator('.clip-dialog[data-playback=ended]').waitFor()
      await click('退出回放')
    }
  } catch (e) {
    await shot('error')
    console.error(await page.locator('body').innerText().then(t => t.slice(0, 460)))
    throw e
  } finally {
    const info = await page.evaluate(() => {
      const { frame, events, metrics } = window.sanguoPlaytest
      const { initialGap, fullRanks, frames, cardOverlapCount, observedGateClipping, layout, hitChecks,
        shadowMismatches, brokenImages } = metrics()
      return { elapsed: frame?.elapsed, decision: frame?.decision, initialGap, fullRanks, frames, cardOverlapCount,
        observedGateClipping, layout, hitChecks, shadowMismatches, brokenImages,
        events: events.filter(e => ['objective', 'activate', 'signature', 'pursuit'].includes(e.kind)) }
    })
    if (recordVideo) {
      const mix = await page.evaluate(async () => {
        const result = await window.sanguoPlaytest.finishAudio()
        if (result) return { start: performance.timeOrigin + result.startedAt, data: result.data }
      })
      if (mix) {
        scenes.audio = (mix.start - videoStart) / 1000
        await writeFile(path('audio.webm'), Buffer.from(mix.data, 'base64'))
      }
      scenes.video = await page.video().path()
    }
    await writeFile(path('report.json'), JSON.stringify({ ...info, scenes, errors }, null, 2))
    console.log(mode, info.elapsed, info.decision?.summary, info.initialGap?.fraction, info.fullRanks?.figures, info.frames,
      'plate overlaps', info.cardOverlapCount, 'blocked', info.hitChecks.blocked, 'errors', errors.slice(0, 3))
    await context.close()
    assert.deepEqual(errors, [])
    assert.deepEqual(info.brokenImages, [])
    assert.equal(info.shadowMismatches, 0)
    assert.equal(info.observedGateClipping, false)
    assert.equal(info.cardOverlapCount, 0)
    assert.deepEqual(info.layout.violations, [])
    assert.equal(info.hitChecks.blocked, 0)
    if (mode === 'opening') assert.ok(info.initialGap.fraction >= .4 && info.initialGap.fraction <= .45)
    if (campaign) assert.equal(info.decision?.objective?.kind, 'flag')
  }
}

try {
  for (const mode of process.argv.length > 2 ? process.argv.slice(2) : ['wancheng', 'xiangyang']) await run(mode)
} finally {
  await browser.close()
}
