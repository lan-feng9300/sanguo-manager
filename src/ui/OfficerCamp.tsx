import { useLayoutEffect, useRef, useState } from 'react'
import { battleOfficerId, campAssignments, type CampSlot } from '../core/campFormation'
import { fitForCamp, type Campaign } from '../core/campaign'
import { careerKey } from '../core/highlights'
import { heroStars, type Hero } from '../core/model'
import { ABILITIES, ABILITY_DETAILS, ABILITY_LABELS, BEHAVIOR_LABELS } from '../core/officerAbilities'
import { ARM_LABELS } from '../core/opponentIntel'
import { signatureName } from '../core/threeLaneBattle'
import { Icon } from './Art'
import { CampFace } from './CampFace'
import { CareerHighlights } from './CareerHighlights'
import { campDutyText } from './Expedition'
import { AbilityRadar, fieldNote, friendlyDossierOfficer, OfficerDossier } from './OfficerDossier'
import './officerCamp.css'

const filters = ['全部', '首发', '后备', '休整', '伤俘', '军师'] as const
const sorts = ['阵容顺序', '品质最高', '能力最高', '评级最高', '潜力最高', '体能最高', '年龄最小', '出场最多'] as const
const armLabel = (h: Hero) => !h.army ? '未编' : h.army.role === 'strategist' ? '军师' : ARM_LABELS[h.army.arm]
function status(h: Hero, slot: CampSlot | undefined, turn: number) {
  if (h.captured) return '被俘'
  if (h.injured) return '伤停 ' + h.injured + ' 旬'
  if (campDutyText(h, turn)) return '留营'
  if (!fitForCamp(h, turn)) return '缺兵'
  return slot?.kind === 'starters' ? '首发' : slot?.kind === 'reserves' ? '后备' : slot ? '军师' : '休整'
}

function signature(g: Campaign, h: Hero) {
  const unit = h.army
  if (!unit || unit.role === 'strategist') return
  if (unit.arm === 'shield') {
    const wall = g.ironWallStatus(h)
    return wall?.level ? '铁壁死守 · ' + wall.level + ' 级' : '铁壁待习'
  }
  if (heroStars(h) < 5) return h.quality == null ? '未达五星' : '品质不足五星'
  const id = unit.identity ?? battleOfficerId(h.id)
  const skill = unit.role === 'support' ? 'roar' : unit.role === 'adc' ? 'volley' :
    unit.role === 'assassin' ? 'pierce' : id === 'guan-yu' ? 'glaive' : 'command'
  return signatureName(skill, id)
}

function RecordBook({ hero, practice }: { hero: Hero; practice: boolean }) {
  const record = hero.career
  return <section className="officer-record">
    <h3><Icon name="bars" size={16} />{practice ? '演武战绩' : '本档战绩'}
      <small>按战后论功评分统计</small></h3>
    <dl>
      <div><dt>出场</dt><dd>{record?.appearances ?? 0}</dd></div>
      <div><dt>胜率</dt><dd>{record ? Math.round(100 * record.wins / record.appearances) + '%' : '—'}</dd></div>
      <div><dt>场均评分</dt><dd>{record ? (record.scoreTenths / 10 / record.appearances).toFixed(1) : '—'}</dd></div>
      <div title="仅计本人直接击溃的敌军，不计战后撤退"><dt>直接击溃</dt><dd>{record?.routs ?? 0}</dd></div>
      <div><dt>夺旗</dt><dd>{record?.flags ?? 0}</dd></div>
      <div><dt>首功</dt><dd>{record?.mvp ?? 0}</dd></div>
    </dl>
    {record && <p>最近出场 · {record.last.city} {record.last.won ? '胜' : '负'} · {record.last.score.toFixed(1)} 分　{record.last.comment}</p>}
  </section>
}

function Profile({ g, hero, duty, go }: {
  g: Campaign; hero: Hero; duty: string; go: (page: 'expedition' | 'training', id: string) => void
}) {
  const [compare, setCompare] = useState(false)
  const data = friendlyDossierOfficer(g, hero)
  const behavior = g.fieldBehavior(hero)
  const unit = hero.army
  const course = g.campAssignments.find(entry => entry.officerId === hero.id)
  const grade = heroStars(hero)
  const ready = fitForCamp(hero, g.turn)
  return <article className="panel officer-file" aria-label={hero.name + '的武将档案'}>
    <header>
      <CampFace officer={hero} />
      <div className="officer-title">
        <h2>{hero.name} <span aria-label={grade + ' 星'}>{hero.quality != null && '固定品质 '}{'★'.repeat(grade)}</span></h2>
        <p>{hero.age} 岁 · {armLabel(hero)}{behavior && ' · ' + BEHAVIOR_LABELS[behavior]} · {duty}</p>
        {hero.captured && hero.captiveUntil && <p>第 {hero.captiveUntil} 旬归队，休整可征兵补缺。</p>}
        <p>{hero.quality != null ? '能力' : '评级'} <b>{hero.rating.toFixed(1)}</b>　潜力 <b>{hero.cap}</b>　体能 <b>{hero.stamina}%</b>
          {unit && unit.role !== 'strategist' && <>　所部 <b>{unit.troops.toLocaleString('zh-CN')}</b> 人</>}</p>
        {course && <p>{course.kind === 'training' ? ABILITY_LABELS[course.ability] + '特训' : '康复'} · 第 {course.dueTurn} 旬结课</p>}
      </div>
      <div className="officer-actions">
        {(!g.rehearsal || g.freePractice) && <button type="button" className="sub" onClick={() => go('training', hero.id)}><Icon name="book" size={16} />{course ? '查看课程' : '安排训练'}</button>}
        <button type="button" className="gold" onClick={() => go('expedition', hero.id)}><Icon name="flag" size={16} />{ready ? '前往布阵' : '查看阵容'}</button>
      </div>
    </header>
    {data ? <>
      <section className="officer-abilities">
        <div className="officer-chart"><AbilityRadar officer={data} potential />
          <small><i />当前能力　<i />个人上限</small>
        </div>
        <div className="officer-values">
          <h3>{data.specialty}<button type="button" onClick={() => setCompare(true)}>叠图对照 <Icon name="next" size={12} /></button></h3>
          {ABILITIES.map(key => <div key={key} title={ABILITY_DETAILS[key]}>
            <span>{ABILITY_LABELS[key]}</span>
            <div className="officer-track"><i style={{ width: data.limits[key] + '%' }} /><b style={{ width: data.abilities[key] + '%' }} /></div>
            <span><b>{data.abilities[key]}</b> / {data.limits[key]}</span>
          </div>)}
        </div>
      </section>
      <p className="officer-talent"><b>{signature(g, hero)}</b>{fieldNote(data, false)}</p>
      {compare && <OfficerDossier officer={data} campaign={g} managed close={() => setCompare(false)} />}
    </> : unit?.role === 'strategist' && <section className="officer-strategy">
      <h3><Icon name="scroll" />军师 · 场外施计</h3>
      <p>谋略 <b>{hero.attrs.谋略}</b>　开局计谋 <b>{Math.round(55 + hero.attrs.谋略 * 0.28)}</b></p>
      <p>火墙可封锁敌军行进路线，迷雾可降低敌方射击精度与冲锋威力。</p>
    </section>}
    <RecordBook hero={hero} practice={g.rehearsal} />
    {g.rehearsal ? <small className="officer-film-note">自由演武不录入集锦。</small> :
      <CareerHighlights dynasty={!!g.dynasty} owner={careerKey(battleOfficerId(hero.id), hero.name)} />}
  </article>
}

export function OfficerCamp({ g, selected, select, go }: {
  g: Campaign; selected?: string; select: (id: string) => void; go: (page: 'training' | 'expedition', id: string) => void
}) {
  const [filter, setFilter] = useState<typeof filters[number]>('全部')
  const [order, setOrder] = useState<typeof sorts[number]>('阵容顺序')
  const [query, setQuery] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const slots = campAssignments(g.formation)
  const ranks = new Map(Array.from(slots.keys(), (id, i) => [id, i]))
  const role = (hero: Hero) => slots.get(battleOfficerId(hero.id))
  const roster = g.roster.filter(h => h.army)
  const fixed = roster.some(h => h.quality != null)
  const rank = (h: Hero) => {
    switch (order) {
      case '品质最高': return -heroStars(h)
      case '能力最高':
      case '评级最高': return -h.rating
      case '潜力最高': return -h.cap
      case '年龄最小': return h.age
      case '体能最高': return -h.stamina
      case '出场最多': return -(h.career?.appearances ?? 0)
      default: return ranks.get(battleOfficerId(h.id)) ?? slots.size
    }
  }
  const members = roster.filter(h => {
    if (!h.name.includes(query.trim())) return false
    const slot = role(h)
    switch (filter) {
      case '首发': return slot?.kind === 'starters'
      case '后备': return slot?.kind === 'reserves'
      case '休整': return !slot || !fitForCamp(h, g.turn)
      case '伤俘': return h.injured || h.captured
      case '军师': return h.army?.role === 'strategist'
      default: return true
    }
  }).sort((a, b) => rank(a) - rank(b))
  const current = members.find(h => h.id === selected) ?? members[0]
  useLayoutEffect(() => {
    const container = list.current
    const active = container?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (container && active) {
      const top = active.getBoundingClientRect().top - container.getBoundingClientRect().top
      if (top < 0 || top + active.offsetHeight > container.clientHeight) container.scrollTop += top
    }
  }, [current, order, filter, query])
  return <div className="officer-camp">
    <section className="panel officer-list" aria-label="武将名册">
      <header><h2>名册 <small>在册 {roster.length} · 可出战 {roster.filter(h => fitForCamp(h, g.turn)).length}</small></h2>
        <select aria-label="武将排序" value={order} onChange={e => setOrder(e.target.value as typeof order)}>
          {sorts.filter(item => fixed ? item !== '评级最高' : item !== '品质最高' && item !== '能力最高').map(item => <option key={item}>{item}</option>)}
        </select>
      </header>
      <div className="officer-filters" role="group" aria-label="筛选武将">
        {filters.map(item => <button type="button" key={item} aria-pressed={filter === item}
          onClick={() => setFilter(item)}>{item}</button>)}
      </div>
      <input type="search" aria-label="搜索武将" placeholder="搜索武将姓名" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="officer-scroll" ref={list}>
        {members.map(h => <button type="button" key={h.id} aria-label={'名册 ' + h.name} aria-pressed={h === current}
          onClick={() => select(h.id)}>
          <CampFace officer={h} />
          <span><strong>{h.name}</strong><small>{armLabel(h)} · 体能 {h.stamina}%</small></span>
          <b>★{heroStars(h)}{h.quality != null && <small>能力 {h.rating.toFixed(1)}</small>}</b><span data-ready={fitForCamp(h, g.turn)}>{status(h, role(h), g.turn)}</span>
        </button>)}
        {!members.length && <p>没有符合条件的武将</p>}
      </div>
    </section>
    {current ? <Profile key={current.id} hero={current} g={g} duty={status(current, role(current), g.turn)} go={go} />
      : <div className="panel officer-empty"><Icon name="army" size={36} /><p>当前筛选下暂无武将</p>
        <button className="sub" onClick={() => { setFilter('全部'); setQuery('') }}>查看全部</button></div>}
  </div>
}
