import { useEffect, useRef, useState } from 'react'
import { technique, type Battle, type Order } from '../core/battle'
import { type Hero } from '../core/model'
import {
  playWarDrum,
  playSlash,
  playGongStamp,
  playScaleTick,
} from '../audio/sfx'
import { field } from '../render/battlefield'
import { Surface } from './Surface'
import { Icon, Stars } from './Art'
import { Portrait } from './Portrait'
import './theater.css'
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
  const own = Math.ceil(b.strength(true)),
    enemy = Math.ceil(b.strength(false))
  const earlier = b.history[Math.max(0, b.history.length - 5)]
  function hit(ally: boolean, now: number, total: number) {
    const former = earlier.units
      .filter((u) => u.ally === ally && !u.routed)
      .reduce((v, u) => v + u.hp, 0)
    return former - now > Math.max(20, total * 0.025)
  }
  const clock = hunt
    ? ((140 - b.chase) / 20).toFixed(1)
    : String(Math.max(0, 40 - Math.floor(b.tick / 20))).padStart(2, '0')
  return (
    <main
      className={
        'war-theater' + (b.opening ? ' breach' : '') + (paused ? ' paused' : '')
      }
    >
      <div className={'field-stage' + (cut ? ' shake' : '')}>
        <Surface
          label="平原战场实时阵形"
          draw={(c, w, h) => {
            const f = b.history.at(-1)!
            field(c, w, h, f, b, f.time)
          }}
        />
      </div>
      <header className="war-hud">
        <div className="operation">
          <span className="small-seal">戰</span>
          <h1>{b.city}之战</h1>
        </div>
        <div className="balance">
          <div
            className={
              'army-score friendly' + (hit(true, own, b.own) ? ' struck' : '')
            }
          >
            <span className="force-seal">蜀</span>
            <div>
              <small>刘备军</small>
              <strong>{own.toLocaleString()}</strong>
            </div>
          </div>
          <div
            className={
              'army-score hostile' +
              (hit(false, enemy, b.enemy) ? ' struck' : '')
            }
          >
            <div>
              <small>{b.enemyName}军</small>
              <strong>{enemy.toLocaleString()}</strong>
            </div>
            <img
              className="enemy-face"
              src="/art/cao-cao.jpg"
              alt="曹操阵营头像"
            />
          </div>
          <div className="tug" aria-label={`双方兵力 ${own} 对 ${enemy}`}>
            <i
              className={hit(true, own, b.own) ? 'struck' : ''}
              style={{ width: (100 * own) / (own + enemy || 1) + '%' }}
            />
            <i className={hit(false, enemy, b.enemy) ? 'struck' : ''} />
          </div>
          <div className={'clock-shield' + (b.opening ? ' vulnerable' : '')}>
            <strong>{clock}</strong>
            <span>
              {paused
                ? '已暂停'
                : hunt
                  ? '合围敌帅'
                  : b.opening
                    ? '破绽窗口！'
                    : '交锋中'}
            </span>
          </div>
        </div>
        <div className="clock-tools">
          <button
            aria-label={paused ? '继续' : '暂停'}
            onClick={() => setPaused(!paused)}
          >
            {paused ? '▶' : 'Ⅱ'}
          </button>
          <button
            aria-label={'倍速 ' + speed + '×'}
            onClick={() => setSpeed(speed === 1 ? 2 : 1)}
          >
            {speed}×
          </button>
        </div>
      </header>
      {(hunt || b.opening) && (
        <div className="field-message">
          {hunt
            ? b.caught
              ? '合围已成'
              : '敌帅奔逃 · 追兵合围'
            : b.opening!.label +
              ' · ' +
              (b.opening!.ticks / 20).toFixed(1) +
              ' 秒'}
        </div>
      )}
      <nav className="order-flags" aria-label="战术指令">
        {(['稳守', '强攻', '撤退'] as Order[]).map((o) => (
          <button
            key={o}
            aria-pressed={b.order === o}
            disabled={hunt}
            onClick={() => {
              b.order = o
              render((n) => n + 1)
            }}
          >
            <Icon
              name={o === '稳守' ? 'army' : o === '强攻' ? 'sword' : 'flag'}
              size={15}
            />
            {o}
          </button>
        ))}
      </nav>
      <div className="hand">
        {b.heroes.map((hero, i) => {
          const rage = Math.floor(b.rage[i]),
            ready = rage === 100 && !b.units[i].routed && !hunt,
            match = ready && !!b.opening && b.opening.skill === hero.skill
          return (
            <button
              key={hero.id}
              className={
                'officer-card' +
                (ready ? ' ready' : '') +
                (match ? ' recommended' : '')
              }
              disabled={!ready || paused || b.freeze > 0}
              onClick={() => cast(i)}
              aria-label={
                hero.name + ' · ' + technique(hero) + ' · 怒气 ' + rage + '%'
              }
            >
              <div className="card-image">
                <Portrait name={hero.name} url={hero.portraitUrl} />
              </div>
              {ready && (
                <span className="ready-mark">
                  {match ? '破绽 · 绝技就绪' : '绝技就绪'}
                </span>
              )}
              <div className="card-titles">
                <Stars h={hero} />
                <span>{hero.name}</span>
                <b>{technique(hero)}</b>
              </div>
              <div className="charge-line">
                <span>怒气</span>
                <b>{rage}%</b>
              </div>
              <div className="charge-water">
                <i style={{ width: rage + '%' }} />
              </div>
            </button>
          )
        })}
      </div>
      {cut && (
        <div key={b.cut!.expires} className="cut-sequence">
          <div className="cut-wing">
            <Portrait name={cut.name} url={cut.portraitUrl} />
            <div className="cut-ink">
              <small>{cut.name}</small>
              <strong>{technique(cut)}</strong>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
export function StampAudio() {
  useEffect(() => {
    const t = setTimeout(playGongStamp, 300)
    return () => clearTimeout(t)
  }, [])
  return null
}
