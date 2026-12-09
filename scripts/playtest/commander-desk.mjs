import assert from 'node:assert/strict'

export async function measureCommanderDesk(page) {
  const { width, height } = page.viewportSize()
  const viewport = { x: 0, y: 0, width, height }
  const boxes = {}
  async function measure(name, element, container = viewport) {
    const box = await element.boundingBox()
    assert.ok(box && box.width > 0 && box.height > 0, name + ' 应可见')
    const inside = box.x >= container.x - 0.1 && box.y >= container.y - 0.1 &&
      box.x + box.width <= container.x + container.width + 0.1 &&
      box.y + box.height <= container.y + container.height + 0.1
    assert.ok(inside, name + ' 越界 ' + JSON.stringify({ box, container }))
    boxes[name] = box
    return box
  }
  for (const lane of ['左翼', '中军', '右翼']) {
    const row = page.getByRole('group', { name: lane, exact: true })
    await measure(lane, row)
    await measure(lane + '文字', row.locator('span'))
    for (const [order, name] of [['guard', '守'], ['push', '推'], ['attack', '攻']]) {
      await measure(lane + name, row.locator('[data-order="' + order + '"]'))
    }
  }
  const cards = page.locator('.b3-reserve-card')
  assert.equal(await cards.count(), 3)
  for (const [index, card] of (await cards.all()).entries()) {
    const name = '后营' + (index + 1)
    const box = await measure(name, card)
    assert.ok(box.height >= 118 && box.height <= 132, name + '卡高 ' + box.height)
    for (const [part, selector] of [['头像', '.b3-card-art'], ['姓名', 'strong'], ['体能', 'small'], ['奇兵', '.b3-raider']]) {
      const element = card.locator(selector)
      await measure(name + part, element, box)
      if (part === '体能') assert.match(await element.innerText(), /\d+%/)
    }
    assert.ok(await card.locator('img').evaluate((img) => img.complete && img.naturalWidth > 0))
  }
  await measure('诸葛亮', page.locator('.b3-advisor-face'))
  await measure('计谋条', page.getByRole('meter', { name: '计谋值' }))
  await measure('计谋值', page.locator('.b3-advisor small'))
  for (const [spell, name] of [['fire', '火墙'], ['fog', '迷雾']]) {
    const card = page.locator('.b3-tactic.' + spell)
    const box = await measure(name, card)
    await measure(name + '说明', card.locator('.b3-tactic-label'), box)
  }
  return { viewport, boxes }
}
