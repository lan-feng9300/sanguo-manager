import { hero, heroStars, Random, type Hero } from './model'
import { DYNASTY_PRICING, newFinance, type Finance } from './economy'
import { battleOfficerId } from './campFormation'
import { fillRecruitProfile } from './recruiting'
import { officerAbilities } from './officerAbilities'
import type { Arm, Role } from './threeLaneBattle'

function lordProfile(seal: string, title: string, effect: string, bonus: Partial<{
  troops: number; silver: number; grain: number; fame: number; youth: number
}>) {
  const initial = { troops: 0, silver: 0, grain: 0, fame: 0, youth: 0, ...bonus }
  const labels = { troops: '驻军', silver: '库银', grain: '军粮', fame: '声望', youth: '青年令' }
  const opening = (Object.keys(labels) as (keyof typeof labels)[]).filter(k => initial[k])
    .map(k => labels[k] + ' +' + initial[k].toLocaleString('zh-CN')).join(' · ')
  return { seal, title, effect, opening, initial }
}

export const LORDS = {
  刘备: lordProfile('仁', '仁德', '招降所需声望 −20%', { fame: 15 }),
  曹操: lordProfile('才', '唯才是举', '招降安家费 −15%', { silver: 300 }),
  孙权: lordProfile('业', '江东基业', '每旬城池供给 +15%', { silver: 200 }),
  袁绍: lordProfile('众', '四世三公', '休整补兵上限每旬 +50 人', { troops: 800 }),
  马腾: lordProfile('骑', '西凉铁骑', '骑兵特训费用 −25%', { silver: 150 }),
  刘表: lordProfile('粮', '荆州富庶', '出征军粮消耗 −15%', { grain: 1200 }),
  公孙瓒: lordProfile('援', '白马义从', '每次首克城池多得 300 兵', { troops: 300 }),
  孔融: lordProfile('贤', '尊贤重士', '21 岁及以下特训费用 −20%', { youth: 1 }),
  孙坚: lordProfile('勇', '江东猛虎', '首克城池奖励银两 +20%', { troops: 200 }),
}
export type Lord = keyof typeof LORDS
export const SEASON_LENGTH = 10
export const seasonAt = (turn: number) => Math.floor((turn - 1) / SEASON_LENGTH) + 1

// Basis points. The remaining weight is five-star.
export const VISITS = {
  youth: { label: '青年', six: 950, seven: 50 },
  town: { label: '小城', six: 1400, seven: 100 },
  county: { label: '郡城', six: 2000, seven: 200 },
  fort: { label: '重镇', six: 2700, seven: 300 },
  capital: { label: '都城', six: 3500, seven: 500 },
} as const
export type Visit = keyof typeof VISITS
export const TERRITORIES: Record<string, { troops: number; tier: Exclude<Visit, 'youth'>; names: string[] }> = {
  xiang: { troops: 1250, tier: 'town', names: ['蔡瑁','文聘','刘磐','张允','王威','蒯越','蒯良'] },
  jiang: { troops: 1600, tier: 'town', names: ['苏飞','黄祖','甘宁','邓龙','陈就','张硕','黄射'] },
  wan: { troops: 2650, tier: 'county', names: ['胡车儿','张绣','贾诩','张泉','牛金','李通','雷叙'] },
  chai: { troops: 3950, tier: 'fort', names: ['韩当','周泰','蒋钦','徐盛','丁奉','凌统','潘璋'] },
  luo: { troops: 4200, tier: 'fort', names: ['曹仁','夏侯惇','夏侯渊','曹洪','许褚','徐晃','于禁'] },
  xu: { troops: 8800, tier: 'capital', names: ['曹休','曹操','乐进','张辽','李典','曹真','曹纯'] },
  jian: { troops: 6300, tier: 'capital', names: ['程普','孙权','周瑜','太史慈','黄盖','吕蒙','孙策'] },
}
export function firstWin(cityId: string, lord: Lord) {
  const tier = TERRITORIES[cityId].tier
  const size = { town: 1, county: 2, fort: 3, capital: 5 }[tier]
  return { tier, count: size, silver: size * (lord === '孙坚' ? 360 : 300), grain: size * 400,
    troops: size * 450 + (lord === '公孙瓒' ? 300 : 0), fame: size * 20 }
}

export function openingSupplies(lord: Lord) {
  const bonus = LORDS[lord].initial
  return { troops: 4600 + bonus.troops, silver: 2000 + bonus.silver, grain: 3000 + bonus.grain,
    fame: bonus.fame, youth: 1 + bonus.youth }
}

export const CITY_INCOME = DYNASTY_PRICING.city
export function cityIncome(lord: Lord) {
  return lord === '孙权' ? Math.round(CITY_INCOME * DYNASTY_PRICING.sunQuanPercent / 100) : CITY_INCOME
}

interface SeasonTotals {
  finance?: Finance
  battles: number
  wins: number
  signings: number
  recruits: number
  casualties: string[]
}

export function seasonRecord(roster: Hero[], silver: number) {
  return {
    finance: newFinance(silver),
    battles: 0, wins: 0, signings: 0, recruits: 0, casualties: [] as string[],
    mvps: {} as Record<string, number>,
    baseline: Object.fromEntries(roster.map(h => [h.id, h.rating])),
  }
}

export interface Dynasty {
  reservation?: { cityId: string; officerId: string; name: string; quality: number }
  // Older saves use the original northern and eastern rulers.
  rivals?: { wei: Lord; wu: Lord }
  season: ReturnType<typeof seasonRecord>
  review?: SeasonTotals & { season: number; growth: string[]; mvp: string; debuts: string[] }
  lord: Lord
  fame: number
  conquered: string[]
  released: string[]
  tickets: Record<Visit, number>
  dry: number
  serial: number
  available: Hero[]
  stationed: Record<string, Hero[]>
  pending?: Hero
  lastReward?: string
}

const roles: Record<Arm, Role> = { shield: 'tank', spear: 'support', infantry: 'fighter', archer: 'adc', lightCavalry: 'assassin', spearCavalry: 'assassin' }
function soldier(id: string, name: string, quality: number, age: number, rating: number, cap: number, arm: Arm, troops = 420) {
  const h = hero(id, name, age, rating, cap)
  h.quality = quality
  h.army = { arm, role: roles[arm], troops, strengthLimit: troops, identity: battleOfficerId(id) }
  return h
}

function legends() {
  return [
    soldier('zhao','赵云',7,18,76,99,'lightCavalry',600),
    soldier('fei','张飞',7,24,91,98,'spear',600),
    soldier('guan-yu','关羽',7,27,96,98,'infantry',600),
    soldier('ma-chao','马超',7,22,86,97,'lightCavalry',600),
    soldier('huang-zhong','黄忠',7,31,94,98,'archer',600),
  ]
}
export function openingDraw(seed: number) {
  const pool = legends(), rng = new Random(seed)
  return Array.from({ length: 3 }, () => pool.splice(rng.int(pool.length), 1)[0])
}

export function founding(seed: number, lord: Lord, choice: string) {
  const legend = openingDraw(seed).find(h => h.id === choice)
  if (!legend || !Object.hasOwn(LORDS, lord)) throw new Error('无效的开局选择')
  const advisor = hero('xu-shu','徐庶',24,70,87,undefined,'谋略')
  advisor.quality = 5
  advisor.army = { role: 'strategist' }
  const roster = [
    legend, soldier('chen-dao','陈到',4,19,59,77,'shield'), soldier('liao','廖化',4,21,60,78,'spear'),
    soldier('wang-ping','王平',4,20,61,78,'infantry'), soldier('yan','严颜',3,30,53,67,'archer'),
    soldier('lei','雷铜',3,22,51,68,'infantry'), soldier('wu-lan','吴兰',3,21,50,67,'lightCavalry'),
    soldier('ma-zhong','马忠',3,20,49,66,'spear'), soldier('liu-feng','刘封',3,19,48,67,'shield'), advisor,
  ]
  const available = [
    ...legends().filter(h => h.id !== choice),
    soldier('wei-yan','魏延',5,22,73,87,'infantry'),
    soldier('guan-ping','关平',5,17,63,86,'spear'),
    soldier('guan-xing','关兴',5,26,78,83,'shield'),
    soldier('li-yan','李严',5,24,75,85,'archer'),
    soldier('dian-wei','典韦',6,26,88,94,'shield'),
    soldier('pang-de','庞德',6,21,78,92,'spearCavalry'),
    soldier('jiang-wei','姜维',6,15,67,94,'spearCavalry'),
    soldier('lu-bu','吕布',7,27,96,100,'lightCavalry'),
    soldier('deng-ai','邓艾',6,14,68,94,'spear'),
  ]
  const stationed: Dynasty['stationed'] = {}
  // Keep the same rivals across previews and reloads, without consuming a talent draw.
  const rng = new Random(seed ^ 0x3c6ef372)
  const pick = (pool: Lord[]) => pool[rng.int(pool.length)]
  const rivals: NonNullable<Dynasty['rivals']> = {
    wei: lord === '曹操' ? pick(['袁绍', '马腾', '公孙瓒']) : '曹操',
    wu: lord === '孙权' ? pick(['刘表', '孔融', '刘备']) : '孙权',
  }
  const identities: Record<string, string> = {
    曹仁: 'cao-ren', 曹操: 'cao-cao', 夏侯渊: 'xiahou-yuan', 张辽: 'zhang-liao',
    许褚: 'xu-chu', 徐晃: 'xu-huang', 于禁: 'yu-jin',
  }
  const arms: Arm[] = ['shield','infantry','archer','lightCavalry','infantry','spear','lightCavalry']
  for (const [id, city] of Object.entries(TERRITORIES)) {
    stationed[id] = city.names.map((original, i) => {
      const name = original === '曹操' ? rivals.wei : original === '孙权' ? rivals.wu : original
      const quality = ['曹操','孙权','张辽','周瑜'].includes(original) ? 7
        : ['甘宁','贾诩','太史慈','孙策','吕蒙','黄盖','周泰','夏侯惇','曹仁','徐晃','夏侯渊','许褚'].includes(name) ? 6
        : i === 1 || city.tier === 'capital' || city.tier === 'fort' ? 5 : 4
      return soldier(identities[name] ?? 'guard-' + id + '-' + i, name, quality, 21 + (i * 7 + id.length) % 11,
        [0,0,0,50,59,74,86,93][quality], [0,0,0,68,77,86,93,98][quality], arms[i])
    })
  }
  const { fame, youth, silver } = openingSupplies(lord)
  const dynasty: Dynasty = {
    lord, rivals, fame, conquered: [], released: [], dry: 0, serial: 0, available, stationed, season: seasonRecord(roster, silver),
    tickets: { youth, town: 0, county: 0, fort: 0, capital: 0 },
  }
  return { roster, dynasty }
}

export function drawOfficer(state: Dynasty, kind: Visit, rng: Random) {
  const odds = VISITS[kind]
  const roll = rng.int(10000)
  const quality = roll < odds.seven ? 7 : roll < odds.six + odds.seven || state.dry >= 9 ? 6 : 5
  state.dry = quality >= 6 ? 0 : state.dry + 1
  const list = state.available.filter(h => h.quality === quality && h.age >= 16 && (kind !== 'youth' || h.age <= 21))
  if (list.length && rng.next() < 0.8) {
    const h = list[rng.int(list.length)]
    state.available.splice(state.available.indexOf(h), 1)
    return h
  }
  const n = state.serial++
  const family = '杜沈顾辛唐秦程韩简石'
  const given = '珩岳衡昭昂恪烈朗瑾晟'
  const name = family[Math.floor(n / 10) % 10] + given[n % 10] + (n >= 100 ? String(Math.floor(n / 100)) : '')
  const cap = quality === 7 ? 95 + rng.int(6) : quality === 6 ? 86 + rng.int(9) : 76 + rng.int(12)
  const age = 16 + rng.int(6)
  const h = hero('rookie-' + n, name + '（虚拟）', age, cap - (22 - age) * 3 - 9, cap)
  h.virtual = true
  h.quality = quality
  const profile = fillRecruitProfile(h, 'open', rng.int(6))
  h.army = profile.role === 'strategist' ? profile : { ...profile, troops: 420, strengthLimit: 420 }
  return h
}

export function enlistment(h: Hero, fame: number, silver: number, holdings: number, lord?: Lord) {
  return termsForQuality(heroStars(h), fame, silver, holdings, lord)
}

export function termsForQuality(quality: number, fame: number, silver: number, holdings: number, lord?: Lord) {
  const base = DYNASTY_PRICING.enlistment[quality]
  const cost = lord === '曹操' ? Math.ceil(base * 85 / 100) : base
  const threshold = quality >= 7 ? 100 : quality === 6 ? 40 : 0
  const required = lord === '刘备' ? threshold * 80 / 100 : threshold
  const cities = quality >= 7 ? 4 : quality === 6 ? 2 : 1
  return { cost, required, cities, eligible: fame >= required && silver >= cost && holdings >= cities }
}

export function nextAge(h: Hero) {
  h.age++
  const decline = h.age - (h.id === 'huang-zhong' ? 37 : 32)
  if (decline <= 0 || !h.army || h.army.role === 'strategist') return
  const loss = decline <= 3 ? 1 : 2
  h.rating = Math.max(35, h.rating - loss)
  if (h.fieldGrowth) {
    const current = officerAbilities(h)
    for (const key of ['mobility','endurance'] as const) current[key] = Math.max(20, current[key] - loss)
    // Rebase training on the aged values so the next course cannot undo a whole season's decline.
    h.fieldGrowth = { ...h.fieldGrowth, rating: h.rating, baseline: current, credited: { ...h.battlePractice } }
  }
}

export function closeSeason(d: Dynasty, roster: Hero[], season: number) {
  const { baseline, mvps, ...totals } = d.season
  const best = Object.entries(mvps).sort((a, b) => b[1] - a[1])[0]
  const growth = roster.map(h => ({ name: h.name, delta: h.rating - (baseline[h.id] ?? h.rating) }))
    .filter(entry => entry.delta >= 0.05).sort((a, b) => b.delta - a.delta)
    .map(entry => entry.name + ' +' + entry.delta.toFixed(1))
  d.review = { ...totals, season, growth, mvp: best ? best[0] + ' · ' + best[1] + ' 次' : '暂无',
    debuts: d.available.filter(h => h.age === 16).map(h => h.name) }
  d.season = seasonRecord(roster, totals.finance.closing)
  d.tickets.youth++
}
