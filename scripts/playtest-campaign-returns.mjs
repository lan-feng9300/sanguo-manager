import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { installBattleProbe } from './playtest/battle3d-probe.mjs'

const output = resolve(process.env.PLAYTEST_OUTPUT ?? 'artifacts/playtests/epic-scale/returns')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PLAYTEST_BROWSER ?? 'chrome',
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
await page.addInitScript(installBattleProbe)
await page.addInitScript(() => {
  // Independently sum changes observed on the battlefield, skipping tactical recovery inside the camp.
  const last = {}, field = {}
  window.addEventListener('sanguo:battle-step', ({ detail }) => {
    for (const s of detail.squads.filter((s) => s.side === 'shu')) {
      const previous = last[s.id]
      field[s.id] ??= 100
      if (!previous || !['resting', 'reserve'].includes(previous.state)) field[s.id] += s.stamina - (previous?.stamina ?? 100)
      last[s.id] = s
    }
  })
  window.fieldFitness = field
})
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
const jiang = page.locator('[data-reserve-seat="2"][data-reserve-officer="jiang-wei"]')
const cue = (kind, id) => page.waitForFunction(([kind, id]) =>
  window.sanguoPlaytest.events.some((e) => e.kind === kind && e.unitId === id), [kind, id])
const report = {}
try {
  await page.goto(new URL('/?playtest=1', process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5182').href)
  await page.getByRole('button', { name: '原版战役', exact: true }).click()
  await page.getByRole('button', { name: '察看宛城' }).click()
  await page.getByRole('button', { name: '进入中军大帐' }).click()
  await page.getByRole('button', { name: '出征宛城' }).click()
  await page.locator('[data-battle-phase=battle]').waitFor()
  await page.getByRole('button', { name: '1.5×', exact: true }).click()
  await page.waitForFunction(() => window.sanguoPlaytest.frame.squads.find((s) => s.id === 'zhang-fei').stamina < 92)
  await jiang.click()
  assert.equal(await jiang.getAttribute('aria-pressed'), 'true')
  const plate = page.locator('[data-unit="zhang-fei"]')
  const badge = await plate.locator('.b3-unit-badge').boundingBox()
  await page.mouse.move(badge.x + badge.width / 2, badge.y + badge.height / 2)
  const gong = plate.getByRole('button', { name: '鸣金撤防 张飞' })
  const hit = await gong.evaluate((n) => {
    const r = n.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2
    return { x, y, target: document.elementFromPoint(x, y)?.closest('button')?.getAttribute('aria-label') }
  })
  assert.equal(hit.target, '鸣金撤防 张飞')
  await page.mouse.click(hit.x, hit.y)
  await cue('withdraw', 'zhang-fei')
  await page.waitForFunction(() => window.sanguoPlaytest.frame.squads.find((s) => s.id === 'zhang-fei').state === 'resting')
  assert.ok(await jiang.isEnabled())
  assert.match(await jiang.innerText(), /100%/)
  const start = await page.locator('[data-reserve-officer="zhao-yun"]').boundingBox()
  const end = await page.locator('[data-terrain-lane="top"]').boundingBox()
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 3 })
  await page.mouse.up()
  await cue('rally', 'zhao-yun')
  assert.ok(await jiang.isEnabled())
  await page.locator('[data-battle-phase=finished]').waitFor({ timeout: 80000 })
  const { squads, events, expected, captured } = await page.evaluate(() => ({
    squads: window.sanguoPlaytest.frame.squads.filter((s) => s.side === 'shu'), events: window.sanguoPlaytest.events,
    expected: window.fieldFitness, captured: window.sanguoPlaytest.frame.pursuit?.captured ?? [],
  }))
  assert.ok(!events.some((e) => e.kind === 'march' && e.unitId === 'jiang-wei'))
  assert.ok(!events.some((e) => e.kind === 'cast'))
  await page.getByRole('button', { name: '战后论功' }).click()
  await page.locator('[data-honor]').first().waitFor()
  const honors = await page.locator('[data-honor]').evaluateAll((rows) => rows.map((r) => ({
    id: r.dataset.honor, name: r.querySelector('th').textContent, fitness: Number(r.dataset.stamina), score: r.dataset.rating,
    label: r.cells[1].textContent,
  })))
  assert.equal(honors.length, 9)
  for (const honor of honors) {
    const s = squads.find((s) => s.name === honor.name)
    assert.equal(honor.fitness, Math.max(0, Math.floor((s ? expected[s.id] : 100) + 1e-8)), honor.name + '实际战后体能')
    assert.equal(honor.score === 'bench', !s?.deployed, honor.name + '出战与评分')
    if (honor.score === 'bench') assert.equal(honor.label, '未出战')
  }
  const fei = honors.find((h) => h.id === 'fei')
  assert.ok(fei.fitness < 92 && squads.find((s) => s.id === 'zhang-fei').stamina === 100)
  assert.ok(honors.some((h) => h.id === 'jiang-wei' && h.score === 'bench' && h.fitness === 100))
  await page.screenshot({ path: join(output, '战后论功.png') })
  await page.getByRole('button', { name: /前往帐前招降|查看疆域战报/ }).click()
  for (const _ of captured) {
    if (!await page.getByRole('heading', { name: '帐前招降' }).count()) break
    await page.getByRole('button', { name: '礼遇放归', exact: true }).click()
  }
  const compareMap = async () => {
    await page.getByRole('heading', { name: '天下沙盘' }).waitFor()
    for (const h of honors) {
      const row = page.locator('[data-campaign-officer="' + h.id + '"]')
      assert.equal(Number(await row.getAttribute('data-stamina')), h.fitness, h.name)
      assert.equal(await row.getAttribute('data-rating'), h.score, h.name)
      if (h.score === 'bench') assert.match(await row.innerText(), /未出战/)
    }
  }
  await compareMap()
  await page.screenshot({ path: join(output, '天下沙盘.png') })
  await page.reload()
  await compareMap()
  await page.getByRole('button', { name: '武将状态下页' }).click()
  const garrison = await page.locator('[data-campaign-officer]').evaluateAll((rows) => rows.map((r) => ({
    id: r.dataset.campaignOfficer, score: r.dataset.rating, stamina: Number(r.dataset.stamina), text: r.textContent,
  })))
  assert.ok(garrison.length > 0 && garrison.every((h) => h.score === 'bench' && h.stamina === 100 && h.text.includes('未出战')))
  assert.deepEqual(errors, [])
  Object.assign(report, { passed: true, holdsReadySeat: true, honors, garrison, reloadMatches: true,
    withdrawnOfficer: { name: fei.name, inCamp: 100, campaign: fei.fitness }, consoleErrors: errors.length })
} catch (error) {
  Object.assign(report, { passed: false, failure: error.message, errors })
  await page.screenshot({ path: join(output, 'diagnostic.png') }).catch(() => {})
  throw error
} finally {
  await writeFile(join(output, 'telemetry.json'), JSON.stringify(report, null, 2))
  await browser.close()
}
