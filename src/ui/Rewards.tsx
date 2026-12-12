import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import type { Campaign, Disposition } from '../core/campaign'
import { heroStars, stars } from '../core/model'
import { technique } from '../core/battle'
import { battleOfficerId } from '../core/campFormation'
import { Icon, Stars } from './Art'
import { Portrait } from './Portrait'
import { MapPanel } from './Atlas'
import { playGongStamp, playScaleTick, unlock } from '../audio/sfx'
import { CampFace, CampName } from './CampFace'
import { TalentCard } from './TalentCard'
import { conditionText } from './Expedition'
import { FieldReview } from './FieldReview'
import { ARM_LABELS } from '../core/opponentIntel'
import { ABILITIES, ABILITY_LABELS } from '../core/officerAbilities'
import { IRON_WALL_REQUIREMENTS } from '../core/battleStats'
import { TOURNAMENT_ROUNDS } from '../core/shortTournament'
import { CareerHighlights } from './CareerHighlights'
import { BattleDetails } from './BattleExplanation'
import { FinanceReport, reservationGaps, ReservationWarning } from './Budget'
import { officerPortrait } from '../render3d/officerPortraits'
import './theater.css'
import './captives.css'

function Requirement({ label, unit, current, required }: {
  label: string; unit: string; current: number; required: number
}) {
  const gap = required - current
  return <li data-met={gap <= 0}>
    <span>{label}</span>
    <span><b>{current.toLocaleString('zh-CN')}</b> / {required.toLocaleString('zh-CN')}</span>
    <span>{gap > 0 ? '还差 ' + gap.toLocaleString('zh-CN') + ' ' + unit : '✓ 已满足'}</span>
  </li>
}

function CaptiveCouncil({ g, resolve, notice }: {
  g: Campaign; resolve: (action: 'release' | 'recruit') => void; notice: string
}) {
  const r = g.result!, captive = r.captive!, d = g.dynasty!, terms = g.captiveTerms!
  const past = Object.entries(r.captiveDispositions ?? {})
  const index = past.length + 1
  const total = index + (r.remainingCaptives?.length ?? 0)
  const unit = captive.army
  const troops = unit && unit.role !== 'strategist' ? unit.troops : 0
  const previous = past.at(-1)
  const reserved = d.reservation
  const selected = reserved?.officerId === captive.id
  const upcoming = reserved && !selected && (reserved.cityId !== g.target?.id ||
    r.remainingCaptives?.some(h => h.id === reserved.officerId)) && g.reservationTerms(g.silver)
  return <section className="captive-council" aria-label="逐将招降" data-captive={captive.id}>
    <TalentCard hero={captive} g={g} tag={selected ? '已预留' : '俘将'} />
    <div className="captive-terms">
      <header><h2>归附条件</h2><span>第 {index} / {total} 人</span></header>
      <p>所部余兵 <b>{troops.toLocaleString('zh-CN')}</b> 人{troops > 0 && '，归附后随将入驻' + g.origin!.name}。</p>
      <div className="captive-columns"><span>条件</span><span>当前 / 所需</span><span>进度</span></div>
      <ul>
        <Requirement label="城池" unit="座城" current={g.holdings} required={terms.cities} />
        <Requirement label={d.lord === '刘备' && terms.required > 0 ? '声望 −20%' : '声望'} unit="声望" current={d.fame} required={terms.required} />
        <Requirement label={d.lord === '曹操' ? '安家费 −15%' : '安家费'} unit="银" current={g.silver} required={terms.cost} />
      </ul>
      <small>{terms.eligible ? '招降后余 ' + (g.silver - terms.cost).toLocaleString('zh-CN') + ' 银。' : '条件未满足，可礼遇放归。'}首克奖励在处置完毕后到账。</small>
      {upcoming && <div className="captive-reservation" role="status">
        为{reserved.name}预留 {upcoming.cost.toLocaleString('zh-CN')} 银 · {reservationGaps(g, upcoming, g.silver) || '条件已满足'}
        {terms.eligible && <ReservationWarning g={g} cost={terms.cost} />}
      </div>}
      <div className="captive-buttons">
        <button type="button" className="gold" disabled={!terms.eligible}
          onClick={() => resolve('recruit')}>招降入营 · 支付 {terms.cost} 银</button>
        <button type="button" className="sub" onClick={() => resolve('release')}>
          礼遇放归 · {terms.releaseFame ? '声望 +' + terms.releaseFame : '本将已获声望'}
        </button>
      </div>
      <div className="captive-notice" role="status">{notice || (previous && previous[0] + (previous[1] === 'recruit' ? '已入营' : '已放归'))}</div>
    </div>
  </section>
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
  const r = g.result!
  const autoReturn = useRef<number>(undefined)
  const [beat, setBeat] = useState<'honors' | 'table' | 'seal'>(() =>
    g.dynasty && !r.stamped && Object.keys(r.captiveDispositions ?? {}).length ? r.dealt ? 'seal' : 'table' : 'honors'),
    [firstConquest] = useState(() => g.dynasty && !r.stamped && r.won && !r.defense &&
      r.tournamentRound === undefined && g.target && !g.dynasty.conquered.includes(g.target.id)),
    [notice, setNotice] = useState(''),
    [showDetails, setShowDetails] = useState(false),
    [coins, setCoins] = useState(0),
    [office, setOffice] = useState(false)
  const captive = r.captive
  const army = captive?.army && captive.army.role !== 'strategist' ? captive.army : undefined
  const field = army && captive
  const values = field && g.combatAbilities(field)
  const limits = field && g.combatPotential(field)
  const chips = [
      ...(coins === 1 ? [0] : coins === 2 ? [1] : coins === 3 ? [0, 1] : []),
      ...(office ? [2] : []),
    ],
    terms = g.terms(chips)
  const promotion = r.mvp.quality == null && stars(r.after) > stars(r.before)
  const round = r.tournamentRound === undefined ? undefined : TOURNAMENT_ROUNDS[r.tournamentRound]
  function resolve(action: Disposition) {
    if (!captive || r.captive !== captive) return
    const beforeTroops = g.origin?.soldiers ?? 0, beforeSilver = g.silver, beforeFame = g.dynasty?.fame ?? 0
    if (!g.dispose(action, chips)) {
      if (g.dynasty) setNotice('未能招降，请重新核对条件。')
      return
    }
    if (g.dynasty) {
      const arrivals = (g.origin?.soldiers ?? 0) - beforeTroops
      setNotice(action === 'recruit' ? captive.name + '归附 · 支付 ' + (beforeSilver - g.silver) +
        ' 银 · ' + g.origin!.name + '兵员 +' + arrivals : captive.name + '放归 · 声望 +' + (g.dynasty.fame - beforeFame))
    }
    if (r.dealt) setBeat('seal')
    setCoins(0)
    setOffice(false)
    changed()
  }
  function next() {
    if (r.stamped) return done()
    if (round) {
      if (g.stamp()) changed()
      return done()
    }
    if (beat === 'honors') setBeat(r.captive && !r.dealt ? 'table' : 'seal')
    else if (beat === 'table') {
      if (!g.dynasty) resolve('release')
    }
    else {
      if (g.stamp()) changed()
      done()
    }
  }
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [beat, captive])
  useEffect(() => {
    if (beat === 'honors') {
      playScaleTick(1)
    }
    if (beat === 'seal') {
      const impact = setTimeout(() => {
          if (r.won) playGongStamp()
          if (g.stamp()) changed()
        }, 300)
      autoReturn.current = window.setTimeout(done, 3600)
      return () => {
        clearTimeout(impact)
        clearTimeout(autoReturn.current)
      }
    }
  }, [beat, g, changed, done, r.won])

  return (
    <main className={'spoils ' + beat} data-dynasty={g.dynasty?.lord} onPointerDownCapture={unlock} onKeyDownCapture={unlock}>
      <header className="spoils-heading">
        <div className="chapter">
          <i />
          {round ? `短届演武 · ${round.name} · ${r.won ? '胜' : '负'}` : `${r.city}之战 · ${r.won ? '大捷' : '退军'}`}
        </div>
        <h1>
          {beat === 'honors'
            ? '战后论功'
            : beat === 'table'
              ? '帐前招降'
              : '疆域战报'}
        </h1>
        {beat === 'honors' && r.highlightIds && <CareerHighlights dynasty={!!g.dynasty} ids={r.highlightIds} recent={g.recentClips} />}
      </header>
      {g.dynasty && r.stamped && r.finance && <FinanceReport finance={r.finance} tournament={!!round}
        onOpen={() => clearTimeout(autoReturn.current)} />}
      {beat === 'honors' ? (
        <section className="fm-honors" aria-label="全军 0 至 10 分评分">
          {!r.stamped && r.budget && <div className="battle-payment">
            已付军费 {r.budget.paid.toLocaleString('zh-CN')} 银
            {r.budget.extraGrain > 0 && ' · 另补 ' + r.budget.extraGrain.toLocaleString('zh-CN') + ' 粮'}
            {' · '}{captive ? '招降可用' : '当前库银'} {g.silver.toLocaleString('zh-CN')} 银
            {' · '}旬末营务缺口 {r.budget.upkeep} 银
          </div>}
          <div className="battle-explanation" aria-label="胜败复盘">
            <div className="fm-honors-header">
              {r.decision && <div className="fm-verdict">
                <p className="battle-cause">{r.decision.summary}</p>
                {r.decision.advice && <p className="battle-advice">{r.decision.advice}</p>}
              </div>}
              <div className="fm-mvp" data-mvp={r.mvp.id} data-mvp-promotion={promotion}>
                <CampFace officer={r.mvp} />
                <div><strong>首功 · <CampName officer={r.mvp} /></strong>
                  <small>{r.mvp.quality != null ? '★' + heroStars(r.mvp) + ' · 能力' : '评级'} {r.before.toFixed(1)}{r.after !== r.before && ' → ' + r.after.toFixed(1)}</small>
                  {promotion && <em>升至{stars(r.after)}星</em>}
                </div>
              </div>
              <div className="fm-survivors">全军余兵<strong>{r.survivors.toLocaleString()}</strong></div>
              {(r.decision || round || r.statistics) && <button type="button" className="fm-review-toggle"
                aria-expanded={showDetails} aria-controls="honors-details" onClick={() => setShowDetails(!showDetails)}>
                {showDetails ? '收起详情' : '战况详情'}
              </button>}
            </div>
            <div id="honors-details" hidden={!showDetails}>
              {r.decision && <BattleDetails decision={r.decision} captures={r.pursuitCaptures} />}
              {round && <p>{r.won ? round.name === '决赛' ? '结算后领取冠军奖银。' :
                '结算后查看下一轮日期。' : '本届演武结束。'}余兵、疲劳、伤病和成长随军返回战役。</p>}
              {!round && !r.won && r.decision?.objective?.lane && <p>
                再战沿用当前兵力和体能，另耗军粮。{r.defense
                  ? '新野仍可整备，城外尚有北军 ' + g.siege.toLocaleString() + ' 人。'
                  : '休整可恢复体能、缩短伤期，北境也会推进一旬。'}
              </p>}
              {r.statistics && <p>评分上限 10 分，未出战不计分。实战成长取决于战果、年龄和潜力。</p>}
            </div>
          </div>
          <table>
            <thead><tr><th scope="col">武将</th><th scope="col">评分 / 10 · 本场表现</th><th scope="col">杀伤</th><th scope="col">余兵</th><th scope="col">战后状态</th>{r.statistics && <th scope="col">实战成长</th>}</tr></thead>
            <tbody>{r.honors?.map(({ officer, score, comment, parts, damage, survivors, practice, ironWall, promotion, returnedFromCapture, condition = officer }) => (
              <tr key={officer.id} data-honor={officer.id} data-rating={score ?? 'bench'} data-stamina={condition.stamina}
                data-injured={condition.injured} data-captured={!!condition.captured} data-survivors={survivors ?? ''}
                data-returned-from-capture={returnedFromCapture}>
                <th scope="row"><CampName officer={officer} /></th><td>{score === null ? '未出战' : parts ? <details className="honor-score">
                  <summary>{score.toFixed(1)}　<span>{comment}</span></summary>
                  <div>{parts.map(({ label, points }) => <span key={label}>{label} {points > 0 ? '+' : ''}{points.toFixed(1)}</span>)}</div>
                </details> : [score.toFixed(1), comment].filter(Boolean).join('　')}</td>
                <td>{score === null ? '—' : Math.round(damage).toLocaleString()}</td><td>{survivors?.toLocaleString() ?? '—'}</td>
                <td>{returnedFromCapture && '本场被俘，赛后送还归营 · '}{conditionText(condition)}
                  {g.dynasty && condition.captured && ' · 三旬后归队'}
                  {(condition.captured || condition.injured > 0) && ' · 体能 ' + condition.stamina + '%'}</td>
                {r.statistics && <td data-field-practice={practice?.ability}>{practice && practice.amount > 0 && ABILITY_LABELS[practice.ability] + ' +' + practice.amount}
                  {ironWall && <span data-iron-wall-result={ironWall.learned ? 'learned' : 'progress'}>{practice && practice.amount > 0 && ' · '}
                    {ironWall.learned ? `习得铁壁死守${ironWall.level ? ' ' + ironWall.level + ' 级' : ''} · 下场生效` : '铁壁实战'}
                    {ironWall.addedRounds !== undefined && ` · 本场护弓 +${ironWall.addedRounds} 轮／受冲击 +${ironWall.addedImpacts} 次`}
                    {!ironWall.learned && (ironWall.protection !== undefined && ironWall.protection < IRON_WALL_REQUIREMENTS.protection
                      ? ` · 先练防护 ${ironWall.protection} / ${IRON_WALL_REQUIREMENTS.protection}`
                      : ` · 尚需护弓 ${IRON_WALL_REQUIREMENTS.coveredRounds - ironWall.coveredRounds} 轮或受冲击 ${IRON_WALL_REQUIREMENTS.impacts - ironWall.impacts} 次`)}</span>}
                  {officer.quality == null && promotion && <strong> · 升至 {promotion} 星</strong>}
                  {!ironWall && (!practice || practice.amount <= 0) && '—'}</td>}
              </tr>
            ))}</tbody>
          </table>
          {r.statistics && <FieldReview stats={r.statistics} enemyName={r.decision?.enemyName ?? '守'} />}
        </section>
      ) : beat === 'table' && g.dynasty && r.captive ? (
        <CaptiveCouncil key={r.captive.id} g={g} resolve={resolve} notice={notice} />
      ) : beat === 'table' && r.captive ? (
        <section className="negotiation">
          <div className="prisoner">
            <Portrait name={r.captive.name} url={r.captive.portraitUrl ?? officerPortrait(battleOfficerId(r.captive.id))} />
            <div className="prisoner-name">
              <small>帐下俘将</small>
              <h2>{r.captive.name}</h2>
              <Stars h={r.captive} />
              <p>
                潜力 {stars(r.captive.cap)} 星 · {field && army ?
                  ARM_LABELS[army.arm] + ' · ' + g.fieldSpecialty(field) : technique(r.captive)}
              </p>
              {values && limits && <div className="prisoner-stats">
                <small>当前 / 上限</small>
                {ABILITIES.map(key => <span key={key}>{ABILITY_LABELS[key]} <b>{values[key]}</b>/{limits[key]}</span>)}
              </div>}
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
          {r.stamped && <div className="seal-news" role="status">
            <span>{r.won ? r.defense ? '新野之围已解' : '克复' + r.city + ' · 驻军 ' +
              (g.dynasty ? g.target!.soldiers : r.survivors).toLocaleString() : '败军已返回大营'}</span>
            {firstConquest && g.dynasty?.lastReward && <strong>已到账 · {g.dynasty.lastReward}</strong>}
            {notice && <span>{notice}</span>}
          </div>}
          <div
            className={'big-seal ' + (r.won ? '' : 'defeat')}
            style={{ left: g.target!.x + '%', top: g.target!.y + '%' }}
          >
            {r.won ? (r.defense ? '守住' : '克复') + r.city : '鸣金收兵'}
            <small>{r.won ? r.defense ? '击 退 北 军' : '疆 土 扩 张' : '休 整 再 战'}</small>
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
        {beat === 'table' && g.dynasty ? <small>请逐一决定俘将去留</small> : <button className="sub" onClick={next}>
          {r.stamped ? '返回沙盘' : round ? '结算本轮 · 返回沙盘' : beat === 'table' ? '快进 · 礼遇放归' : beat === 'honors'
            ? r.captive && !r.dealt ? '前往帐前招降' : '查看疆域战报'
            : '返回沙盘'}{' '}
          <Icon name="next" size={14} />
        </button>}
      </footer>
    </main>
  )
}
