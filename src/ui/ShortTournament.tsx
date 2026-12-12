import type { Campaign } from '../core/campaign'
import { defenderDoctrine } from '../core/rehearsalOpponents'
import { TOURNAMENT_FINISH, tournamentSchedule } from '../core/shortTournament'
import { Icon } from './Art'
import { FinanceReport } from './Budget'

export function ShortTournament({ campaign, changed, openCamp }: {
  campaign: Campaign; changed: () => void; openCamp: () => void
}) {
  const cup = campaign.tournament
  const next = campaign.nextTournamentRound
  const due = next?.turn === campaign.turn
  const schedule = tournamentSchedule(cup?.enrolled ?? campaign.turn, campaign.northLord)
  return <section className="panel short-cup" aria-label="荆襄短届演武">
    <div className="panelhead"><h2><Icon name="flag" size={17} />荆襄短届演武</h2>
      <small>{cup?.finish ? `${TOURNAMENT_FINISH[cup.finish]} · 已领 ${cup.silverAwarded} 银` : cup ? `第 ${campaign.turn} 旬 · 已报名` : '本战役可报名一届'}</small>
    </div>
    {campaign.dynasty && campaign.result?.tournamentRound !== undefined && campaign.result.stamped &&
      campaign.result.finance && <FinanceReport finance={campaign.result.finance} tournament />}
    <ol>{schedule.map(({ name, turn, city }, index) => {
      const result = cup?.results[index]
      return <li key={name} aria-current={next?.city.id === city.id ? 'step' : undefined}>
        <small>{name} · 第 {turn} 旬</small><strong>{city.commander}</strong>
        <span>{result === 'win' ? '胜' : result === 'loss' ? '负' : result === 'missed' ? '缺席' :
          cup?.finish ? '未晋级' : defenderDoctrine(city.commander)?.hint.split('。')[0]}</span>
      </li>
    })}</ol>
    {(!cup || next) && <div className="short-cup-actions">
      {cup ? <button className={due ? 'gold' : 'sub'} onClick={openCamp}>{due ? '进入演武大帐' : '前往演武整备'}</button> :
        <button className="gold" disabled={!campaign.canEnterTournament} onClick={() => { if (campaign.enterTournament()) changed() }}>报名短届演武</button>}
      <small>{due ? '本旬须出战。休整或打其他战役会错过本轮。' : '沿用当前军粮、兵力和伤病。轮间一旬整备，错过赛期即出局。'}
        {' 演武被俘的己将赛后送还，重伤缺阵三旬，兵损照常。伤愈休整时可从新野重编。'}</small>
    </div>}
  </section>
}
