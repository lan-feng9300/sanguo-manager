import type { Abilities, Behavior } from './officerAbilities'
import type { IronWallProgress } from './battleStats'
import type { Arm, Role } from './threeLaneBattle'

export type Skill = 'lance' | 'roar' | 'fire'
export type Faction = 'shu' | 'wei' | 'wu' | 'local'
export type Attribute = '武勇' | '统御' | '谋略' | '治政'
export const skills: Record<Skill, string> = {
  lance: '七进七出',
  roar: '当阳断喝',
  fire: '火烧连营',
}
export const factions: Record<Faction, string> = {
  shu: '刘备军',
  wei: '曹操军',
  wu: '孙权军',
  local: '地方诸侯',
}
export class Random {
  constructor(public state: number) {}
  next() {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0
    return this.state / 4294967296
  }
  int(n: number) {
    return Math.floor(this.next() * n)
  }
}
export interface Hero {
  id: string
  name: string
  quality?: number
  virtual?: boolean
  age: number
  skill?: Skill
  portraitUrl?: string
  rating: number
  cap: number
  attrs: Record<Attribute, number>
  specialty: Attribute
  stamina: number
  injured: number
  captured?: true
  captiveUntil?: number
  trained: number
  career?: {
    appearances: number; wins: number; scoreTenths: number; mvp: number; flags: number; routs: number
    last: { city: string; won: boolean; score: number; comment?: string }
  }
  battlePractice?: Partial<Abilities>
  fieldGrowth?: { version?: 2; rating: number; baseline: Abilities; limits: Abilities; credited?: Partial<Abilities> }
  nativeIronWall?: boolean
  pendingTournamentReplacements?: true
  campUntil?: number
  ironWall?: IronWallProgress
  army?: { role: 'strategist' } | { role: Role; arm: Arm; troops: number; identity?: string; raider?: true;
    behavior?: Behavior; aptitudes?: Partial<Abilities>; strengthLimit?: number }
}
export const stars = (r: number) =>
  r >= 92
    ? 7
    : r >= 80
      ? 6
      : r >= 64
        ? 5
        : r >= 54
          ? 4
          : r >= 44
            ? 3
            : r >= 32
              ? 2
              : 1
export const heroStars = (h: Pick<Hero, 'quality' | 'rating'>) => h.quality ?? stars(h.rating)
export const threshold = (rating: number) =>
  [32, 44, 54, 64, 80, 92, 100].find((n) => n > rating) ?? 100
export const condition = (stamina: number) =>
  stamina >= 70 ? 1 : stamina >= 40 ? 0.88 : 0.72
export function hero(
  id: string,
  name: string,
  age: number,
  rating: number,
  cap: number,
  skill?: Skill,
  specialty: Attribute = '武勇',
): Hero {
  const attrs = {
    武勇: rating - 5,
    统御: rating - 7,
    谋略: rating - 12,
    治政: rating - 14,
  }
  attrs[specialty] = rating
  return {
    id,
    name,
    age,
    rating,
    cap,
    skill,
    specialty,
    attrs,
    stamina: 100,
    injured: 0,
    trained: -1,
  }
}
export function grow(h: Hero, stat: Attribute, amount: number) {
  h.attrs[stat] = Math.min(
    h.cap,
    Math.round((h.attrs[stat] + amount) * 10) / 10,
  )
  h.rating = Math.max(...Object.values(h.attrs))
}
export interface City {
  id: string
  name: string
  x: number
  y: number
  owner: Faction
  soldiers: number
  commander: string
  kind: string
}
export const cities = (): City[] => [
  {
    id: 'luo',
    name: '洛阳',
    x: 23,
    y: 20,
    owner: 'wei',
    soldiers: 2400,
    commander: '夏侯惇',
    kind: '古都',
  },
  {
    id: 'xu',
    name: '许昌',
    x: 64,
    y: 17,
    owner: 'wei',
    soldiers: 3200,
    commander: '曹操',
    kind: '都城',
  },
  {
    id: 'wan',
    name: '宛城',
    x: 44,
    y: 36,
    owner: 'local',
    soldiers: 2000,
    commander: '张绣',
    kind: '军镇',
  },
  {
    id: 'xin',
    name: '新野',
    x: 28,
    y: 56,
    owner: 'shu',
    soldiers: 1900,
    commander: '刘备',
    kind: '主城',
  },
  {
    id: 'xiang',
    name: '襄阳',
    x: 17,
    y: 79,
    owner: 'local',
    soldiers: 1650,
    commander: '文聘',
    kind: '坚城',
  },
  {
    id: 'jiang',
    name: '江夏',
    x: 55,
    y: 67,
    owner: 'local',
    soldiers: 1700,
    commander: '黄祖',
    kind: '水寨',
  },
  {
    id: 'chai',
    name: '柴桑',
    x: 73,
    y: 83,
    owner: 'wu',
    soldiers: 2250,
    commander: '周泰',
    kind: '水寨',
  },
  {
    id: 'jian',
    name: '建业',
    x: 87,
    y: 49,
    owner: 'wu',
    soldiers: 2800,
    commander: '孙权',
    kind: '都城',
  },
]
export const roads = [
  ['luo', 'xu'],
  ['luo', 'wan'],
  ['luo', 'xiang'],
  ['xu', 'wan'],
  ['xu', 'jian'],
  ['wan', 'xin'],
  ['wan', 'jiang'],
  ['xin', 'xiang'],
  ['xin', 'jiang'],
  ['xiang', 'jiang'],
  ['jiang', 'chai'],
  ['jiang', 'jian'],
  ['chai', 'jian'],
]
