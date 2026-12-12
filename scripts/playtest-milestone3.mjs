import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright'

const url = new URL('/?playtest=1', process.env.PLAYTEST_URL ?? 'http://127.0.0.1:5191')
const output = resolve(process.env.PLAYTEST_OUTPUT ?? 'artifacts/playtests/milestone3')
const saveKey = 'sanguo-manager:campaign-v1'
const browser = await chromium.launch({ channel: process.env.PLAYTEST_BROWSER ?? 'chrome',
  args: ['--enable-webgl', '--enable-unsafe-swiftshader'] })
const names = {
  'dian-wei': '典韦', 'zhang-fei': '张飞', 'guan-yu': '关羽', 'huang-zhong': '黄忠', 'wei-yan': '魏延',
  'chen-dao': '陈到', 'zhao-yun': '赵云', 'ma-chao': '马超', 'jiang-wei': '姜维',
}
const rounds = [
  { name: '首轮', turn: 2, opponent: '文聘' },
  { name: '半决赛', turn: 4, opponent: '曹操' },
  { name: '决赛', turn: 6, opponent: '周瑜' },
]
const routes = {
  A: [
    { starters: ['zhang-fei', 'wei-yan', 'guan-yu', 'dian-wei', 'huang-zhong'], lanes: ['top', 'top', 'mid', 'bot', 'bot'], won: true },
    { starters: ['zhang-fei', 'wei-yan', 'guan-yu', 'dian-wei', 'huang-zhong'], lanes: ['top', 'top', 'mid', 'mid', 'bot'], won: true },
    { starters: ['zhang-fei', 'wei-yan', 'chen-dao', 'dian-wei', 'zhao-yun'], lanes: ['top', 'top', 'bot', 'mid', 'mid'], won: true },
  ],
  B: [
    { starters: ['dian-wei', 'wei-yan', 'guan-yu', 'chen-dao', 'huang-zhong'], lanes: ['top', 'top', 'mid', 'bot', 'bot'], won: true },
    { starters: ['zhang-fei', 'wei-yan', 'guan-yu', 'chen-dao', 'huang-zhong'], lanes: ['top', 'top', 'bot', 'mid', 'mid'], won: false },
  ],
}

async function createFixture() {
  const page = await browser.newPage()
  try {
    await page.goto(url.toString())
    await page.getByRole('button', { name: '原版战役', exact: true }).click()
    assert.match(await page.getByRole('region', { name: '荆襄短届演武' }).innerText(), /己将赛后送还，重伤缺阵三旬/)
    return await page.evaluate(async () => {
      const { Campaign } = await import('/src/core/campaign.ts')
      const campaign = new Campaign(207, true)
      Object.assign(campaign.campOfficer('fei'), { injured: 3, stamina: 43 })
      Object.assign(campaign.campOfficer('huang-zhong'), { injured: 3, stamina: 61 })
      for (const id of ['zhao', 'ma-chao', 'jiang-wei', 'zhou']) campaign.campOfficer(id).stamina = 69
      return JSON.stringify(campaign.snapshot())
    })
  } finally { await page.close() }
}

async function play(route, fixture) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 },
    recordVideo: { dir: output, size: { width: 1280, height: 720 } } })
  const page = await context.newPage()
  const errors = []
  const report = { route, setup: [], rounds: [], errors }
  const shot = (name) => page.screenshot({ path: resolve(output, `${route}-${name}.png`) })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).state, saveKey)
  const slots = (kind, index) => page.locator(`[data-camp-slot="${kind}"][data-camp-slot-index="${index}"]`)
  const roster = (state) => state.roster.map(({ id, name, rating, stamina, injured, captured, army, battlePractice, ironWall }) =>
    ({ id, name, rating, stamina, injured, captured, troops: army?.troops, battlePractice, ironWall }))
  const saveSummary = (state) => ({
    turn: state.turn, grain: state.grain, silver: state.silver, morale: state.morale, tournament: state.tournament,
    xin: state.cities.find(({ id }) => id === 'xin').soldiers, roster: roster(state),
  })
  page.on('pageerror', (error) => errors.push(error.message))
  await context.addInitScript(({ fixture, saveKey }) => {
    if (!localStorage.getItem(saveKey)) localStorage.setItem(saveKey, fixture)
    window.battleTimes = []
    window.addEventListener('sanguo:battle-step', ({ detail }) => {
      if (!window.battleTimes.length) window.battleTimes.push(detail)
      window.lastBattle = detail
    })
  }, { fixture, saveKey })

  async function selectMember(id) {
    const member = button('名册 ' + names[id])
    const previous = button('上页'), next = button('下页')
    while (!await member.count() && await previous.isEnabled()) await previous.click()
    while (!await member.count() && await next.isEnabled()) await next.click()
    await member.click({ timeout: 5000 })
  }

  async function selectSeat(slot) {
    await slot.click()
    await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click()
  }

  async function arrange(layout) {
    for (let index = 0; index < layout.starters.length; index++) {
      const slot = slots('starter', index), id = layout.starters[index]
      if (await slot.getAttribute('data-assigned') !== id) {
        await selectMember(id)
        await slot.click()
        assert.equal(await slot.getAttribute('data-assigned'), id)
      }
      if (await slot.getAttribute('data-start-lane') !== layout.lanes[index]) {
        await selectSeat(slot)
        await page.getByLabel('首发战线', { exact: true }).selectOption(layout.lanes[index])
      }
    }
    const state = await saved()
    for (let index = 0; index < state.formation.reserves.length; index++) {
      const id = state.formation.reserves[index]
      const member = state.roster.find((hero) => hero.id === (id === 'zhao-yun' ? 'zhao' : id))
      if (!member || !member.injured && !member.captured && member.army.troops) continue
      await selectSeat(slots('reserve', index))
      await button('撤下休整').click()
    }
    await page.evaluate(() => window.scrollTo(0, 0))
  }

  try {
    await page.goto(url.toString())
    if (route === 'A') await button('报名短届演武').click()
    await page.reload()
    async function openTraining() {
      if (route === 'A') await button('前往演武整备').click()
      else {
        await button('察看宛城').click()
        await button('进入中军大帐').click()
      }
      await button('武将特训').click()
    }
    await openTraining()
    const choice = route === 'A' ? '张飞' : '陈到'
    const member = (name) => page.getByRole('region', { name: '将领名册' }).getByRole('button', { name: new RegExp('^' + name) })
    await member('黄忠').click()
    await shot('common-recovery')
    report.setup.push(saveSummary(await saved()))
    await button('安排康复 · 100 银').click()
    await member(choice).click()
    await shot('training-preview')
    if (route === 'A') await button('安排康复 · 100 银').click()
    else await button('安排特训 · 110 银').click()
    assert.equal(await button(route === 'A' ? '安排康复 · 100 银' : '安排特训 · 110 银').isDisabled(), true)
    await member(route === 'A' ? '陈到' : '张飞').click()
    assert.match(await page.locator('.field-training-form').innerText(), /训练营两席已满/)
    await shot('two-seats-full')
    report.setup.push(saveSummary(await saved()))
    await page.reload()
    await openTraining()
    assert.match(await page.locator('.training-assignments').innerText(), new RegExp(choice + '.*第 ' + (route === 'A' ? 2 : 4) + ' 旬'))
    assert.match(await page.locator('.training-assignments').innerText(), /黄忠.*第 2 旬/)
    await shot('training-reload')
    await button('返回中军大帐').click()
    await button('返回天下').click()
    await button('休整一旬').click()
    if (route === 'B') {
      await button('休整一旬').click()
      await button('报名短届演武').click()
      await button('休整一旬').click()
    }
    const settled = await saved()
    assert.match(settled.log.join(' '), /黄忠完成康复，体能 100%/)
    assert.equal(settled.roster.find(({ id }) => id === 'fei').injured, 0)
    report.setup.push(saveSummary(settled))

    for (const [index, layout] of routes[route].entries()) {
      const round = { ...rounds[index], turn: rounds[index].turn + (route === 'B' ? 2 : 0) }
      await button('进入演武大帐').click()
      await arrange(layout)
      const before = await saved()
      assert.equal(before.turn, round.turn)
      assert.deepEqual(before.formation.starters, layout.starters)
      assert.deepEqual(before.formation.lanes, layout.lanes)
      await shot(`round-${index + 1}-camp`)
      await button('出战' + round.name).click()
      await page.locator('[data-battle-phase=battle]').waitFor()
      await button('1.5×').click()
      await page.waitForFunction(() => window.lastBattle?.elapsed > 10, undefined, { timeout: 45000 })
      await shot(`round-${index + 1}-field`)
      await page.locator('[data-battle-phase=finished]').waitFor({ timeout: 110000 })
      await button('战后论功').click()
      const completed = await saved()
      const result = completed.result
      assert.equal(result.won, layout.won)
      assert.equal(result.tournamentRound, index)
      assert.match(await page.locator('.spoils-heading').innerText(), new RegExp(round.name))
      const captured = result.statistics.units.filter(({ side, casualty }) => side === 'shu' && casualty === 'captured')
      for (const unit of captured) {
        const honor = result.honors.find(({ officer }) => officer.name === unit.name)
        assert.equal(unit.survivors, 0)
        assert.equal(honor.survivors, 0)
        assert.equal(honor.returnedFromCapture, true)
        assert.equal(honor.condition.injured, 3)
        assert.ok(!honor.condition.captured)
      }
      const defense = result.statistics.units.filter(({ side }) => side === 'wei').map(({ id, name, arm, full }) => ({ id, name, arm, full }))
      const stats = { ...round, before: saveSummary(before), formation: before.formation, defense, result }
      if (route === 'B' && index === 0) {
        const cell = page.locator('[data-honor="chen-dao"] [data-iron-wall-result]')
        await cell.scrollIntoViewIfNeeded()
        assert.match(await cell.innerText(), /习得铁壁死守.*本场护弓 \+3/)
      }
      await shot(`round-${index + 1}-review`)
      if (captured.length) {
        await page.locator('[data-returned-from-capture="true"]').first().scrollIntoViewIfNeeded()
        await shot(`round-${index + 1}-returned`)
      }
      await page.reload()
      if (captured.length) assert.match(await page.locator('[data-returned-from-capture="true"]').first().innerText(), /本场被俘，赛后送还归营.*重伤缺阵 3 旬/)
      await button('结算本轮 · 返回沙盘').click()
      await page.locator('[data-campaign-page=map]').waitFor()
      const after = await saved()
      stats.after = saveSummary(after)
      assert.equal(after.turn, before.turn + 1)
      assert.equal(after.cities.find(({ id }) => id === 'xin').soldiers,
        before.cities.find(({ id }) => id === 'xin').soldiers - result.statistics.units.filter(({ side }) => side === 'shu')
          .reduce((losses, unit) => losses + unit.full - unit.survivors, 0))
      assert.deepEqual(completed.cities.map(({ id, owner }) => [id, owner]),
        before.cities.map(({ id, owner }) => [id, owner]))
      assert.deepEqual(after.cities.filter(({ owner }) => owner === 'shu').map(({ id }) => id),
        before.cities.filter(({ owner }) => owner === 'shu').map(({ id }) => id))
      report.rounds.push(stats)
      await page.reload()
      const reloaded = await saved()
      assert.deepEqual(reloaded.tournament, after.tournament)
      assert.deepEqual(roster(reloaded), roster(after))
      assert.equal(reloaded.silver, after.silver)
      if (!after.tournament.finish) await button('休整一旬').click()
      await page.evaluate(() => { window.lastBattle = undefined })
      console.log(route, round.name, result.won, result.decision.time, result.survivors)
    }
    const final = await saved()
    assert.equal(final.tournament.finish, route === 'A' ? 'champion' : 'semifinalist')
    assert.equal(final.tournament.silverAwarded, route === 'A' ? 360 : 100)
    assert.deepEqual(errors, [])
    await page.getByRole('region', { name: '荆襄短届演武' }).scrollIntoViewIfNeeded()
    await shot('result')
    const guan = (state) => state.roster.find(({ id }) => id === 'guan-yu')
    const dian = (state) => state.roster.find(({ id }) => id === 'dian-wei')
    assert.equal(guan(final).injured, route === 'A' ? 1 : 3)
    assert.equal(guan(final).army.troops, 0)
    assert.ok(!guan(final).captured)
    if (route === 'A') assert.equal(dian(final).injured, 3)
    const enrolled = (state) => roster(state).reduce((sum, officer) => sum + (officer.troops ?? 0), 0)
    assert.equal(enrolled(final), saveSummary(final).xin)
    report.return = [saveSummary(final)]
    const restNeeded = route === 'A' ? Math.max(guan(final).injured, dian(final).injured) : guan(final).injured
    for (let rest = 0; rest < restNeeded; rest++) {
      await button('休整一旬').click()
      report.return.push(saveSummary(await saved()))
    }
    await page.reload()
    const homeAgain = await saved()
    assert.equal(guan(homeAgain).injured, 0)
    assert.equal(guan(homeAgain).army.troops, 150)
    assert.equal(enrolled(homeAgain), enrolled(final))
    assert.equal(saveSummary(homeAgain).xin, saveSummary(final).xin)
    const namesReturned = route === 'A' ? ['关羽', '典韦'] : ['关羽']
    const transfers = homeAgain.troopMovements.filter(({ to, turn }) => namesReturned.includes(to) && turn > final.turn)
    for (const name of namesReturned) {
      assert.equal(transfers.filter(({ to }) => to === name).reduce((sum, transfer) => sum + transfer.troops, 0), 150)
    }
    report.returnTransfers = transfers
    await button('察看宛城').click()
    await button('进入中军大帐').click()
    const guanSlot = slots('starter', 2)
    if (await guanSlot.getAttribute('data-assigned') !== 'guan-yu') {
      await selectMember('guan-yu')
      await guanSlot.click()
    }
    assert.equal(await guanSlot.getAttribute('data-assigned'), 'guan-yu')
    assert.ok(!(await guanSlot.getAttribute('class')).includes('camp-unfit'))
    if (route === 'A') {
      const dianSlot = slots('starter', 3)
      assert.equal(await dianSlot.getAttribute('data-assigned'), 'dian-wei')
      assert.ok(!(await dianSlot.getAttribute('class')).includes('camp-unfit'))
    }
    await shot('guan-yu-back')
  } finally {
    const video = page.video()
    await context.close()
    await video.saveAs(resolve(output, route + '.webm'))
    await video.delete()
    await writeFile(resolve(output, route + '.json'), JSON.stringify(report, null, 2))
  }
}

try {
  await mkdir(output, { recursive: true })
  const fixture = await createFixture()
  await writeFile(resolve(output, 'starting-save.json'), fixture)
  const selected = process.argv.slice(2)
  const outcomes = await Promise.allSettled((selected.length ? selected : ['A', 'B']).map(route => play(route, fixture)))
  for (const outcome of outcomes) if (outcome.status === 'rejected') {
    console.error(outcome.reason)
    process.exitCode = 1
  }
} finally { await browser.close() }
