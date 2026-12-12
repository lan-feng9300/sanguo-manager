import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const url = new URL('/?playtest=1', process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5194')
const dir = resolve(process.env.PLAYTEST_OUTPUT ?? 'artifacts/playtests/milestone3/training-tiers')
const key = 'sanguo-manager:campaign-v1'
const dao = 'chen-dao'
const browser = await chromium.launch({ channel: process.env.PLAYTEST_BROWSER ?? 'chrome',
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'] })

async function startingSave() {
  const page = await browser.newPage()
  try {
    await page.goto(url.href)
    return await page.evaluate(async () => {
      const { Campaign } = await import('/src/core/campaign.ts')
      const game = new Campaign(207, true)
      const shield = game.campOfficer('chen-dao')
      // Isolate the 95+ mastery course and compare at the same star tier.
      Object.assign(shield, { rating: 73.0, battlePractice: { protection: 10 },
        ironWall: { coveredRounds: 3, impacts: 0, learned: true } })
      shield.fieldGrowth.rating = 66
      shield.fieldGrowth.limits.protection = 100
      game.formation = { ...game.formation, starters: ['zhang-fei', 'wei-yan', 'guan-yu', 'chen-dao', 'huang-zhong'],
        lanes: ['top', 'top', 'bot', 'mid', 'mid'], reserves: [null, null, null] }
      return game.snapshot()
    })
  } finally { await page.close() }
}

async function play(save, high) {
  const name = high ? 'high' : 'low'
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 },
    recordVideo: { dir, size: { width: 1280, height: 720 } } })
  const page = await context.newPage()
  const errors = []
  const results = { name, camp: [], errors }
  const shot = (label) => page.screenshot({ path: resolve(dir, name + '-' + label + '.png') })
  const button = (label) => page.getByRole('button', { name: label, exact: true })
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).state, key)
  const reportCamp = async () => {
    const { turn, silver, campAssignments, tournament, roster } = await saved()
    results.camp.push({ turn, silver, campAssignments, tournament, shield: roster.find(({ id }) => id === dao),
      trainee: roster.find(({ id }) => id === 'zhou') })
  }
  const member = (label) => page.getByRole('region', { name: '将领名册' }).getByRole('button', { name: new RegExp('^' + label) })
  const progress = page.locator('.training-assignments')
  const offer = page.getByRole('region', { name: '课程预报' })
  const form = page.locator('.field-training')
  const armyMember = (id) => page.locator('[data-camp-officer="' + id + '"]')
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('dialog', (dialog) => dialog.accept())

  await context.addInitScript(({ save, key, dao }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save))
    const totals = window.comparison = {}
    let last
    window.addEventListener('sanguo:battle-step', ({ detail }) => {
      const officer = detail.squads.find(({ id }) => id === dao)
      if (!officer) return
      if (!detail.tick) {
        totals.opening = { ...officer }
        return
      }
      if (totals.trigger === undefined && officer.shieldUntil > detail.elapsed) totals.trigger = detail.elapsed
      if (last && totals.firstShieldHit === undefined && officer.numbers.shieldSaved > (last.shieldSaved ?? 0)) {
        const blocked = officer.numbers.shieldSaved - (last.shieldSaved ?? 0)
        const taken = officer.numbers.taken - last.taken
        totals.firstShieldHit = { at: detail.elapsed, blocked, taken, reduction: blocked / (blocked + taken) }
      }
      last = officer.numbers
    })
  }, { save, key, dao })

  const openWan = async () => {
    await button('察看宛城').click()
    await button('进入中军大帐').click()
  }
  const toMap = async () => {
    await button('返回中军大帐').click()
    await button('返回天下').click()
  }
  try {
    await page.goto(url.href)
    await button('报名短届演武').click()
    await button('前往演武整备').click()
    await button('武将特训').click()
    await member(high ? '陈到' : '周仓').click()
    if (!high) await page.getByRole('radio', { name: /攻坚/ }).check()
    const price = high ? 180 : 25
    const training = button('安排特训 · ' + price + ' 银')
    assert.match(await form.innerText(), high ? /高阶 · 占 1 席 4 旬 · 第 5 旬归队/ : /入门 · 占 1 席 1 旬 · 第 2 旬归队/)
    if (high) {
      assert.match(await offer.innerText(), /防护 95 → 100/)
      assert.match(await offer.innerText(), /缺席 首轮第 2 旬、半决赛第 4 旬/)
      assert.match(await offer.innerText(), /铁壁升至 3 级，减伤 82%/)
    } else {
      assert.doesNotMatch(await offer.innerText(), /缺席/)
      results.forecast = await offer.innerText()
    }
    await shot('preview')
    await training.click()
    assert.ok(await training.isDisabled())
    assert.equal((await saved()).silver, 1800 - price)
    await reportCamp()
    await toMap()
    await button('休整一旬').click()
    await page.reload()
    await button('进入演武大帐').click()
    if (high) {
      assert.ok(await button('出战首轮').isDisabled())
      assert.equal(await armyMember(dao).getAttribute('data-status'), '留营至第 5 旬')
      await shot('first-round-blocked')
    } else {
      assert.ok(await button('出战首轮').isEnabled())
      while (!await armyMember('zhou').count() && await button('下页').isEnabled()) await button('下页').click()
      assert.equal(await armyMember('zhou').getAttribute('aria-disabled'), 'false')
      await shot('first-round-ready')
    }
    await button('武将特训').click()
    await member(high ? '陈到' : '周仓').click()
    assert.match(await form.innerText(), new RegExp('已用 ' + Number(high) + ' / 2 席 · 库银 ' + (1800 - price)))
    if (high) assert.match(await progress.innerText(), /陈到.*已过 1\/4 旬.*第 5 旬归队.*已付 180 银/)
    else assert.match(await progress.innerText(), /留营期间无法出战/)
    await reportCamp()
    await shot('refreshed')
    await toMap()
    // Both branches skip the same round so the formal battle has identical conditions.
    await button('休整一旬').click()
    if (high) {
      await openWan()
      assert.ok(await button('出征宛城').isDisabled())
      await button('武将特训').click()
      await member('陈到').click()
      assert.match(await progress.innerText(), /陈到.*已过 2\/4 旬/)
      await reportCamp()
      await toMap()
    }
    await button('休整一旬').click()
    await button('休整一旬').click()
    await page.reload()
    await openWan()
    assert.ok(await button('出征宛城').isEnabled())
    await button('武将特训').click()
    await member('陈到').click()
    const protection = page.locator('[data-training-ability=protection]')
    assert.equal(await protection.innerText(), high ? '100' : '95')
    assert.match(await form.innerText(), high ? /铁壁死守 · 3 级.*82%/ : /铁壁死守 · 2 级.*74%/)
    if (high) assert.match(await form.innerText(), /已到个人上限/)
    assert.equal((await saved()).silver, 1800 - price)
    await reportCamp()
    await shot('ready')
    await button('返回中军大帐').click()
    await button('出征宛城').click()
    await page.locator('[data-battle-phase=battle]').waitFor()
    await button('1.5×').click()
    await page.waitForFunction(() => window.comparison.firstShieldHit, undefined, { timeout: 70000 })
    await shot('shield-hit')
    await page.locator('[data-battle-phase=finished]').waitFor({ timeout: 110000 })
    await button('战后论功').click()
    results.combat = await page.evaluate(() => window.comparison)
    const review = page.getByLabel('铁壁减伤')
    await review.scrollIntoViewIfNeeded()
    assert.match(await review.innerText(), high ? /陈到 3 级/ : /陈到 2 级/)
    await shot('review')
    const after = await saved()
    results.battle = { won: after.result.won, decision: after.result.decision, covers: after.result.statistics.covers,
      units: after.result.statistics.units }
    assert.equal(after.silver, 1800 - price)
    await page.reload()
    assert.deepEqual((await saved()).result.statistics, after.result.statistics)
    assert.deepEqual(errors, [])
  } finally {
    const video = page.video()
    await context.close()
    await video.saveAs(resolve(dir, name + '.webm'))
    await video.delete()
    await writeFile(resolve(dir, name + '.json'), JSON.stringify(results, null, 2))
  }
  return results
}

async function verifyExpeditionQuote(save) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const button = (label) => page.getByRole('button', { name: label, exact: true })
  const quote = page.locator('[aria-label="出征报价"]')
  await page.route((requestUrl) => requestUrl.pathname === '/src/core/economy.ts', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, body: await response.text() +
      '\nEXPEDITION_TARGET_PRICING.wan = { base: 30, bands: [{ upto: 6000, unit: 0.01 }, { unit: 0.03 }] };\n' })
  })
  const openCamp = async (silver) => {
    await page.goto(url.href)
    await page.evaluate(async ({ save, key, silver }) => {
      save.state.silver = silver
      localStorage.setItem(key, JSON.stringify(save))
    }, { save, key, silver })
    await page.reload()
    await button('察看宛城').click()
    await button('进入中军大帐').click()
  }
  try {
    await openCamp(0)
    const rejected = await quote.innerText()
    assert.ok(await button('出征宛城').isDisabled())
    assert.match(await page.locator('.camp-rejection').innerText(), /库银不足/)
    await quote.scrollIntoViewIfNeeded()
    await page.screenshot({ path: resolve(dir, 'expedition-quote-blocked.png') })
    const cost = Number(rejected.match(/([\d,]+) 银/)?.[1].replaceAll(',', ''))
    assert.ok(cost > 0)
    await openCamp(cost)
    const before = await page.locator('.camp-accounts').innerText()
    const quoted = await quote.innerText()
    assert.equal(quoted, rejected)
    await button('出征宛城').click()
    await button('调整阵型').click({ timeout: 10000 })
    assert.equal(await page.locator('.camp-accounts').innerText(), before)
    assert.equal(await quote.innerText(), quoted)
    assert.ok(await button('出征宛城').isEnabled())
    await writeFile(resolve(dir, 'expedition-quote.json'), JSON.stringify({ quoted, rejected, afterCancel: before }, null, 2))
  } finally { await page.close() }
}

try {
  await mkdir(dir, { recursive: true })
  const save = await startingSave()
  await writeFile(resolve(dir, 'starting-save.json'), JSON.stringify(save, null, 2))
  if (process.argv.includes('--quote-only')) {
    await verifyExpeditionQuote(save)
  } else {
    const outcomes = await Promise.allSettled([play(save, false), play(save, true)])
    for (const outcome of outcomes) if (outcome.status === 'rejected') console.error(outcome.reason)
    const [low, high] = outcomes.map((outcome) => {
      if (outcome.status === 'rejected') throw outcome.reason
      return outcome.value
    })
    const snapshot = (row) => {
      const { id, arm, stars, lane, x, z, troops, stamina, morale, order } = row.combat.opening
      return { id, arm, stars, lane, x, z, troops, stamina, morale, order }
    }
    assert.deepEqual(snapshot(low), snapshot(high))
    assert.equal(low.combat.trigger, high.combat.trigger)
    assert.equal(low.combat.firstShieldHit.at, high.combat.firstShieldHit.at)
    assert.ok(Math.abs(low.combat.firstShieldHit.reduction - 0.74) < 0.0001)
    assert.ok(Math.abs(high.combat.firstShieldHit.reduction - 0.82) < 0.0001)
    const wall = (run) => run.battle.units.find(({ id }) => id === dao).numbers.shieldSaved
    assert.ok(wall(high) > wall(low))
    const summary = { campaignSeed: save.seed, battleSeed: 316, turn: 5, speed: 1.5, opening: snapshot(low),
      low: { firstShieldHit: low.combat.firstShieldHit, saved: wall(low), trigger: low.combat.trigger, won: low.battle.won },
      high: { firstShieldHit: high.combat.firstShieldHit, saved: wall(high), trigger: high.combat.trigger, won: high.battle.won } }
    console.log(summary)
    await writeFile(resolve(dir, 'comparison.json'), JSON.stringify(summary, null, 2))
    await verifyExpeditionQuote(save)
  }
} finally { await browser.close() }
