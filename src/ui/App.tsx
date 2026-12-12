import { lazy, Suspense, useState, useCallback, useLayoutEffect } from 'react'
import { Campaign } from '../core/campaign'
import { completeCamp } from '../core/campFormation'
import { scoutPlan } from '../core/opponentIntel'
import { SEASON_LENGTH, seasonAt } from '../core/dynasty'
import { REHEARSAL_CAMP_URL, REHEARSAL_OPPONENTS, type RehearsalOpponentId } from '../core/rehearsalOpponents'
import { soundOn, unlock } from '../audio/sfx'
import { MapPanel, Intel, RosterStrip } from './Atlas'
import { Rewards } from './Rewards'
import { resetDynastyHighlights, saveHighlights } from './highlightLibrary'
import { Recruitment } from './Preparation'
import { Icon } from './Art'
import { Expedition, ExpeditionRoster } from './Expedition'
import { BattleTraining, TrainingReturns } from './BattleTraining'
import { ShortTournament } from './ShortTournament'
import { OfficerCamp } from './OfficerCamp'
import { activate, finishDraft, loadSlots, saveCampaign, type Mode } from './campaignSaves'
import { Founding } from './Founding'
import { DynastyActions, VisitHall, visitCount } from './Dynasty'
import { ReservationWarning, Treasury } from './Budget'
type Page = 'map' | 'scout' | 'war' | 'reward' | 'expedition' | 'training' | 'officers'
const War = lazy(() => import('./War').then(({ War }) => ({ default: War })))
const tabs = [
  ['map', 'map', '天下沙盘'],
  ['scout', 'scroll', '求贤台'],
  ['officers', 'army', '武将营'],
  ['training', 'book', '训练营'],
  ['expedition', 'flag', '中军大帐'],
] as const
function loadRehearsal(muster: boolean, opponent?: RehearsalOpponentId) {
  const campaign = new Campaign(207, true, true, opponent)
  const formation = muster && completeCamp(campaign.formation, true)
  if (formation) campaign.startThreeLane(formation)
  return campaign
}

export function App({ rehearsal = false, rehearsalCamp = false }: { rehearsal?: boolean; rehearsalCamp?: boolean }) {
  const [slots, setSlots] = useState(() => rehearsal ? undefined : loadSlots())
  const [audio, setAudio] = useState(true)
  const [saveFailed, setSaveFailed] = useState(false)
  const mode = slots?.mode
  useLayoutEffect(() => {
    if (mode) document.title = '三国霸业 · ' + (mode === 'classic' ? '荆襄战役' : '群雄初起')
    window.scrollTo(0, 0)
  }, [mode])
  function switchTo(mode: Mode, founded?: Campaign) {
    if (!slots) return
    const next = { ...slots, mode }
    if (mode === 'classic' && !next.classic) {
      next.classic = new Campaign(207, true)
      setSaveFailed(!saveCampaign(next.classic))
    }
    if (founded) {
      const saved = saveCampaign(founded)
      setSaveFailed(!saved)
      if (!saved && slots.dynasty) return
      next.dynasty = founded
      if (saved) {
        finishDraft()
        resetDynastyHighlights()
      }
    }
    if (!activate(mode)) setSaveFailed(true)
    setSlots(next)
  }

  return <>
    {saveFailed && <div role="alert" className="save-warning">本机存档写入失败，请检查浏览器存储空间。刷新可能丢失进度。</div>}
    {slots?.mode === 'opening' ? <Founding previous={slots.dynasty} classic={slots.classic}
      resume={() => switchTo('dynasty')} original={() => switchTo('classic')} start={g => switchTo('dynasty', g)} /> :
      <CampaignGame key={mode} initial={slots && slots[slots.mode]} rehearsalCamp={rehearsalCamp}
        dynastySave={slots?.dynasty} switchTo={switchTo} saveError={setSaveFailed}
        audio={audio} toggleAudio={() => { soundOn(!audio); setAudio(!audio) }} />}
  </>
}

function CampaignGame({ initial, rehearsalCamp, switchTo, dynastySave, audio, toggleAudio, saveError }: {
  initial?: Campaign; rehearsalCamp: boolean; switchTo: (mode: Mode) => void; dynastySave?: Campaign
  audio: boolean; toggleAudio: () => void; saveError: (error: boolean) => void
}) {
  const [g, setCampaign] = useState(() => initial ?? loadRehearsal(!rehearsalCamp, rehearsalCamp ? 'wan' : undefined)),
    rehearsal = g.rehearsal, dynasty = g.dynasty,
    [page, setPage] = useState<Page>(() => g.threeLaneBattle && !g.result ? 'war' : rehearsal ? 'expedition' :
      g.result && !g.result.stamped && g.target ? 'reward' : dynasty?.pending ? 'scout' : 'map'),
    [id, select] = useState(() => g.target?.id ?? (dynasty ? 'xiang' : 'wan')),
    [scouted, setScouted] = useState(''),
    [officerId, setOfficerId] = useState<string>(),
    [fromRoster, setFromRoster] = useState(false),
    [logs, setLogs] = useState(false),
    [, setRevision] = useState(0)
  const refresh = useCallback(() => {
    saveError(!saveCampaign(g))
    setRevision((v) => v + 1)
  }, [g, saveError]),
    c = g.nextTournamentRound?.city.id === id ? g.nextTournamentRound.city :
      g.cities.find((v) => v.id === id) ?? g.cities.find((v) => v.id === 'wan')!
  const cupCamp = c.id.startsWith('cup-')
  const practice = rehearsal && rehearsalCamp
  const managed = !rehearsal || practice
  const mapCity = cupCamp ? g.cities.find((v) => v.id === 'xin')! : c
  const done = useCallback(() => setPage('map'), [])
  useLayoutEffect(() => { if (page !== 'training') window.scrollTo(0, 0) }, [page])
  const currentOpponent = REHEARSAL_OPPONENTS.find((opponent) => opponent.id === c.id)?.id
  const besieged = g.cities.find((city) => g.isBesieged(city))
  const restart = (opponent: RehearsalOpponentId = 'wan', keepFormation = false) => {
    const campaign = loadRehearsal(false, opponent)
    if (keepFormation && g.turn === 1) campaign.formation = g.formation
    setCampaign(campaign)
    select(opponent)
    setPage('expedition')
    setLogs(false)
  }
  const chooseOpponent = practice ? select :
    rehearsal && g.turn === 1 && !g.result && currentOpponent && c.owner !== 'shu'
      ? (opponent: RehearsalOpponentId) => { if (currentOpponent !== opponent) restart(opponent, true) }
      : undefined
  const openCamp = (destination: 'training' | 'expedition', hero?: string) => {
    if (practice && !g.result && !currentOpponent) select('wan')
    setFromRoster(!!hero)
    if (hero) setOfficerId(hero)
    setPage(destination)
  }
  const openRoster = (hero?: string) => {
    if (hero) setOfficerId(hero)
    setFromRoster(false)
    setPage('officers')
    window.scrollTo(0, 0)
  }
  if (page === 'expedition' || page === 'training') {
    const scouting = { ...scoutPlan(g, c, scouted), select: setScouted }
    if (page === 'training')
      return <BattleTraining audio={audio} toggleAudio={toggleAudio} home={done} campaign={g} origin={scouting.origin} changed={refresh} back={() => openCamp('expedition')}
        initialOfficerId={fromRoster ? officerId : undefined} roster={fromRoster ? openRoster : undefined} />
    return <Expedition campaign={g} city={c} scouting={scouting} rehearsal={rehearsal} managed={managed}
      initialOfficerId={fromRoster ? officerId : undefined} chooseOpponent={chooseOpponent}
      back={() => { setFromRoster(false); done() }} ready={() => { setFromRoster(false); setPage('war') }}
      changed={refresh} train={() => setPage('training')} />
  }
  if (page === 'war' && g.threeLaneBattle)
    return (
      <Suspense fallback={<main>正在集结兵马…</main>}>
        <War battle={g.threeLaneBattle} opening={!rehearsal || Object.keys(g.formation.tacticalIntents).length > 0}
          replay={practice ? () => { if (g.retryPractice()) setPage('expedition') } : undefined}
          finish={() => {
            if (!g.settleThreeLane()) return
            refresh()
            if (!rehearsal && g.recentClips.length) saveHighlights(g.recentClips, !!dynasty)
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
      data-dynasty={dynasty?.lord}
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
              <small>{dynasty ? '三国 · 群雄初起' : '三国 · 群雄逐鹿'}</small>
            </div>
          </div>
          <nav aria-label="主导航">
            {tabs.filter(([key]) => managed || key !== 'training').map(([key, icon, name]) => (
              <button
                key={key}
                className={page === key ? 'active' : ''}
                type="button"
                onClick={() => key === 'expedition' || key === 'training' ? openCamp(key) : setPage(key)}
              >
                <Icon name={icon} />
                {name}
                {key === 'scout' && (dynasty ? !!dynasty.pending || visitCount(dynasty) > 0 : g.opened.some(o => !o)) && <i />}
              </button>
            ))}
          </nav>
          <div className="resources">
            {dynasty ? <Treasury g={g} changed={refresh} /> :
              <span title="库银"><Icon name="coin" /><small>库银</small> {g.silver.toLocaleString()}</span>}
            <span title="领地">
              <Icon name="city" />
              <small>城池</small> {g.holdings}
              <em>/8</em>
            </span>
            <button
              title={audio ? '关闭音效' : '开启音效'}
              aria-label={audio ? '关闭音效' : '开启音效'}
              onClick={toggleAudio}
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
              <i />{dynasty ? <>群雄初起 <span>·</span> 主公 {dynasty.lord}</> : <>建安十二年 <span>·</span> 荆襄战役</>}
            </div>
            <h1>
              {page === 'map'
                ? '天下沙盘'
                : page === 'scout'
                  ? dynasty ? '求贤台' : '求贤纳士'
                  : '武将营'}
            </h1>
          </div>
          {page === 'map' && !rehearsal && (dynasty ?
            <DynastyActions g={g} visit={() => setPage('scout')} switchTo={switchTo} /> :
            <button className="gold dynasty-entry" onClick={() => switchTo(dynastySave ? 'dynasty' : 'opening')}>
              <Icon name="crown" />群雄初起 · {dynastySave ? '继续新生涯' : '开启新生涯'}<Icon name="next" size={14} />
            </button>)}
          <div className="turn" data-campaign-turn={g.turn}>
            <Icon name="sun" size={21} />
            <div>
              <small>
                {dynasty ? '第 ' + seasonAt(g.turn) + ' 赛季 · ' + ((g.turn - 1) % SEASON_LENGTH + 1) + '/' + SEASON_LENGTH + ' 旬'
                  : ['上旬', '中旬', '下旬'][(g.turn - 1) % 3]}
              </small>
              <b>第 {String(g.turn).padStart(2, '0')} 旬</b>
            </div>
          </div>
        </div>
        {page === 'map' && <TrainingReturns results={g.trainingResults} />}
        {page === 'officers' ? <OfficerCamp g={g} selected={officerId} select={setOfficerId} go={openCamp} /> :
          page === 'scout' && dynasty ? <VisitHall g={g} changed={refresh} inspect={openRoster} home={done} /> : <>
        {practice ? <div className="threat practice-note">
          <span className="threat-label"><Icon name="target" size={16} />自由演武</span>
          <span>在中军大帐选择对手、调兵布阵。休整可完成特训，演武不写入正式战役。</span>
          <a className="sub" href="/">返回正式战役</a>
        </div> : <div className="threat">
          <span className="threat-label">
            <Icon name="flag" size={16} /> 北境急报
          </span>
          <span>
            {g.southStrength > 0 ? (
              <>
                {g.northLord}{g.south ? '主力南下，预计' : '主力抵境，'}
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
                : dynasty ? '边境安定' : '本卷终'}
          </b>
          {besieged && <>
            <button type="button" className="sub" onClick={() => { select(besieged.id); setPage('expedition') }}>迎战守新野</button>
            <small>围城期间休整每旬仅补 {g.restGrain} 军粮</small>
          </>}
        </div>}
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
            {g.result?.honors ? <ExpeditionRoster honors={g.result.honors} roster={g.roster} inspect={openRoster} /> :
              <RosterStrip g={g} inspect={openRoster} manage={() => openCamp('expedition')} />}
            <div className="dispatch">
              <button className="textbtn" onClick={() => setLogs(!logs)}>
                <Icon name="book" /> 战役纪事 <Icon name="next" size={12} />
              </button>
              <span>{g.log[0]}</span>
              {g.result?.stamped && g.result.statistics && <button className="sub" onClick={() => setPage('reward')}>上场复盘</button>}
              {rehearsal ? <button className="sub" onClick={() => restart()}><Icon name="target" />重开演武</button> :
                <a className="sub" href={REHEARSAL_CAMP_URL}><Icon name="target" />阵前演武</a>}
              {dynasty?.reservation && <ReservationWarning g={g} cost={Math.min(g.silver, g.budgetFor(0, 'xin').upkeep)} />}
              <button className="sub" onClick={() => {
                if (g.nextTournamentRound?.turn === g.turn && !window.confirm('本旬是演武赛期。休整后将缺席出局，继续休整吗？')) return
                if (g.advanceTurn()) refresh()
              }}>休整一旬 <Icon name="next" size={13} /></button>
            </div>
            {dynasty && <small className="dynasty-rest">休整可恢复体能、征兵补缺。被俘武将三旬后归队。</small>}
            {logs && (
              <ul className="log">
                {g.log.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            )}
          </>
        ) : <Recruitment g={g} refresh={refresh} manage={() => openRoster()} />}
        </>}
      </main>
    </div>
  )
}
