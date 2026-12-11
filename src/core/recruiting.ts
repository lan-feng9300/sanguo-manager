import type { Hero } from './model'

export const RECRUIT_FOCUS = {
  open: '广纳', screen: '护弓前排', ranged: '远程火力', mobile: '机动支援',
} as const
export type RecruitFocus = keyof typeof RECRUIT_FOCUS
type Profile = Exclude<Hero['army'], { role: 'strategist' } | undefined>
type Prospect = Omit<Profile, 'troops' | 'strengthLimit'>

const shield: Prospect = { role: 'tank', arm: 'shield', behavior: 'hold', aptitudes: { protection: 35, composure: 18, siege: -4 } }
const spear: Prospect = { role: 'support', arm: 'spear', behavior: 'hold', aptitudes: { protection: 20, endurance: 15 } }
const bow: Prospect = { role: 'adc', arm: 'archer', behavior: 'hold', aptitudes: { siege: 23, endurance: 10, protection: -8 } }
const rider: Prospect = { role: 'assassin', arm: 'lightCavalry', behavior: 'press', aptitudes: { mobility: 34, endurance: -5 } }
const lancer: Prospect = { role: 'assassin', arm: 'spearCavalry', behavior: 'hold', aptitudes: { mobility: 23, composure: 14 } }
const foot: Prospect = { role: 'fighter', arm: 'infantry', behavior: 'press', aptitudes: { siege: 15 } }
const scout: Prospect = { ...foot, raider: true, aptitudes: { mobility: 25, endurance: 9 } }
const profiles = { open: [shield, spear, bow, rider, lancer, foot], screen: [shield, shield, spear, foot],
  ranged: [bow, bow, bow, spear], mobile: [rider, rider, lancer, scout] }
const assigned: Record<string, Prospect> = { jiangwei: lancer, liao: spear, lei: foot, yi: bow }

export function fillRecruitProfile(hero: Hero, focus: RecruitFocus, choice: number) {
  if (hero.id === 'luxun') return { role: 'strategist' as const }
  const matches = profiles[focus]
  const profile = assigned[hero.id] ?? matches[choice % matches.length]
  const troops = 660 + Math.floor(hero.rating * 2)
  return { ...profile, troops, strengthLimit: troops }
}

export function fitsRecruitFocus(id: string, focus: RecruitFocus) {
  return focus === 'open' || profiles[focus].includes(assigned[id])
}
