import { useEffect, useId, useRef, useState } from 'react'
import type { Campaign } from '../core/campaign'
import { heroStars, type Hero } from '../core/model'
import { ABILITIES, ABILITY_DETAILS, ABILITY_LABELS } from '../core/officerAbilities'
import { ARM_LABELS, type ScoutOfficer } from '../core/opponentIntel'
import { careerKey } from '../core/highlights'
import { battleOfficerId } from '../core/campFormation'
import { CareerHighlights } from './CareerHighlights'
import './opponentIntel.css'

type DossierOfficer = Pick<ScoutOfficer, 'id' | 'name' | 'stars' | 'arm' | 'abilities' | 'limits' | 'specialty'> & {
  side: 'friendly' | 'enemy'
  condition?: string
  ironWall?: number
}

export function friendlyDossierOfficer(campaign: Campaign, hero: Hero): DossierOfficer | undefined {
  if (!hero.army || hero.army.role === 'strategist') return
  const status = hero.captured ? '被俘' : hero.injured ? `重伤 ${hero.injured} 旬` : ''
  return {
    id: hero.id, name: hero.name, stars: heroStars(hero), arm: hero.army.arm, side: 'friendly',
    abilities: campaign.combatAbilities(hero), limits: campaign.combatPotential(hero), specialty: campaign.fieldSpecialty(hero)!,
    ironWall: campaign.ironWallStatus(hero)?.level ?? 0,
    condition: [hero.quality != null && `固定品质 · 能力 ${hero.rating.toFixed(1)} / 潜力 ${hero.cap}`, status, `体能 ${hero.stamina}%`, `所部 ${hero.army.troops.toLocaleString('zh-CN')} 人`].filter(Boolean).join(' · '),
  }
}

function radarPoint(axis: number, value: number) {
  const angle = axis * 2 * Math.PI / ABILITIES.length - Math.PI / 2
  const radius = 70 * value / 100
  return { x: 122 + radius * Math.cos(angle), y: 101 + radius * Math.sin(angle) }
}

function radarShape(valueFor: (axis: (typeof ABILITIES)[number]) => number) {
  return ABILITIES.map((axis, index) => {
    const { x, y } = radarPoint(index, valueFor(axis))
    return `${x},${y}`
  }).join(' ')
}

export function AbilityRadar({ officer, comparison, comparisonColor, potential }: {
  officer: DossierOfficer; comparison?: DossierOfficer; comparisonColor?: string; potential?: boolean
}) {
  return <svg viewBox="0 0 244 202" className="opponent-radar" role="img"
    aria-label={officer.name + (comparison ? '与' + comparison.name + '五维叠图' : '五维雷达') + '，使用 0 至 100 刻度'}>
    {[25, 50, 75, 100].map((tick) => <polygon key={tick} className="opponent-radar-grid" points={radarShape(() => tick)} />)}
    {ABILITIES.map((axis, index) => {
      const tip = radarPoint(index, 100), label = radarPoint(index, 129)
      return <g key={axis}><line className="opponent-radar-grid" x1="122" y1="101" x2={tip.x} y2={tip.y} />
        <text x={label.x} y={label.y} textAnchor="middle" dominantBaseline="middle">{ABILITY_LABELS[axis]}</text></g>
    })}
    {potential && <polygon className="officer-ceiling" points={radarShape(axis => officer.limits[axis])} />}
    <polygon className="opponent-radar-shape" data-force={officer.side} points={radarShape((axis) => officer.abilities[axis])} />
    {comparison && <polygon className="opponent-radar-shape opponent-radar-overlay" data-force={comparisonColor}
      points={radarShape((axis) => comparison.abilities[axis])} />}
  </svg>
}

export function fieldNote(officer: DossierOfficer, includeName = true) {
  const { arm, abilities } = officer
  const ranked = [...ABILITIES].sort((a, b) => abilities[b] - abilities[a])
  const strongest = ranked[0], weakest = ranked[ranked.length - 1]
  const strengths = `${ABILITY_LABELS[strongest]} ${abilities[strongest]} 最高，${ABILITY_LABELS[weakest]} ${abilities[weakest]} 最低`
  let effect: string
  if (arm === 'shield') {
    const level = officer.ironWall ?? (officer.stars >= 5 ? 1 : 0)
    effect = level ? `铁壁 ${level} 级，兵力低于半数时可短时减伤` : '尚未习得铁壁，仍可为弓手挡敌'
  } else if (officer.stars < 5) effect = ABILITY_DETAILS[strongest]
  else if (arm === 'spear') effect = '断喝击退并减速前方近敌'
  else if (arm === 'archer') effect = '每三轮齐射可触发百步穿杨，近敌贴阵会打乱射击'
  else if (arm === 'infantry') effect = '接战时可提振附近友军士气'
  else effect = '后营驰援到阵后可冲击近敌'
  return (includeName ? officer.name + ' · ' : '') + strengths + ' · ' + effect
}

const comparisonKey = ({ side, id }: DossierOfficer) => side + '/' + id

export function OfficerDossier({ officer, campaign, opponents = [], managed, close }: {
  officer: DossierOfficer; campaign: Campaign; opponents?: ScoutOfficer[]; managed: boolean; close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [compareId, setCompareId] = useState('')
  const allies = campaign.roster.flatMap((hero) => {
    if (officer.side === 'friendly' && hero.id === officer.id) return []
    const entry = friendlyDossierOfficer(campaign, hero)
    return entry ? [entry] : []
  })
  const enemies = opponents.map((enemy) => ({ ...enemy, side: 'enemy' as const }))
  const comparison = [...allies, ...enemies].find((candidate) => comparisonKey(candidate) === compareId)
  const comparisonColor = comparison?.side === officer.side ? 'ally' : comparison?.side
  useEffect(() => { dialog.current?.showModal() }, [])

  return <dialog className="opponent-dossier" ref={dialog} aria-labelledby={title} onClose={close}>
    <div className="opponent-dossier-header">
      <div><h2 id={title}>{officer.name} · 五维雷达</h2>
        <p>{officer.stars} 星 · {ARM_LABELS[officer.arm]} · {officer.specialty}{officer.condition && ' · ' + officer.condition}</p></div>
      <form method="dialog"><button type="submit">关闭</button></form>
    </div>
    {!managed && <p className="opponent-dossier-note">经典演武按兵种和星级计算战斗。五维供查看武将档案。</p>}
    <label className="opponent-friendly-select">叠图对照<select value={compareId}
      onChange={(event) => setCompareId(event.target.value)} aria-label={officer.side === 'enemy' ? '选择我将叠图' : '选择对照武将'}>
      <option value="">{officer.side === 'enemy' ? '选择我将' : '选择武将'}</option>
      <optgroup label="我方武将">{allies.map((hero) => <option key={hero.id} value={comparisonKey(hero)}>{hero.name}</option>)}</optgroup>
      {enemies.length > 0 && <optgroup label="守军将领">
        {enemies.map((enemy) => <option key={enemy.id} value={comparisonKey(enemy)}>{enemy.name}</option>)}
      </optgroup>}
    </select>{comparison && <span data-force={comparisonColor}>{ARM_LABELS[comparison.arm]} · {comparison.specialty}</span>}</label>
    <div className="opponent-dossier-body">
      <AbilityRadar officer={officer} comparison={comparison} comparisonColor={comparisonColor} />
      <table className="opponent-abilities">
        <thead><tr><th scope="col">当前 / 上限</th><th scope="col" data-force={officer.side}>{officer.name}</th>
          {comparison && <th scope="col" data-force={comparisonColor}>{comparison.name}</th>}</tr></thead>
        <tbody>{ABILITIES.map((axis) => <tr key={axis} title={ABILITY_DETAILS[axis]}>
          <th scope="row">{ABILITY_LABELS[axis]}</th><td data-force={officer.side}>{officer.abilities[axis]} / {officer.limits[axis]}</td>
          {comparison && <td data-force={comparisonColor}>{comparison.abilities[axis]} / {comparison.limits[axis]}</td>}
        </tr>)}</tbody>
      </table>
    </div>
    {managed && <div className="dossier-field-notes">
      <p data-force={officer.side}>{fieldNote(officer)}</p>
      {comparison && <p data-force={comparisonColor}>{fieldNote(comparison)}</p>}
    </div>}
    {officer.side === 'friendly' && !campaign.rehearsal &&
      <CareerHighlights dynasty={!!campaign.dynasty} owner={careerKey(battleOfficerId(officer.id), officer.name)} />}
  </dialog>
}
