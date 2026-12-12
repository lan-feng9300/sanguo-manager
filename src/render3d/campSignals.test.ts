import { expect, it } from 'vitest'
import { Campaign } from '../core/campaign'
import { completeCamp } from '../core/campFormation'
import { bannerName, flagAt, gatePressure, type FlagCapture } from './campSignals'
import { ReplayField } from './highlightPlayer'

const crossing: FlagCapture = { kind: 'objective', phase: 'flag', time: 20, lane: 'bot', progress: 100, side: 'shu', holders: ['zhao-yun'] }

it('逼近、攻营和告急不改变营旗归属', () => {
  expect(gatePressure(69.99)).toBeUndefined()
  expect(gatePressure(-70)).toBe('siege')
  expect(gatePressure(90)).toBe('critical')
  expect(gatePressure(-99)).toBe('critical')
  for (const phase of ['gate', 'abandoned'] as const) {
    expect(flagAt('wei', 28, { ...crossing, phase })).toEqual({ side: 'wei', raise: 1 })
  }
  expect(flagAt('wei', 120)).toEqual({ side: 'wei', raise: 1 })
})

it.each(['shu', 'wei'] as const)('仅按裁决胜方 %s 落旧旗再升新旗，倒回时复位', side => {
  const flag = { ...crossing, side }, camp = side === 'shu' ? 'wei' : 'shu'
  expect(flagAt(side, 20.2, flag)).toEqual({ side, raise: 1 })
  expect(flagAt(camp, 20.2, flag).raise).toBeCloseTo(.5)
  expect(flagAt(camp, 20.41, flag).raise).toBeLessThan(.01)
  expect(flagAt(camp, 20.8, flag).side).toBe(side)
  expect(flagAt(camp, 22, flag)).toEqual({ side, raise: 1 })
  expect(flagAt(camp, 19, flag)).toEqual({ side: camp, raise: 1 })
})

it('生涯实录保留势力、复姓、每路进度，旧实录仍可回看', () => {
  const campaign = Campaign.found(13456, '刘备', 'zhao')
  const battle = campaign.startThreeLane({ ...completeCamp(campaign.formation)!, rules: 'manager' }, 'xiang')!
  while (!battle.winner) battle.step()
  campaign.settleThreeLane()
  const clip = campaign.recentClips.find(clip => clip.title === '破营夺旗')!
  const replay = new ReplayField(clip)
  replay.pose(clip.tick)
  expect(replay.friendlyName).toBe('刘备')
  expect(replay.enemyName).toBe('守')
  expect(replay.pressure).toContain(100)
  expect(bannerName('公孙瓒')).toBe('公孙')
  expect(bannerName('刘备')).toBe('刘')
  const legacy = new ReplayField({ ...clip, friendlyName: undefined, enemyName: undefined,
    samples: clip.samples.map(({ tick, poses, zones }) => ({ tick, poses, zones })) })
  legacy.pose(clip.tick)
  expect(legacy.pressure).toBeUndefined()
  expect(legacy.unit(clip.actor)?.x).toBe(replay.unit(clip.actor)?.x)
})
