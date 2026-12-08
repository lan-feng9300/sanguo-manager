import { useState, useEffect, useMemo, useRef } from 'react'
import { offers, type Campaign, type Disposition } from '../core/campaign'
import { stars } from '../core/model'
import { technique, type Battle, type Clip } from '../core/battle'
import { field, replayCamera, type Camera } from '../render/battlefield'
import { Icon, Stars } from './Art'
import { Portrait } from './Portrait'
import { MapPanel } from './Atlas'
import { Surface } from './Surface'
import { StampAudio } from './War'
import { playScaleTick } from '../audio/sfx'

function Highlight({ battle, clip }: { battle: Battle; clip: Clip }) {
  const start = useRef<number | null>(null),
    previous = useRef(-1),
    lastDraw = useRef(0),
    camera = useRef<Camera | null>(null)
  return (
    <div className="highlight">
      <Surface
        label="四秒锁镜慢动作实战回放"
        draw={(ctx, w, h, time) => {
          start.current ??= time
          const phase = ((time - start.current) % 4) / 4
          // Give half the loop to the second containing the actual impact.
          const position =
            phase < 0.25
              ? phase * 120
              : phase < 0.75
                ? 30 + (phase - 0.25) * 40
                : 50 + (phase - 0.75) * 116
          const index = Math.floor(position),
            fraction = position - index
          const current = clip.frames[index],
            next = clip.frames[Math.min(79, index + 1)]
          const dt = (next.time - current.time) * fraction
          const f = {
            ...current,
            time: current.time + dt,
            units: current.units.map((u, i) => ({
              ...u,
              x: u.x + (next.units[i].x - u.x) * fraction,
              y: u.y + (next.units[i].y - u.y) * fraction,
            })),
            effects: current.effects.map((e) => ({
              ...e,
              life: Math.max(0, e.life - dt),
            })),
            fires: current.fires.map((fire) => ({
              ...fire,
              age: fire.age + dt,
            })),
          }
          const target = replayCamera(f, clip.actor, clip.target)
          if (!camera.current || index < previous.current)
            camera.current = target
          const follow = 1 - Math.exp(-15 * (time - lastDraw.current))
          for (const k of ['x', 'y', 'zoom'] as const)
            camera.current[k] += (target[k] - camera.current[k]) * follow
          lastDraw.current = time
          previous.current = index
          field(ctx, w, h, f, battle, f.time, camera.current)
        }}
      />
      <div className="film-tag">
        <i /> 战场回望
      </div>
      <button
        className="film-restart"
        onClick={() => {
          start.current = null
          previous.current = -1
          camera.current = null
        }}
      >
        <Icon name="repeat" size={13} /> 重播
      </button>
      <p className="film-caption">{clip.caption}</p>
    </div>
  )
}
export function Rewards({
  g,
  done,
  changed,
}: {
  g: Campaign
  done: () => void
  changed: () => void
}) {
  const [beat, setBeat] = useState<'honors' | 'table' | 'seal'>('honors'),
    [coins, setCoins] = useState(0),
    [office, setOffice] = useState(false),
    [progress, setProgress] = useState(0)
  const r = g.result!,
    battle = useMemo(() => g.battle!, [g]),
    clip = useMemo(() => battle.clip(), [battle])
  const chips = [
      ...(coins === 1 ? [0] : coins === 2 ? [1] : coins === 3 ? [0, 1] : []),
      ...(office ? [2] : []),
    ],
    terms = g.terms(chips)
  const promotion = stars(r.after) > stars(r.before)
  function resolve(action: Disposition) {
    if (g.dispose(action, chips)) setBeat('seal')
  }
  function next() {
    if (beat === 'honors') setBeat(r.captive ? 'table' : 'seal')
    else if (beat === 'table') resolve('release')
    else {
      g.stamp()
      done()
    }
  }
  useEffect(() => {
    if (beat === 'honors') {
      let n = 0
      const id = setInterval(() => {
        n++
        setProgress(n / 16)
        if (n % 2 === 0) playScaleTick(n / 2)
        if (n >= 16) clearInterval(id)
      }, 100)
      return () => clearInterval(id)
    }
    if (beat === 'seal') {
      const impact = setTimeout(() => {
          g.stamp()
          changed()
        }, 300),
        finish = setTimeout(done, 3600)
      return () => {
        clearTimeout(impact)
        clearTimeout(finish)
      }
    }
  }, [beat, g, changed, done])

  return (
    <main className={'spoils ' + beat}>
      <header className="spoils-heading">
        <div className="chapter">
          <i />
          {r.city}之战 · {r.won ? '大捷' : '退军'}
        </div>
        <h1>
          {beat === 'honors'
            ? '战后论功'
            : beat === 'table'
              ? '帐前招降'
              : '疆域战报'}
        </h1>
      </header>
      {beat === 'honors' ? (
        <section className="honors-spread">
          <Highlight battle={battle} clip={clip} />
          <div
            className={
              'mvp-portrait' +
              (promotion && progress === 1 ? ' breakthrough' : '')
            }
          >
            <Portrait name={r.mvp.name} url={r.mvp.portraitUrl} />
            <div className="mvp-copy">
              <small>本场首功</small>
              <Stars h={r.mvp} />
              <h2>{r.mvp.name}</h2>
              <p>{technique(r.mvp)}</p>
              <div className="grade-label">
                <span>战绩评级</span>
                <b>
                  {Math.round(progress * clip.score)} <small>/ 100</small>
                </b>
              </div>
              <div className="grade-track">
                <i style={{ width: progress * clip.score + '%' }} />
              </div>
              <small>
                武将评级　{r.before.toFixed(1)} → {r.after.toFixed(1)}
              </small>
            </div>
            {promotion && progress === 1 && (
              <b className="realm-stamp">
                新星破境 · 晋升{'一二三四五六七'[stars(r.after) - 1]}星
              </b>
            )}
          </div>
        </section>
      ) : beat === 'table' && r.captive ? (
        <section className="negotiation">
          <div className="prisoner">
            <Portrait name={r.captive.name} url={r.captive.portraitUrl} />
            <div className="prisoner-name">
              <small>帐下俘将</small>
              <h2>{r.captive.name}</h2>
              <Stars h={r.captive} />
              <p>
                潜力 {stars(r.captive.cap)} 星 · {technique(r.captive)}
              </p>
            </div>
          </div>
          <div className="offer-table">
            <h2>议定归附条件</h2>
            <label htmlFor="tribute">
              赏银 <strong>{[0, 160, 320, 480][coins]} 两</strong>
            </label>
            <input
              id="tribute"
              aria-valuetext={
                ['不付银两', '安家费', '高额重金', '安家费与重金'][coins]
              }
              type="range"
              min="0"
              max="3"
              value={coins}
              onChange={(e) => {
                setCoins(Number(e.target.value))
                playScaleTick(Number(e.target.value))
              }}
            />
            <div className="slider-legend">
              <span>不付银两</span>
              <span>安家费</span>
              <span>重金</span>
              <span>兼赏</span>
            </div>
            <button
              className="office-chip"
              aria-pressed={office}
              onClick={() => {
                setOffice(!office)
                playScaleTick(3)
              }}
            >
              <Icon name="crown" /> 许以主将之位{' '}
              <b>{office ? '✓ ' : ''}意愿 +30</b>
            </button>
            <div className="grade-label">
              <span>归附意愿</span>
              <b>
                {terms.will} <small>/ 100</small>
              </b>
            </div>
            <div className="grade-track threshold">
              <i style={{ width: terms.will + '%' }} />
            </div>
            <p>收编需 80 意愿 · 库银 {g.silver.toLocaleString()} 两</p>
            <button
              className="gold"
              disabled={terms.will < 80 || terms.cost > g.silver}
              onClick={() => resolve('recruit')}
            >
              招降入营 <Icon name="arrow" />
            </button>
            <div className="alternatives">
              <button onClick={() => resolve('ransom')}>索取赎金</button>
              <button onClick={() => resolve('release')}>礼遇放归</button>
            </div>
          </div>
        </section>
      ) : (
        <div className="stamp-stage">
          <MapPanel g={g} city={g.target!} select={() => {}} stamp={r.won} />
          {r.won && <StampAudio />}
          {r.stamped && <div className="seal-news">{g.log[0]}</div>}
          <div
            className={'big-seal ' + (r.won ? '' : 'defeat')}
            style={{ left: g.target!.x + '%', top: g.target!.y + '%' }}
          >
            {r.won ? '克复' + r.city : '鸣金收兵'}
            <small>{r.won ? '疆 土 扩 张' : '休 整 再 战'}</small>
          </div>
        </div>
      )}
      <footer className="reward-footer">
        <span>
          {beat === 'honors'
            ? '第一拍 · 论功'
            : beat === 'table'
              ? '第二拍 · 招降'
              : '第三拍 · 捷报'}
        </span>
        <button className="sub" onClick={next}>
          {beat === 'table' ? '快进 · 礼遇放归' : '快进'}{' '}
          <Icon name="next" size={14} />
        </button>
      </footer>
    </main>
  )
}
