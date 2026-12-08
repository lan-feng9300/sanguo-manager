import { useEffect, useMemo, useState } from 'react'
import { type Campaign, offers, type Disposition } from '../core/campaign'
import { stars } from '../core/model'
import { technique } from '../core/battle'
import { field } from '../render/battlefield'
import { Surface } from './Surface'
import { Emblem, Icon, Stars } from './Art'
import { MapPanel } from './Atlas'
import { StampAudio } from './War'
import { playScaleTick } from '../audio/sfx'
export function Rewards({
  g,
  done,
  changed,
}: {
  g: Campaign
  done: () => void
  changed: () => void
}) {
  const [beat, setBeat] = useState<'replay' | 'mvp' | 'table' | 'seal'>(
      'replay',
    ),
    [chips, setChips] = useState<number[]>([]),
    [rating, setRating] = useState(0)
  const r = g.result!,
    b = useMemo(() => g.battle!, [g]),
    clip = useMemo(() => b.clip(), [b]),
    [index, setIndex] = useState(0)
  const next = () => {
    if (beat === 'replay' || beat === 'mvp') {
      setBeat(r.captive ? 'table' : 'seal')
      return
    }
    if (beat === 'table') {
      g.dispose('release')
      setBeat('seal')
      return
    }
    if (!r.stamped) g.stamp()
    done()
  }
  useEffect(() => {
    if (beat === 'replay') {
      let n = 0
      const timer = setInterval(() => {
        if (++n >= 80) setBeat('mvp')
        else setIndex(n)
      }, 50)
      return () => clearInterval(timer)
    }
    if (beat === 'mvp') {
      let n = 0
      const timer = setInterval(() => {
        n++
        setRating(n / 10)
        playScaleTick(n - 1)
        if (n === 10) clearInterval(timer)
      }, 105)
      return () => clearInterval(timer)
    }
    if (beat === 'seal') {
      const impact = setTimeout(() => {
        g.stamp()
        changed()
      }, 300)
      const timer = setTimeout(done, 3600)
      return () => {
        clearTimeout(impact)
        clearTimeout(timer)
      }
    }
  }, [beat, g, done, changed])
  const terms = g.terms(chips)
  const resolve = (a: Disposition) => {
    if (g.dispose(a, chips)) setBeat('seal')
  }
  const promotion = stars(r.after) > stars(r.before),
    stage =
      beat === 'table'
        ? '第二拍 · 招降'
        : beat === 'seal'
          ? '第三拍 · 捷报'
          : '第一拍 · 战场集锦'
  return (
    <section className="panel rewards">
      <div className="panelhead">
        <h2>
          <Icon name="flag" /> {r.won ? '战后论功' : '收兵回营'}
        </h2>
        <button className="textbtn" onClick={next}>
          {beat === 'table' ? '快进 · 礼遇放归' : '快进'}{' '}
          <Icon name="next" size={14} />
        </button>
      </div>
      {beat === 'replay' ? (
        <div className="reel">
          <Surface
            label="本场锁镜高光回放"
            draw={(c, w, h) =>
              field(c, w, h, clip.frames[index], b, index / 20, [
                clip.actor,
                clip.target,
              ])
            }
          />
          <span className="replay-tag">战场回望</span>
          <div className="caption">{clip.caption}</div>
        </div>
      ) : beat === 'mvp' ? (
        <div
          className={
            'reward-stage ' + (promotion && rating >= 1 ? 'promoted' : '')
          }
        >
          <small>{stage}</small>
          <Emblem h={r.mvp} />
          <Stars h={r.mvp} />
          <h3>{r.mvp.name}</h3>
          <p>
            {r.won ? '首功名将' : '整军再起'} · {technique(r.mvp)}
          </p>
          <div className="rating">
            <i style={{ width: rating * 100 + '%' }} />
          </div>
          <strong>
            {(r.before + (r.after - r.before) * rating).toFixed(1)} 评级
          </strong>
          {promotion && rating >= 1 && (
            <h2 className="promotion">
              破境 · 晋升{'一二三四五六七'[stars(r.after) - 1]}星！
            </h2>
          )}
          <button className="gold" onClick={next}>
            {r.captive ? '入帐招降' : '查阅战报'} <Icon name="arrow" />
          </button>
        </div>
      ) : beat === 'table' && r.captive ? (
        <div className="reward-stage">
          <small>{stage}</small>
          <h3>帐前招降 · {r.captive.name}</h3>
          <Stars h={r.captive} />
          <p>
            潜力 {stars(r.captive.cap)} 星 · 战法 {technique(r.captive)}
          </p>
          <div className="chips">
            {offers.map((o, i) => (
              <button
                className={'sub ' + (chips.includes(i) ? 'chosen' : '')}
                key={o.name}
                aria-pressed={chips.includes(i)}
                onClick={() => {
                  setChips(
                    chips.includes(i)
                      ? chips.filter((x) => x !== i)
                      : [...chips, i],
                  )
                  playScaleTick(i + 3)
                }}
              >
                {o.name} +{o.value}
                <small>{o.cost ? o.cost + ' 库银' : '授予军职'}</small>
              </button>
            ))}
          </div>
          <strong>归附意愿 {terms.will} / 100</strong>
          <div className="rating will">
            <i style={{ width: terms.will + '%' }} />
          </div>
          <small>意愿满 80 可收编 · 需付 {terms.cost} 银</small>
          <div className="reward-actions">
            <button className="sub" onClick={() => resolve('ransom')}>
              索取赎金
            </button>
            <button className="sub" onClick={() => resolve('release')}>
              礼遇放归
            </button>
            <button
              className="gold"
              disabled={terms.will < 80 || terms.cost > g.silver}
              onClick={() => resolve('recruit')}
            >
              招降入营
            </button>
          </div>
        </div>
      ) : (
        <div className="stamp-stage">
          <MapPanel g={g} city={g.target!} select={() => {}} stamp={r.won} />
          {r.won && <StampAudio />}
          {r.stamped && (
            <div className="seal-news">
              <Icon name="flag" size={15} />
              {g.log[0]}
            </div>
          )}
          <div
            style={{ left: g.target!.x + '%', top: g.target!.y + '%' }}
            className={'big-seal ' + (r.won ? '' : 'defeat')}
          >
            {r.won ? '克复' + r.city : '鸣金收兵'}
            <small>{r.won ? '疆 土 扩 张' : '休 整 再 战'}</small>
          </div>
        </div>
      )}
    </section>
  )
}
