import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { installBattleProbe } from './playtest/battle3d-probe.mjs'

const url = new URL('/?show=battle3d&playtest=1', process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5182')
const browser = await chromium.launch({ channel: process.env.PLAYTEST_BROWSER ?? 'chrome',
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.addInitScript(installBattleProbe)
  for (const [gesture, targets] of [
    ['click', ['cao-ren', 'cao-cao']],
    ['click', [{ x: 0, z: -2 }, { x: 0, z: 3 }]],
    ['drag', ['cao-ren', { x: 0, z: 3 }]],
  ]) {
    await page.goto(url.href)
    await page.getByRole('button', { name: '鸣鼓开战' }).click()
    for (const [index, spell] of ['fire', 'fog'].entries()) {
      const target = targets[index], card = page.locator('.b3-tactic.' + spell)
      const before = await page.evaluate(() => window.sanguoPlaytest.frame.strategy)
      if (gesture === 'click') {
        await card.click()
        assert.equal(await card.getAttribute('aria-pressed'), 'true')
        assert.match(await card.innerText(), /请选择落点/)
        assert.equal(await page.evaluate(() => window.sanguoPlaytest.events.filter((e) => e.kind === 'cast').length), index)
      } else {
        await card.hover()
        await page.mouse.down()
      }
      let pixel, expected
      if (typeof target === 'string') {
        const portrait = await page.locator('[data-unit="' + target + '"] .b3-portrait').boundingBox()
        pixel = { x: portrait.x + portrait.width / 2, y: portrait.y + portrait.height / 2 }
        expected = await page.evaluate((id) => window.sanguoPlaytest.frame.squads.find((s) => s.id === id), target)
      } else {
        expected = target
        pixel = await page.evaluate((point) => window.sanguoPlaytest.project(point), target)
      }
      if (gesture === 'drag') {
        await page.mouse.move(pixel.x, pixel.y, { steps: 3 })
        await page.mouse.up()
      } else await page.mouse.click(pixel.x, pixel.y)
      await page.waitForFunction((spell) => window.sanguoPlaytest.events.some((e) => e.kind === 'cast' && e.zone.spell === spell), spell)
      const result = await page.evaluate((spell) => ({
        point: window.sanguoPlaytest.events.find((e) => e.kind === 'cast' && e.zone.spell === spell).zone.point,
        strategy: window.sanguoPlaytest.frame.strategy,
      }), spell)
      assert.ok(Math.hypot(result.point.x - expected.x, result.point.z - expected.z) < 0.5, spell + ' 落点须命中所选位置')
      assert.ok(Math.abs(before - result.strategy - (spell === 'fire' ? 40 : 35)) < 2)
    }
    await page.waitForFunction(() => window.sanguoPlaytest.events.filter((e) => e.kind === 'activate').length >= 2)
    const events = await page.evaluate(() => window.sanguoPlaytest.events.filter((e) => ['cast', 'activate'].includes(e.kind)))
    assert.deepEqual(events.filter((e) => e.kind === 'cast').map((e) => e.zone.spell), ['fire', 'fog'])
    for (const e of events.filter((e) => e.kind === 'activate')) {
      assert.equal(e.tick - e.zone.tick, e.zone.spell === 'fire' ? 36 : 30)
    }
  }
  assert.deepEqual(errors, [])
  console.log('火墙与迷雾的点选、拖放、落点、扣费和生效时间均通过。')
} finally {
  await browser.close()
}
