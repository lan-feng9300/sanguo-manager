import type { City } from './model'
import type { Lane, Stance } from './threeLaneBattle'

export type RehearsalOpponentId = 'xiang' | 'wan' | 'jiang'
type RehearsalOpponent = {
  id: RehearsalOpponentId
  commander: string
  difficulty: string
  garrison?: Pick<City, 'owner' | 'soldiers'>
  stars?: { min: number; max: number }
}

export const REHEARSAL_OPPONENTS: readonly RehearsalOpponent[] = [
  { id: 'xiang', commander: '文聘', difficulty: '弱敌', garrison: { owner: 'local', soldiers: 2600 }, stars: { min: 4, max: 4 } },
  { id: 'wan', commander: '曹操', difficulty: '均势' },
  { id: 'jiang', commander: '周瑜', difficulty: '强敌', garrison: { owner: 'wu', soldiers: 16000 }, stars: { min: 6, max: 7 } },
]

export const REHEARSAL_CAMP_URL = '/?show=battle3d&camp=1'

export const DEFENDER_DOCTRINES = {
  文聘: { hint: '重盾与长枪多作守备。试让弓手在掩护下消耗，或把攻坚将集中到一处。', stance: 'guard' as Stance,
    lane: 'mid' as Lane },
  曹操: { hint: '步骑保持进取，侧翼失守后容易转来夹击。可留机动后营，或用长枪稳住侧翼。', stance: 'push' as Stance,
    lane: 'bot' as Lane },
  周瑜: { hint: '偏重弓阵与近卫同路交战。可用盾兵承箭，或牵住近卫再从邻路调兵。', stance: 'push' as Stance,
    lane: 'top' as Lane },
}

export function defenderDoctrine(name: string) {
  if (['袁绍', '马腾', '公孙瓒'].includes(name)) return DEFENDER_DOCTRINES.曹操
  return DEFENDER_DOCTRINES[name as keyof typeof DEFENDER_DOCTRINES]
}
