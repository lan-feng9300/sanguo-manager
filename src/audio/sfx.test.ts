import { describe, expect, it } from 'vitest'
import { ThreeLaneBattle } from '../core/threeLaneBattle'
import { admitSound, firstCaptureCheer } from './sfx'

describe('战场音效仲裁', () => {
  it('号角与两种绝活短音按各自的共用时钟限流，拦下的声音不会延长冷却', () => {
    const clock = {} as AudioContext
    expect(admitSound(clock, 'horn', 3)).toBe(true)
    expect(admitSound(clock, 'signature', 3)).toBe(true)
    expect(admitSound(clock, 'signature', 5.499)).toBe(false)
    expect(admitSound(clock, 'signature', 5.5)).toBe(true)
    expect(admitSound(clock, 'horn', 10.999)).toBe(false)
    expect(admitSound(clock, 'horn', 11)).toBe(true)
    expect(admitSound(clock, 'horn', 11)).toBe(false)
  })

  it('连续生擒或重新绑定同一场战斗只庆贺一次，下一场可以重新庆贺', () => {
    const battle = new ThreeLaneBattle()
    expect(firstCaptureCheer(battle)).toBe(true)
    expect(firstCaptureCheer(battle)).toBe(false)
    expect(firstCaptureCheer(new ThreeLaneBattle())).toBe(true)
    expect(firstCaptureCheer(battle)).toBe(false)
  })
})
