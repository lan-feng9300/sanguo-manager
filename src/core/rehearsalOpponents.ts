import type { City } from './model'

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
