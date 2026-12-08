import { Battle } from './battle'
import {
  cities,
  factions,
  grow,
  hero,
  Random,
  roads,
  stars,
  type Attribute,
  type City,
  type Faction,
  type Hero,
} from './model'
export const offers = [
  { name: '安家费', cost: 160, value: 15 },
  { name: '高额重金', cost: 320, value: 30 },
  { name: '主将之位', cost: 0, value: 30 },
]
export type Disposition = 'recruit' | 'ransom' | 'release'
export interface Result {
  won: boolean
  city: string
  mvp: Hero
  before: number
  after: number
  captive?: Hero
  disposition?: Disposition
  dealt: boolean
  stamped: boolean
  source: string
  survivors: number
}
export interface March {
  southbound?: boolean
  from: string
  to: string
  owner: Faction
  troops: number
  arrival: number
}
export class Campaign {
  rng: Random
  cities = cities()
  turn = 1
  silver = 1800
  reserve: Record<Faction, number> = {
    shu: 0,
    wei: 1600,
    wu: 1500,
    local: 1900,
  }
  roster: Hero[] = [
    hero('zhao', '赵云', 24, 91.4, 99, 'lance'),
    hero('fei', '张飞', 31, 85, 96, 'roar'),
    hero('liang', '诸葛亮', 26, 95, 100, 'fire', '谋略'),
    hero('zhou', '周仓', 28, 69, 84),
  ]
  lineup = ['zhao', 'fei', 'liang']
  board: (Hero | null)[] = [null, null, null]
  opened = [false, false, false]
  dry = 0
  issue = 0
  log = ['新野军旗初立，探马已至宛城。']
  marches: March[] = []
  siege = 0
  displaced: { name: string; owner: Faction }[] = []
  favor: Record<string, number> = {}
  trained: string[] = []
  battle?: Battle
  target?: City
  origin?: City
  result?: Result
  usedNames = new Set<string>()
  constructor(seed = 207) {
    this.rng = new Random(seed)
    this.roster.forEach((h) => this.usedNames.add(h.name))
  }
  get south() {
    return Math.max(0, 4 - this.turn)
  }
  private northernBase() {
    return this.cities.find((c) => c.owner === 'wei' && c.commander === '曹操')
  }
  get southStrength() {
    if (this.south === 0) return this.siege
    return (
      this.marches.find((m) => m.southbound)?.troops ??
      Math.min(3200, this.northernBase()?.soldiers ?? 0)
    )
  }
  get active() {
    return this.lineup.map((id) => this.roster.find((h) => h.id === id)!)
  }
  get holdings() {
    return this.cities.filter((c) => c.owner === 'shu').length
  }
  source(c: City) {
    return this.cities
      .filter(
        (s) =>
          s.owner === 'shu' &&
          roads.some(
            (pair) =>
              pair.includes(s.id) && pair.includes(c.id) && s.id !== c.id,
          ),
      )
      .sort((a, b) => b.soldiers - a.soldiers)[0]
  }
  field(s: City) {
    return Math.max(0, Math.floor((s.soldiers * 0.95) / 10) * 10)
  }
  recruit(i: number) {
    if (i < 0 || i > 2 || this.opened[i]) return
    const pool = [
      hero('jiangwei', '姜维', 17, 56, 97, undefined, '统御'),
      hero('luxun', '陆逊', 18, 59, 95, undefined, '谋略'),
      hero('liao', '廖化', 20, 68, 84),
      hero('lei', '雷铜', 25, 63, 76),
      hero('yi', '伊籍', 29, 65, 81, undefined, '治政'),
    ].filter((h) => !this.usedNames.has(h.name))
    const must = this.dry >= 9
    let h: Hero
    if (pool.length && this.rng.next() < 0.75) {
      const list = must ? pool.filter((p) => stars(p.cap) >= 6) : pool
      h = list[this.rng.int(list.length)] ?? this.cadet(must)
    } else h = this.cadet(must)
    this.dry = stars(h.cap) >= 6 ? 0 : this.dry + 1
    this.usedNames.add(h.name)
    this.board[i] = h
    this.opened[i] = true
    this.roster.push(h)
    return h
  }
  private cadet(must: boolean) {
    const given = ['珩', '岳', '衡', '昭', '昂', '恪', '烈', '朗', '瑾', '晟'],
      family = ['韩', '杜', '许', '邵', '杨', '陈', '凌', '沈', '顾', '何']
    let n = this.rng.int(100)
    while (
      this.usedNames.has(
        family[Math.floor((n % 100) / 10)] +
          given[n % 10] +
          (n >= 100 ? String(Math.floor(n / 100)) : ''),
      )
    )
      n++
    const name =
      family[Math.floor((n % 100) / 10)] +
      given[n % 10] +
      (n >= 100 ? String(Math.floor(n / 100)) : '')
    return hero(
      'cadet' + n,
      name,
      17 + this.rng.int(4),
      48 + this.rng.int(15),
      must ? 94 : 72 + this.rng.int(26),
    )
  }
  renew(paid = true) {
    if (paid && (!this.opened.every(Boolean) || this.silver < 240)) return false
    if (paid) this.silver -= 240
    this.board = [null, null, null]
    this.opened = [false, false, false]
    this.issue++
    return true
  }
  swap(slot: number, id: string) {
    const h = this.roster.find((v) => v.id === id)
    if (
      this.battle ||
      slot < 0 ||
      slot > 2 ||
      !h ||
      h.injured ||
      h.trained === this.turn ||
      this.lineup.includes(id)
    )
      return false
    this.lineup[slot] = id
    return true
  }
  train(id: string, attr: Attribute) {
    const h = this.roster.find((v) => v.id === id)
    if (
      this.battle ||
      !h ||
      h.injured ||
      h.attrs[attr] >= h.cap ||
      this.lineup.includes(id) ||
      this.trained.includes(id) ||
      this.trained.length >= 2 ||
      this.silver < 80
    )
      return false
    this.silver -= 80
    this.trained.push(id)
    h.trained = this.turn
    grow(h, attr, 0.8 + this.rng.int(8) / 10)
    return true
  }
  start(id: string) {
    const c = this.cities.find((c) => c.id === id)
    if (
      !c ||
      c.owner === 'shu' ||
      this.battle ||
      this.south === 0 ||
      this.active.some((h) => h.injured || h.trained === this.turn)
    )
      return
    const source = this.source(c)
    if (!source || this.field(source) < 60) return
    this.origin = source
    this.target = c
    const own = this.field(source)
    source.soldiers -= own
    this.result = undefined
    this.battle = new Battle(
      this.rng.int(2 ** 31),
      this.active,
      own,
      c.soldiers,
      c.commander,
      c.name,
    )
    return this.battle
  }
  settle() {
    const b = this.battle,
      c = this.target,
      s = this.origin
    if (!b || !c || !s || !['won', 'lost'].includes(b.phase) || this.result)
      return this.result
    const won = b.phase === 'won',
      mvp = this.active[b.clip().mvp],
      before = mvp.rating
    const loss =
      won && b.own >= b.enemy && b.survivors(true) >= b.own * 0.95 ? 35 : 45
    this.active.forEach((h) => {
      if (h.stamina < 40 && this.rng.next() < 0.35) h.injured = 2
      h.stamina = Math.max(0, h.stamina - loss)
      grow(h, h.specialty, h === mvp && won ? 1.6 : 0.5)
    })
    const survivors = b.survivors(true)
    c.soldiers = b.survivors(false)
    if (!won) s.soldiers += survivors
    const captive =
      won && b.caught
        ? hero('capt-' + c.commander, c.commander, 29, 78.8, 92)
        : undefined
    this.result = {
      won,
      city: c.name,
      mvp,
      before,
      after: mvp.rating,
      captive,
      dealt: !captive,
      stamped: false,
      source: s.id,
      survivors,
    }
    return this.result
  }
  terms(selected: number[]) {
    const bits = [...new Set(selected)].map((i) => offers[i]).filter(Boolean)
    return {
      cost: bits.reduce((s, b) => s + b.cost, 0),
      will: Math.min(
        100,
        42 +
          (this.favor[this.target?.commander ?? ''] ?? 0) +
          bits.reduce((s, b) => s + b.value, 0),
      ),
    }
  }
  dispose(action: Disposition, chips: number[] = []) {
    const r = this.result,
      h = r?.captive
    if (!r || r.dealt || !h || !this.target) return false
    const { cost, will } = this.terms(chips),
      owner = this.target.owner
    if (action === 'recruit') {
      if (will < 80 || cost > this.silver) return false
      this.silver -= cost
      this.reserve[owner] += cost
      this.roster.push(h)
      this.usedNames.add(h.name)
    }
    if (action === 'ransom') {
      const cash = Math.min(450, this.reserve[owner])
      this.reserve[owner] -= cash
      this.silver += cash
    }
    if (action === 'release')
      this.favor[h.name] = (this.favor[h.name] ?? 0) + 15
    r.disposition = action
    r.dealt = true
    return true
  }
  stamp() {
    const r = this.result,
      c = this.target
    if (!r || !c || !r.dealt || r.stamped) return false
    if (r.won) {
      const refuge = this.cities.find((s) => s !== c && s.owner === c.owner)
      if (refuge) refuge.soldiers += c.soldiers
      else this.dispersed += c.soldiers
      if (r.disposition !== 'recruit') {
        if (refuge) {
          this.displaced.push({ name: refuge.commander, owner: refuge.owner })
          refuge.commander = c.commander
        } else this.displaced.push({ name: c.commander, owner: c.owner })
      }
      c.owner = 'shu'
      c.soldiers = r.survivors
      c.commander = r.mvp.name
      this.log.unshift('克复' + c.name + '，新军入驻。')
    }
    r.stamped = true
    this.battle = undefined
    this.advanceTurn(this.lineup)
    return true
  }
  dispersed = 0
  advanceTurn(fought: string[] = []) {
    if (this.battle || this.south === 0) return false
    this.turn++
    this.roster.forEach((h) => {
      if (!fought.includes(h.id)) {
        h.stamina = Math.min(100, h.stamina + 30)
        h.injured = Math.max(0, h.injured - 1)
      }
    })
    this.trained = []
    if ((this.turn - 1) % 3 === 0) this.renew(false)
    for (const m of this.marches.filter((m) => m.arrival <= this.turn)) {
      if (m.southbound) {
        this.siege = m.troops
        this.log.unshift('曹操率' + m.troops + '精锐进抵新野，城外扎营。')
        continue
      }
      const c = this.cities.find((v) => v.id === m.to)!
      if (c.owner === m.owner) c.soldiers += m.troops
      else {
        const def = c.soldiers
        if (m.troops > def) {
          c.owner = m.owner
          c.commander = m.owner === 'wei' ? '曹仁' : '韩当'
          c.soldiers = m.troops - def
        } else c.soldiers -= m.troops
      }
      this.log.unshift(
        factions[m.owner] +
          '抵达' +
          c.name +
          '，' +
          factions[c.owner] +
          '据城。',
      )
    }
    this.marches = this.marches.filter((m) => m.arrival > this.turn)
    if (this.south === 0) return true
    const base = this.northernBase()
    if (this.south === 1 && base && base.soldiers > 0) {
      const troops = Math.min(3200, base.soldiers)
      base.soldiers -= troops
      base.commander = '荀彧'
      this.marches.push({
        from: base.id,
        to: 'xin',
        owner: 'wei',
        troops,
        arrival: this.turn + 1,
        southbound: true,
      })
      this.log.unshift(
        '曹操亲率' + troops + '精锐离开' + base.name + '，直取新野。',
      )
    }
    for (const owner of ['wei', 'wu'] as const) {
      const candidates = this.cities.filter(
        (c) => c.owner === 'local' && !this.marches.some((m) => m.to === c.id),
      )
      for (const dest of candidates) {
        const src = this.cities.find(
          (s) =>
            s.owner === owner &&
            s !== base &&
            s.soldiers * 0.8 > dest.soldiers &&
            roads.some((p) => p.includes(s.id) && p.includes(dest.id)),
        )
        if (!src) continue
        const troops = Math.floor(src.soldiers * 0.8)
        src.soldiers -= troops
        this.marches.push({
          from: src.id,
          to: dest.id,
          owner,
          troops,
          arrival: this.turn + 1,
        })
        this.log.unshift(
          src.name +
            '发兵' +
            troops +
            '，' +
            factions[owner] +
            '进军' +
            dest.name +
            '。',
        )
        break
      }
    }
    return true
  }
}
