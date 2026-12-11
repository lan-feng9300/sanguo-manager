import { lazy, Suspense, useState, useCallback } from 'react'
import { Campaign } from '../core/campaign'
import { completeCamp } from '../core/campFormation'
import { REHEARSAL_CAMP_URL, REHEARSAL_OPPONENTS, type RehearsalOpponentId } from '../core/rehearsalOpponents'
import { soundOn, unlock } from '../audio/sfx'
import { MapPanel, Intel, RosterStrip } from './Atlas'
import { Rewards } from './Rewards'
import { Recruitment } from './Preparation'
import { Icon } from './Art'
import { Expedition, ExpeditionRoster } from './Expedition'
import { BattleTraining } from './BattleTraining'
import { ShortTournament } from './ShortTournament'
type Page = 'map' | 'scout' | 'war' | 'reward' | 'expedition' | 'training'
const War = lazy(() => import('./War').then(({ War }) => ({ default: War })))
const campaignKey = 'sanguo-manager:campaign-v1'
const tabs = [
  ['map', 'map', '天下沙盘'],
  ['scout', 'scroll', '求贤台'],
  ['expedition', 'army', '武将营'],
] as const
function loadCampaign(rehearsal: boolean, muster = rehearsal, opponent?: RehearsalOpponentId) {
  if (!rehearsal) {
    try {
      const raw = window.localStorage.getItem(campaignKey)
      const campaign = raw && Campaign.restore(JSON.parse(raw))
      if (campaign) return campaign
    } catch {
      // An unavailable or obsolete save still allows a new local campaign.
    }
  }
  const campaign = new Campaign(207, true, rehearsal, opponent)
  const formation = muster && completeCamp(campaign.formation, true)
  if (formation) campaign.startThreeLane(formation)
  return campaign
}

export function App({ rehearsal = false, rehearsalCamp = false }: { rehearsal?: boolean; rehearsalCamp?: boolean }) {
  const [g, setCampaign] = useState(() => loadCampaign(rehearsal, rehearsal && !rehearsalCamp, rehearsalCamp ? 'wan' : undefined)),
    [page, setPage] = useState<Page>(() => g.threeLaneBattle ? 'war' : rehearsal ? 'expedition' : g.result && !g.result.stamped && g.target ? 'reward' : 'map'),
    [id, select] = useState(() => g.target?.id ?? 'wan'),
    [audio, setAudio] = useState(true),
    [logs, setLogs] = useState(false),
    [, setRevision] = useState(0)
  const refresh = useCallback(() => {
    // Expended troops and provisions become durable together with the completed battle result.
    if (!rehearsal && (!g.inBattle || g.result)) {
      try { window.localStorage.setItem(campaignKey, JSON.stringify(g.snapshot())) } catch { /* Keep the current session playable. */ }
    }
    setRevision((v) => v + 1)
  }, [g, rehearsal]),
    c = g.nextTournamentRound?.city.id === id ? g.nextTournamentRound.city :
      g.cities.find((v) => v.id === id) ?? g.cities.find((v) => v.id === 'wan')!
  const cupCamp = c.id.startsWith('cup-')
  const mapCity = cupCamp ? g.cities.find((v) => v.id === 'xin')! : c
  const done = useCallback(() => setPage('map'), [])
  const currentOpponent = REHEARSAL_OPPONENTS.find((opponent) => opponent.id === c.id)?.id
  const besieged = g.cities.find((city) => g.isBesieged(city))
  const restart = (opponent: RehearsalOpponentId = 'wan', keepFormation = false) => {
    const campaign = loadCampaign(true, false, opponent)
    if (keepFormation && g.turn === 1) campaign.formation = g.formation
    setCampaign(campaign)
    select(opponent)
    setPage('expedition')
    setLogs(false)
  }
  const chooseOpponent = rehearsal && g.turn === 1 && !g.result && currentOpponent && c.owner !== 'shu'
    ? (opponent: RehearsalOpponentId) => { if (currentOpponent !== opponent) restart(opponent, true) }
    : undefined
  if (page === 'training')
    return <BattleTraining campaign={g} changed={refresh} back={() => setPage('expedition')} />
  if (page === 'expedition')
    return <Expedition campaign={g} city={c} rehearsal={rehearsal} managed={!rehearsal || rehearsalCamp} chooseOpponent={chooseOpponent} back={done} ready={() => setPage('war')} changed={refresh} train={() => setPage('training')} />
  if (page === 'war' && g.threeLaneBattle)
    return (
      <Suspense fallback={<main>正在集结兵马…</main>}>
        <War battle={g.threeLaneBattle} opening={!rehearsal || Object.keys(g.formation.tacticalIntents).length > 0}
          replay={rehearsal && rehearsalCamp ? () => restart(currentOpponent, true) : undefined}
          finish={() => {
            if (!g.settleThreeLane()) return
            refresh()
            setPage('reward')
          }}
          back={() => {
            if (g.cancelUnstartedBattle()) setPage('expedition')
          }} />
      </Suspense>
    )
  if (page === 'reward') return <Rewards g={g} done={done} changed={refresh} />
  return (
    <div
      className="app campaign-app"
      data-campaign-page={page}
      onPointerDownCapture={unlock}
      onKeyDownCapture={unlock}
    >
      <header className="top">
        <div className="mast">
          <div className="brand">
            <span className="brand-seal">
              三<br />國
            </span>
            <div>
              <strong>霸业经理人</strong>
              <small>三国 · 群雄逐鹿</small>
            </div>
          </div>
          <nav aria-label="主导航">
            {tabs.map(([key, icon, name]) => (
              <button
                key={key}
                className={page === key ? 'active' : ''}
                onClick={() => setPage(key)}
              >
                <Icon name={icon} />
                {name}
                {key === 'scout' && g.opened.some((o) => !o) && <i />}
              </button>
            ))}
          </nav>
          <div className="resources">
            <span title="库银">
              <Icon name="coin" />
              <small>库银</small> {g.silver.toLocaleString()}
            </span>
            <span title="领地">
              <Icon name="city" />
              <small>城池</small> {g.holdings}
              <em>/8</em>
            </span>
            <button
              title={audio ? '关闭音效' : '开启音效'}
              aria-label={audio ? '关闭音效' : '开启音效'}
              onClick={() => {
                setAudio(!audio)
                soundOn(!audio)
              }}
            >
              <Icon name={audio ? 'sound' : 'mute'} />
            </button>
          </div>
        </div>
      </header>
      <main>
        <div className="heading">
          <div>
            <div className="chapter">
              <i /> 建安十二年 <span>·</span> 荆襄战役
            </div>
            <h1>
              {page === 'map'
                ? '天下沙盘'
                : page === 'scout'
                  ? '求贤纳士'
                  : '武将列传'}
            </h1>
          </div>
          <div className="turn" data-campaign-turn={g.turn}>
            <Icon name="sun" size={21} />
            <div>
              <small>
                {['上旬', '中旬', '下旬'][(g.turn - 1) % 3]}
              </small>
              <b>第 {String(g.turn).padStart(2, '0')} 旬</b>
            </div>
          </div>
        </div>
        <div className="threat">
          <span className="threat-label">
            <Icon name="flag" size={16} /> 北境急报
          </span>
          <span>
            {g.southStrength > 0 ? (
              <>
                {g.south ? '曹操主力南下，预计' : '曹操主力抵境，'}
                <strong>{g.southStrength.toLocaleString()}</strong> 精锐
                {g.south ? '将兵临新野。' : '已兵临新野。'}
              </>
            ) : (
              '北军主力已破，新野之围暂解。'
            )}
          </span>
          <b>
            <Icon name="time" size={15} />
            {g.south
              ? '仅剩 ' + g.south + ' 旬'
              : g.siege
                ? '兵临城下'
                : '本卷终'}
          </b>
          {besieged && <>
            <button type="button" className="sub" onClick={() => { select(besieged.id); setPage('expedition') }}>迎战守新野</button>
            <small>围城期间休整每旬仅补 {g.restGrain} 军粮</small>
          </>}
        </div>
        {page === 'map' ? (
          <>
            <div className="atlas-grid">
              <MapPanel g={g} city={mapCity} select={select} />
              <Intel
                g={g}
                c={mapCity}
                manage={() => { select(mapCity.id); setPage('expedition') }}
                start={() => { select(mapCity.id); setPage('expedition') }}
              />
            </div>
            {!rehearsal && <ShortTournament campaign={g} changed={refresh} openCamp={() => {
              const next = g.nextTournamentRound
              if (next) { select(next.city.id); setPage('expedition') }
            }} />}
            {g.result?.honors ? <ExpeditionRoster honors={g.result.honors} roster={g.roster} /> : <RosterStrip g={g} manage={() => setPage('expedition')} />}
            <div className="dispatch">
              <button className="textbtn" onClick={() => setLogs(!logs)}>
                <Icon name="book" /> 战役纪事 <Icon name="next" size={12} />
              </button>
              <span>{g.log[0]}</span>
              {g.result?.stamped && g.result.statistics && <button className="sub" onClick={() => setPage('reward')}>上场复盘</button>}
              {rehearsal ? <button className="sub" onClick={() => restart()}><Icon name="target" />重开演武</button> :
                <a className="sub" href={REHEARSAL_CAMP_URL}><Icon name="target" />阵前演武</a>}
              <button className="sub" onClick={() => {
                if (g.nextTournamentRound?.turn === g.turn && !window.confirm('本旬是演武赛期。休整后将缺席出局，继续休整吗？')) return
                g.advanceTurn()
                refresh()
              }}>休整一旬 <Icon name="next" size={13} /></button>
            </div>
            {logs && (
              <ul className="log">
                {g.log.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            )}
          </>
        ) : <Recruitment g={g} refresh={refresh} manage={() => setPage('expedition')} />}
      </main>
    </div>
  )
}
