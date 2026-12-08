import { useEffect, useRef, useState } from 'react'
import { technique, type Battle, type Order } from '../core/battle'
import { skills, type Hero } from '../core/model'
import {
  playWarDrum,
  playSlash,
  playGongStamp,
  playScaleTick,
} from '../audio/sfx'
import { field } from '../render/battlefield'
import { Surface } from './Surface'
import { Emblem, Icon } from './Art'
function cutSound(h: Hero) {
  playWarDrum()
  if (h.skill === 'lance') playSlash()
  if (h.skill === 'fire') playScaleTick(6)
}
export function War({ b, done }: { b: Battle; done: () => void }) {
  const [, render] = useState(0),
    [speed, setSpeed] = useState(1),
    [paused, setPaused] = useState(false),
    finish = useRef(done)
  finish.current = done
  useEffect(() => {
    if (paused) return
    let id = 0,
      last = 0,
      bank = 0
    const frame = (now: number) => {
      if (last) bank += Math.min(0.15, (now - last) / 1000)
      last = now
      let advanced = false
      while (true) {
        const slice =
          0.05 /
          (b.opening || b.phase === 'chase' || (b.cut && b.cut.expires > b.tick)
            ? 1
            : speed)
        if (bank < slice) break
        bank -= slice
        b.advance()
        advanced = true
        if (b.phase === 'won' || b.phase === 'lost') {
          finish.current()
          return
        }
      }
      if (advanced) render((v) => v + 1)
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [b, speed, paused])
  const cast = (i: number) => {
    if (!paused && b.cast(i)) {
      cutSound(b.heroes[i])
      render((n) => n + 1)
    }
  }
  const cut =
      b.cut && b.cut.expires > b.tick ? b.heroes[b.cut.slot] : undefined,
    hunt = b.phase === 'chase'
  return (
    <section className="panel war">
      <div className="panelhead">
        <h2>
          <Icon name="sword" /> {b.city}之战
        </h2>
        <div className="controls">
          <button onClick={() => setPaused(!paused)}>
            {paused ? '继续' : '暂停'}
          </button>
          <button onClick={() => setSpeed(speed === 1 ? 2 : 1)}>
            {speed}×
          </button>
        </div>
      </div>
      <div className="war-status">
        <b>刘备军　{Math.ceil(b.strength(true)).toLocaleString()}</b>
        <span>
          {hunt
            ? '合围追捕'
            : Math.max(0, 40 - Math.floor(b.tick / 20)) + ' 秒'}
        </span>
        <b>
          {b.enemyName}军　{Math.ceil(b.strength(false)).toLocaleString()}
        </b>
      </div>
      <div
        className={
          'battle-canvas ' +
          (b.opening ? 'window ' : '') +
          (cut ? 'impact' : '')
        }
      >
        <Surface
          label="战场实时阵形与绝技轨迹"
          draw={(c, w, h) => field(c, w, h, b.history.at(-1)!, b, b.tick / 20)}
        />
        <div className={'tactical ' + (hunt || b.opening ? 'hot' : '')}>
          {hunt
            ? '敌将距脱逃仅剩 ' +
              ((140 - b.chase) / 20).toFixed(1) +
              ' 秒 · ' +
              (b.caught ? '合围已成' : '合围中')
            : b.opening
              ? '破绽！' +
                b.opening.label +
                ' · ' +
                (b.opening.ticks / 20).toFixed(1) +
                ' 秒'
              : paused
                ? '战局已暂停'
                : '两军交锋 · 观阵待机'}
        </div>
        {cut && (
          <div key={b.cut!.expires} className="cutin">
            <Emblem h={cut} />
            <div>
              <small>{cut.name}</small>
              <strong>{technique(cut)}</strong>
            </div>
          </div>
        )}
      </div>
      <div className="command">
        <div className="orders">
          {(['稳守', '强攻', '撤退'] as Order[]).map((o) => (
            <button
              key={o}
              disabled={hunt}
              className={b.order === o ? 'sel' : ''}
              onClick={() => {
                b.order = o
                render((v) => v + 1)
              }}
            >
              {o}
            </button>
          ))}
        </div>
        <div className="keys">
          {b.heroes.map((h, i) => (
            <button
              key={h.id}
              disabled={paused || hunt || b.rage[i] < 100 || b.units[i].routed}
              className={
                'skill ' +
                (b.opening?.skill && b.opening.skill === h.skill
                  ? 'recommended'
                  : '')
              }
              onClick={() => cast(i)}
            >
              <div
                className="rage"
                style={{
                  background:
                    'conic-gradient(#edc475 ' + b.rage[i] + '%,#4a4336 0)',
                }}
              >
                <Emblem h={h} />
              </div>
              <div>
                <small>
                  {h.name} · {Math.floor(b.rage[i])}%
                </small>
                <b>{technique(h)}</b>
              </div>
            </button>
          ))}
        </div>
      </div>
      <div className="war-tip">
        {b.opening
          ? '直拍「' + skills[b.opening.skill] + '」击穿破绽'
          : hunt
            ? '追兵已出阵，紧盯敌帅去向。'
            : '怒气蓄满即可释放。抓住红金破绽，绝技将获强化。'}
      </div>
    </section>
  )
}
export function StampAudio() {
  useEffect(() => {
    const t = setTimeout(playGongStamp, 300)
    return () => clearTimeout(t)
  }, [])
  return null
}
