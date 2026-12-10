import { useState, useEffect } from 'react'
import { offers, type Campaign, type Disposition } from '../core/campaign'
import { stars } from '../core/model'
import { technique } from '../core/battle'
import { battleOfficerId } from '../core/campFormation'
import { Icon, Stars } from './Art'
import { Portrait } from './Portrait'
import { MapPanel } from './Atlas'
import { playGongStamp, playScaleTick, unlock } from '../audio/sfx'
import { CampFace, conditionText } from './Expedition'
import { FieldReview } from './FieldReview'
import { ABILITY_LABELS } from '../core/officerAbilities'
import { BattleExplanation } from './BattleExplanation'
import { officerPortrait } from '../render3d/officerPortraits'
import './theater.css'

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
    [office, setOffice] = useState(false)
  const r = g.result!
  const chips = [
      ...(coins === 1 ? [0] : coins === 2 ? [1] : coins === 3 ? [0, 1] : []),
      ...(office ? [2] : []),
    ],
    terms = g.terms(chips)
  const promotion = stars(r.after) > stars(r.before)
  function resolve(action: Disposition) {
    if (!g.dispose(action, chips)) return
    if (r.dealt) setBeat('seal')
    setCoins(0)
    setOffice(false)
    changed()
  }
  function next() {
    if (r.stamped) return done()
    if (beat === 'honors') setBeat(r.captive && !r.dealt ? 'table' : 'seal')
    else if (beat === 'table') resolve('release')
    else {
      if (g.stamp()) changed()
      done()
    }
  }
  useEffect(() => {
    if (beat === 'honors') {
      playScaleTick(1)
    }
    if (beat === 'seal') {
      const impact = setTimeout(() => {
          if (r.won) playGongStamp()
          g.stamp()
          changed()
        }, 300),
        finish = setTimeout(done, 3600)
      return () => {
        clearTimeout(impact)
        clearTimeout(finish)
      }
    }
  }, [beat, g, changed, done, r.won])

  return (
    <main className={'spoils ' + beat} onPointerDownCapture={unlock} onKeyDownCapture={unlock}>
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
        <section className="fm-honors" aria-label="全军 0 至 10 分评分">
          {r.decision && <BattleExplanation decision={r.decision} captures={r.pursuitCaptures} />}
          {r.statistics && <FieldReview stats={r.statistics} enemyName={r.decision?.enemyName ?? '守'} />}
          <div className="fm-honors-header"><div className="fm-mvp" data-mvp={r.mvp.id} data-mvp-promotion={promotion}>
            <CampFace officer={r.mvp} />
            <div><strong>本场首功 · {r.mvp.name}</strong>
              <small>武将评级 {r.before.toFixed(1)}{r.after !== r.before && ' → ' + r.after.toFixed(1)}</small>
              {promotion && <em> · 破境升至{stars(r.after)}星</em>}
            </div>
          </div><span>全军余兵 {r.survivors.toLocaleString()}</span></div>
          <table>
            <thead><tr><th scope="col">武将</th><th scope="col">评分 / 10</th><th scope="col">杀伤</th><th scope="col">余兵</th><th scope="col">战后状态</th>{r.statistics && <th scope="col">实战成长</th>}</tr></thead>
            <tbody>{r.honors?.map(({ officer, score, damage, survivors, practice, condition = officer }) => (
              <tr key={officer.id} data-honor={officer.id} data-rating={score ?? 'bench'} data-stamina={condition.stamina}
                data-injured={condition.injured} data-captured={!!condition.captured} data-survivors={survivors ?? ''}>
                <th scope="row">{officer.name}</th><td>{score === null ? '未出战' : score.toFixed(1)}</td>
                <td>{score === null ? '—' : Math.round(damage).toLocaleString()}</td><td>{survivors?.toLocaleString() ?? '—'}</td>
                <td>{conditionText(condition)}{(condition.captured || condition.injured > 0) && ' · 体能 ' + condition.stamina + '%'}</td>
                {r.statistics && <td data-field-practice={practice?.ability}>{practice && practice.amount > 0 ? ABILITY_LABELS[practice.ability] + ' +' + practice.amount : '—'}</td>}
              </tr>
            ))}</tbody>
          </table>
        </section>
      ) : beat === 'table' && r.captive ? (
        <section className="negotiation">
          <div className="prisoner">
            <Portrait name={r.captive.name} url={r.captive.portraitUrl ?? officerPortrait(battleOfficerId(r.captive.id))} />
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
          {r.stamped && <div className="seal-news">{r.won ? '克复' + r.city + ' · 驻军 ' + r.survivors.toLocaleString() : '败军已返回大营'}</div>}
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
          {r.stamped ? '返回沙盘' : beat === 'table' ? '快进 · 礼遇放归' : beat === 'honors'
            ? r.captive && !r.dealt ? '前往帐前招降' : '查看疆域战报'
            : '返回沙盘'}{' '}
          <Icon name="next" size={14} />
        </button>
      </footer>
    </main>
  )
}
