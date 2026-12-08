import { useState, useCallback } from 'react'
import { Campaign } from '../core/campaign'
import { soundOn, unlock, playWarDrum } from '../audio/sfx'
import { MapPanel, Intel, RosterStrip } from './Atlas'
import { War } from './War'
import { Rewards } from './Rewards'
import { Recruitment, Barracks } from './Preparation'
import { Icon } from './Art'
type Page = 'map' | 'scout' | 'army' | 'war' | 'reward'
const tabs = [
  ['map', 'map', '天下沙盘'],
  ['scout', 'scroll', '求贤台'],
  ['army', 'army', '武将营'],
] as const
export function App() {
  const [g, setCampaign] = useState(() => new Campaign()),
    [page, setPage] = useState<Page>('map'),
    [id, select] = useState('wan'),
    [audio, setAudio] = useState(true),
    [logs, setLogs] = useState(false),
    [, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((v) => v + 1), []),
    locked = page === 'war' || page === 'reward',
    c = g.cities.find((v) => v.id === id)!
  const done = useCallback(() => setPage('map'), [])
  const restart = () => {
    setCampaign(new Campaign(g.rng.int(2 ** 31)))
    select('wan')
    setPage('map')
    setLogs(false)
  }
  return (
    <div
      className="app"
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
                disabled={locked}
                key={key}
                className={
                  page === key || (key === 'map' && locked) ? 'active' : ''
                }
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
                  : page === 'army'
                    ? '武将列传'
                    : page === 'war'
                      ? '两军对垒'
                      : '战役纪事'}
            </h1>
          </div>
          <div className="turn">
            <Icon name="sun" size={21} />
            <div>
              <small>
                春 ·{' '}
                {['', '正月上旬', '正月中旬', '正月下旬', '二月上旬'][g.turn]}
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
        </div>
        {page === 'map' ? (
          <>
            <div className="atlas-grid">
              <MapPanel g={g} city={c} select={select} />
              <Intel
                g={g}
                c={c}
                manage={() => setPage('army')}
                start={() => {
                  if (g.start(id)) {
                    playWarDrum()
                    setPage('war')
                  }
                }}
              />
            </div>
            <RosterStrip g={g} manage={() => setPage('army')} />
            <div className="dispatch">
              <button className="textbtn" onClick={() => setLogs(!logs)}>
                <Icon name="book" /> 战役纪事 <Icon name="next" size={12} />
              </button>
              <span>{g.log[0]}</span>
              {g.south ? (
                <button
                  className="sub"
                  onClick={() => {
                    g.advanceTurn()
                    refresh()
                  }}
                >
                  休整一旬 <Icon name="next" size={13} />
                </button>
              ) : (
                <button className="gold" onClick={restart}>
                  重开战役 <Icon name="repeat" size={15} />
                </button>
              )}
            </div>
            {logs && (
              <ul className="log">
                {g.log.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            )}
          </>
        ) : page === 'scout' ? (
          <Recruitment g={g} refresh={refresh} manage={() => setPage('army')} />
        ) : page === 'army' ? (
          <Barracks g={g} refresh={refresh} back={done} />
        ) : page === 'war' ? (
          <War
            b={g.battle!}
            done={() => {
              g.settle()
              setPage('reward')
            }}
          />
        ) : (
          <Rewards g={g} done={done} changed={refresh} />
        )}
      </main>
    </div>
  )
}
