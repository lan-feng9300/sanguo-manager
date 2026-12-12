import type { Campaign } from '../core/campaign'
import { heroStars, type Hero } from '../core/model'
import { ARM_LABELS } from '../core/opponentIntel'
import { Stars } from './Art'
import { CampFace, CampName } from './CampFace'

export function TalentCard({ g, hero, tag }: { g: Campaign; hero: Hero; tag?: string }) {
  const unit = hero.army
  return <span className="talent-card" data-quality={heroStars(hero)}>
    <CampFace officer={hero} illustrated />
    {tag && <span className="talent-tag">{tag}</span>}
    <span className="talent-bio">
      <Stars h={hero} />
      <strong><CampName officer={hero} /></strong>
      <span>{hero.age} 岁 · {unit && unit.role !== 'strategist' ? ARM_LABELS[unit.arm] : '军师'}</span>
      <small>{g.fieldSpecialty(hero) ?? '谋略 ' + hero.attrs.谋略}</small>
    </span>
    <span className="talent-values">
      <span>能力 <b>{Number(hero.rating.toFixed(1))}</b></span>
      <span>潜力 <b>{hero.cap}</b></span>
    </span>
  </span>
}
