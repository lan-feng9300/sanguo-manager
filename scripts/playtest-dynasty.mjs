// Run against a local Vite server or production preview. All saves live in an isolated browser context.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'

const root = process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5173'
const output = resolve(process.env.PLAYTEST_OUTPUT ?? 'artifacts/playtests/dynasty')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PLAYTEST_BROWSER ?? 'chrome',
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
const errors = []
page.on('pageerror', error => errors.push(error.message))
const button = name => page.getByRole('button', { name, exact: typeof name === 'string' })
const click = name => button(name).click()
const shot = name => page.screenshot({ path: join(output, name + '.png') })
const read = key => page.evaluate(key => localStorage.getItem('sanguo-manager:' + key), key)
const state = async () => JSON.parse(await read('dynasty-v1')).state

try {
  await page.goto(root)
  await page.locator('[data-legend]').first().waitFor()
  // Pin only the opening draw. Every action after that uses the player controls.
  await page.evaluate(() => localStorage.setItem('sanguo-manager:opening-v1',
    JSON.stringify({ seed: 13456, lord: '刘备', choice: 'zhao' })))
  await page.reload()
  await button('开启新生涯').waitFor()
  assert.equal(await page.locator('[data-legend]').count(), 3)
  assert.equal(await page.locator('[data-legend] .talent-values').evaluateAll(rows => rows.every(row => {
    const box = row.getBoundingClientRect()
    return row.contains(document.elementFromPoint(box.left + box.width / 4, box.top + box.height / 2))
  })), true, '能力和潜力应显示在立绘上方')
  assert.equal(await page.locator('[data-lord]').count(), 9)
  await page.locator('[data-lord="曹操"]').click()
  await page.reload()
  await page.locator('[data-lord="曹操"][aria-pressed=true]').waitFor()
  await shot('开局')
  await click('开启新生涯')
  const start = await state()
  assert.equal(start.silver, 2300)
  assert.equal(start.dynasty.lord, '曹操')
  assert.notEqual(start.dynasty.rivals.wei, '曹操')
  assert.equal(start.cities.find(c => c.id === 'xu').commander, start.dynasty.rivals.wei)
  await click('察看襄阳')
  await shot('沙盘')
  await click('进入中军大帐')
  await shot('布阵')
  await click('出征襄阳')
  await page.locator('[data-battle-phase=battle]').waitFor({ timeout: 45000 })
  await click('1.5×')
  await page.locator('[data-battle-phase=finished]').waitFor({ timeout: 180000 })
  await click('战后论功')
  await click('前往帐前招降')
  const initial = await state()
  assert.equal(initial.result.captive.name, '文聘')
  await shot('招降')
  await click(/招降入营/)
  assert.equal((await state()).silver, initial.silver - 425)
  await page.reload()
  await button(/礼遇放归/).waitFor()
  for (const prisoner of initial.result.remainingCaptives) {
    assert.equal((await state()).result.captive.id, prisoner.id)
    await click(/礼遇放归/)
  }
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('sanguo-manager:dynasty-v1')).state.result.stamped)
  const conquered = await state()
  assert.equal(conquered.dynasty.tickets.town, 1)
  assert.equal(conquered.silver, initial.silver - 425 + 300 + 2 * 20)
  assert.equal(conquered.turn, 2)
  await page.reload()
  await click(/寻访令 ×/)
  await click('使用小城令寻访')
  const pending = (await state()).dynasty.pending
  await page.reload()
  await button('签入武将营').waitFor()
  await shot('寻访')
  assert.deepEqual((await state()).dynasty.pending, pending)
  await click('签入武将营')
  const signed = await state()
  assert.equal(signed.roster.at(-1).id, pending.id)
  assert.equal(signed.roster.length, 12)
  assert.equal(signed.dynasty.tickets.town, 0)
  await click('天下沙盘')
  for (let i = 0; i < 9; i++) await click('休整一旬')
  await click(/赛季回顾/)
  await shot('季报')
  const next = await state()
  assert.equal(next.turn, 11)
  assert.equal(next.dynasty.review.battles, 1)
  assert.equal(next.dynasty.review.recruits, 1)
  assert.equal(next.dynasty.review.signings, 1)
  assert.equal(next.roster.at(-1).age, pending.age + 1)
  await click('返回沙盘')
  await click('原版战役')
  await button(/继续新生涯/).waitFor()
  const classic = await read('campaign-v1')
  assert.equal(JSON.parse(classic).state.cities.find(c => c.id === 'xin').soldiers, 9820)
  await page.reload()
  await click(/继续新生涯/)
  await button('原版战役').waitFor()
  assert.equal((await state()).turn, 11)
  assert.equal(await read('campaign-v1'), classic)
  assert.deepEqual(errors, [])
  console.log('群雄初起验收通过', next.dynasty.review)
} catch (error) {
  await shot('异常现场').catch(() => {})
  throw error
} finally {
  await browser.close()
}
