import * as T from 'three'
import {
  BATTLE_STEP, LANES, LANE_INFO, THREE_LANE_RULES, ThreeLaneBattle, campGate, canRaid, holdsLine, laneAt, raidEntrance, signatureName,
  type BattleEvent, type BattleSpeed, type EdgeLane, type Lane, type Point, type Side, type SignatureKind, type Spell, type Squad, type Stance,
} from '../core/threeLaneBattle'
import { BattleAudio } from '../audio/battleAudio'
import { unlock } from '../audio/sfx'
import { ArmyRenderer } from './armyRenderer'
import { laneProgress, gatePressure } from './campSignals'
import { BattleEffects } from './battleEffects'
import { FieldTactics } from './fieldTactics'
import { Stage } from './stage'
import { OpeningRoutes } from './openingRoutes'
import { groundHeight } from './terrain'
import type { ArmyAssets } from './unitAssets'

export type Command = { kind: 'reserve'; seat: number; unitId: string } | { kind: 'spell'; spell: Spell }
type Drop = { at: Point; lane: Lane; unitId?: string; secret?: EdgeLane }
type Drag = { pointerId: number; x: number; y: number; moved: boolean }
type ScreenPoint = { x: number; y: number }
type PlateBox = ScreenPoint & { width: number; height: number }
const overlaps = (a: PlateBox, b: PlateBox) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
// Search in increasing distance from the formation before using a screen-wide fallback.
const nearbyOffsets = Array.from({ length: 29 * 21 }, (_, i) => ({
  x: (i % 29 - 14) * 12, y: (Math.floor(i / 29) - 10) * 10,
})).sort((a, b) => (a.x ** 2 + (a.y * 1.1) ** 2) - (b.x ** 2 + (b.y * 1.1) ** 2) || b.x - a.x)
export type SkillCall = { key: number; unitId: string; name: string; side: Side; skill: SignatureKind; title: string; starts: number }
const FIELD = THREE_LANE_RULES.field
const sameCommand = (a: Command | null, b: Command) =>
  a?.kind === 'reserve' && b.kind === 'reserve' ? a.seat === b.seat && a.unitId === b.unitId :
    a?.kind === 'spell' && b.kind === 'spell' && a.spell === b.spell

export class BattleController {
  game: ThreeLaneBattle
  started: boolean
  speed: BattleSpeed = 1
  selected: Command | null = null
  targetId: string | null = null
  reserveDrop?: Drop
  hint = ''
  calls: SkillCall[] = []
  eye?: SkillCall
  stamp?: { key: number; names: string[]; until: number }
  openingRemaining = 0
  private openingAt?: number
  private readonly routeArt?: OpeningRoutes
  private cueId = 0
  readonly effects: BattleEffects
  fieldTactics?: FieldTactics
  private army: ArmyRenderer
  private readonly abort = new AbortController()
  private readonly projected = new T.Vector3()
  private readonly audio = new BattleAudio()
  private readonly plateOffsets = new Map<string, ScreenPoint>()
  private readonly deck: Element | null
  private readonly playtest = new URLSearchParams(window.location.search).get('playtest') === '1'
  private frame = 0
  private previous = 0
  private nextUI = 0
  private carry = 0
  private visualTime = 0
  private hintUntil = 0
  private drag?: Drag
  private pointer?: { x: number; y: number }
  private hoveredBadge?: string
  private hoverGround?: Point
  private initialGap?: { width: number; height: number; left: number; right: number; fraction: number }

  constructor(
    readonly stage: Stage,
    private assets: ArmyAssets,
    private changed: () => void,
    private plates: Map<string, HTMLDivElement>,
    private terrainLabels: Map<Lane, HTMLButtonElement>,
    initialBattle?: ThreeLaneBattle,
    autoOpening = false,
    private raidEntrances?: Map<EdgeLane, HTMLButtonElement>,
    private createBattle = () => new ThreeLaneBattle(),
  ) {
    this.game = initialBattle ?? this.createBattle()
    this.started = !initialBattle
    this.army = new ArmyRenderer(stage, this.game, assets)
    this.effects = new BattleEffects(stage)
    if (this.game.managed) this.fieldTactics = new FieldTactics(stage)
    if (initialBattle && autoOpening) {
      this.openingRemaining = THREE_LANE_RULES.opening.preview
      this.routeArt = new OpeningRoutes(stage, initialBattle.openingRoutes)
    }
    this.deck = stage.host.parentElement?.querySelector('.b3-deck') ?? null
    this.audio.start()
    const options = { signal: this.abort.signal }
    window.addEventListener('pointermove', this.move, options)
    window.addEventListener('pointerup', this.up, options)
    window.addEventListener('pointercancel', this.cancelPointer, options)
    window.addEventListener('blur', this.cancel, options)
    window.addEventListener('keydown', this.key, options)
    if (this.playtest) {
      window.addEventListener('sanguo:project', (event) => {
        const { detail } = event as CustomEvent<{ at: Point; screen?: ScreenPoint }>
        detail.screen = this.project(detail.at)
      }, options)
    }
    this.frame = requestAnimationFrame(this.loop)
  }

  wake = () => {
    unlock()
    if (!this.game.winner) this.audio.start()
  }

  start() {
    if (this.started) return
    this.started = true
    this.previous = this.carry = 0
    this.changed()
  }

  setSpeed(speed: BattleSpeed) {
    this.speed = speed
    this.changed()
  }

  setOrder(lane: Lane, order: Stance) {
    this.game.setOrder(lane, order)
    this.changed()
  }

  assignRear(unit: string, ally: string) {
    const sent = this.game.assignRear(unit, ally)
    this.changed()
    return sent
  }

  transfer(unit: string, lane: Lane) {
    const sent = this.game.transfer(unit, lane)
    this.changed()
    return sent
  }

  toggleFatigue() {
    this.game.fatigueTest = !this.game.fatigueTest
    this.changed()
  }

  fillStrategy() {
    this.game.strategy = 100
    this.changed()
  }

  reset() {
    this.effects.reset()
    this.army.dispose()
    this.game = this.createBattle()
    this.fieldTactics?.dispose()
    this.fieldTactics = this.game.managed ? new FieldTactics(this.stage) : undefined
    this.started = true
    this.army = new ArmyRenderer(this.stage, this.game, this.assets)
    this.speed = 1
    this.carry = 0
    this.previous = 0
    this.visualTime = 0
    this.plateOffsets.clear()
    this.initialGap = undefined
    this.calls = []
    this.eye = undefined
    this.stamp = undefined
    this.audio.reset()
    this.audio.start()
    this.cancel()
  }

  private available(command: Command) {
    if (!this.started) return false
    if (command.kind === 'spell') return this.game.canCast(command.spell)
    if (!this.game.takingOrders) return false
    const s = this.game.reserveInSeat(command.seat)
    return s?.id === command.unitId && s.state === 'reserve' && s.stamina === 100
  }

  begin(event: PointerEvent, command: Command) {
    if (event.button !== 0 || this.drag || !this.available(command)) return
    this.drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
    this.selected = command
    this.pointer = undefined
    this.pointTo(undefined)
  }

  toggle(command: Command) {
    if (!this.available(command)) return
    if (sameCommand(this.selected, command)) this.cancel()
    else {
      this.selected = command
      this.pointTo(undefined)
    }
  }

  withdraw(id: string) {
    if (!this.game.withdraw(id)) return
    if (this.selected) this.cancel()
    this.notify('已鸣金，将领率余部撤回木栅大营')
  }

  castOnUnit(unit: Squad) {
    if (this.selected?.kind !== 'spell') return false
    this.commit({ at: unit, lane: unit.lane })
    return true
  }

  settleLane(lane: Lane) {
    if (this.selected?.kind !== 'reserve') return
    this.commit({ at: { x: 0, z: LANE_INFO[lane].z }, lane })
  }

  focusReserveTarget(lane?: Lane, unitId?: string, secret?: EdgeLane) {
    if (this.selected?.kind !== 'reserve' || this.drag) return
    this.pointer = undefined
    this.pointTo(lane ? { lane, unitId, secret, at: { x: 0, z: LANE_INFO[lane].z } } : undefined)
  }

  settleUnit(unit: Squad) {
    if (this.selected?.kind !== 'reserve') return false
    this.commit({ at: unit, lane: unit.lane, unitId: unit.id })
    return true
  }

  get canChooseRaid() {
    if (this.selected?.kind !== 'reserve') return false
    const unit = this.game.reserveInSeat(this.selected.seat)
    return !!unit && canRaid(unit)
  }

  settleRaid(lane: EdgeLane) {
    if (this.canChooseRaid) this.commit({ at: raidEntrance(lane), lane, secret: lane })
  }

  private resolvePoint(x: number, y: number, dragging = false): Drop | undefined {
    const element = document.elementFromPoint(x, y)
    if (!element || element.closest('[data-battle-hud]')) return
    if (!dragging && element.closest('.b3-recall')) return
    if (this.selected?.kind === 'spell' && element.closest('.b3-unit-badge')) {
      const unit = this.game.unit(element.closest<HTMLElement>('[data-unit]')?.dataset.unit)
      if (unit) return { at: unit, lane: unit.lane }
    }
    if (this.selected?.kind === 'reserve') {
      const secret = element.closest<HTMLElement>('[data-raid-entrance]')?.dataset.raidEntrance as EdgeLane | undefined
      if (secret && this.canChooseRaid) return { at: raidEntrance(secret), lane: secret, secret }
      const id = element.closest<HTMLElement>('[data-frontline]')?.dataset.frontline
      const unit = this.game.unit(id)
      if (unit?.side === 'shu' && (holdsLine(unit) || unit.state === 'raiding')) return { at: unit, lane: unit.lane, unitId: unit.id }
      const lane = element.closest<HTMLElement>('[data-terrain-lane]')?.dataset.terrainLane as Lane | undefined
      if (lane) return { at: { x: 0, z: LANE_INFO[lane].z }, lane }
    }
    const at = this.stage.ground(x, y)
    if (!at || at.x < FIELD.minX || at.x > FIELD.maxX || Math.abs(at.z) > FIELD.halfDepth) return
    if (this.canChooseRaid) {
      for (const edge of ['top', 'bot'] as const) {
        const entry = raidEntrance(edge)
        if (Math.hypot(at.x - entry.x, at.z - entry.z) < 1.45) return { at: entry, lane: edge, secret: edge }
      }
    }
    const lane = laneAt(at.z)
    const unitId = this.selected?.kind === 'reserve'
      ? this.game.squads.find((s) => s.side === 'shu' && holdsLine(s) && s.lane === lane &&
          Math.hypot(s.x - at.x, s.z - at.z) <= 0.85)?.id
      : undefined
    return { at, lane, unitId }
  }

  private pointTo(drop: Drop | undefined) {
    const command = this.selected
    let hint = '', targetId: string | null = null
    if (command?.kind === 'spell') {
      this.effects.aim(undefined, command.spell, drop?.at)
      const name = command.spell === 'fire' ? '火墙' : '迷雾'
      hint = drop ? name + (this.drag?.moved ? ' · 松手施放' : ' · 点击此处施放') : name + '已选中 · 点击地面或将牌施放'
    } else if (command?.kind === 'reserve') {
      this.reserveDrop = drop
      const plan = drop && this.game.reliefPlan(command.seat, drop.lane, drop.unitId, drop.secret)
      this.effects.aim(drop?.lane, undefined, undefined, plan?.ok ? plan.outgoing : undefined)
      targetId = plan?.ok ? plan.outgoing?.id ?? null : null
      hint = !drop ? (this.canChooseRaid ? '拖至战线、将牌或边缘密道入口' : '拖至战线驰援，或拖至将牌接替') :
        plan?.ok ? (plan.outgoing ? '接替' + plan.outgoing.name + ' · ' : '') + (drop.secret ? LANE_INFO[drop.lane].label + '密道奇袭' : '驰援' + LANE_INFO[drop.lane].label) :
          '等待前线名额释放'
    }
    if (hint !== this.hint || targetId !== this.targetId) {
      this.hint = hint
      this.targetId = targetId
      this.changed()
    }
  }

  private move = (event: PointerEvent) => {
    if (!this.selected) {
      const target = event.target instanceof Element ? event.target : null
      this.hoverGround = this.started && this.game.takingOrders && target?.closest('.b3-world')
        ? this.stage.ground(event.clientX, event.clientY) : undefined
      this.updateHover()
      return
    }
    if (this.drag && this.drag.pointerId !== event.pointerId) return
    if (this.drag && !this.drag.moved) {
      this.drag.moved = Math.hypot(event.clientX - this.drag.x, event.clientY - this.drag.y) > 5
      if (!this.drag.moved) return
    }
    this.pointer = { x: event.clientX, y: event.clientY }
    this.pointTo(this.resolvePoint(event.clientX, event.clientY, !!this.drag?.moved))
  }

  private up = (event: PointerEvent) => {
    if (!this.selected || event.button !== 0 || (this.drag && this.drag.pointerId !== event.pointerId)) return
    if (this.drag) {
      const moved = this.drag.moved || Math.hypot(event.clientX - this.drag.x, event.clientY - this.drag.y) > 5
      this.drag = undefined
      if (!moved) return
      const drop = this.resolvePoint(event.clientX, event.clientY, true)
      if (drop) this.commit(drop)
      else this.cancel()
      return
    }
    // Buttons handle a tap or keyboard activation themselves. An actual drag commits above.
    if (event.target instanceof Element && event.target.closest('.b3-unit-badge, [data-terrain-lane], [data-raid-entrance]')) return
    const drop = this.resolvePoint(event.clientX, event.clientY)
    if (drop) this.commit(drop)
    else if (this.selected.kind === 'spell' && event.target instanceof Element && event.target.closest('.b3-world')) {
      this.pointer = undefined
      this.notify('落点超出战场，请点三路地面或将牌')
    }
  }

  private commit(drop: Drop) {
    const command = this.selected
    if (!command) return
    if (command.kind === 'spell') {
      const cast = this.game.cast(command.spell, drop.at)
      this.cancel()
      this.notify(cast ? (command.spell === 'fire' ? '火墙已布下，1.2 秒后起火' : '迷雾已布下，1 秒后起雾') : '此处无法布阵，或计谋值不足')
      return
    }
    if (!this.available(command)) {
      this.cancel()
      return
    }
    const plan = this.game.deployReserve(command.seat, drop.lane, drop.unitId, drop.secret)
    this.cancel()
    if (!plan.ok) this.notify(plan.reason === 'capacity' ? '前线五队正在交接，请稍后增援' : '换防目标已离阵，请重新下令')
  }

  private cancelPointer = (e: PointerEvent) => {
    if (this.drag?.pointerId === e.pointerId) this.cancel()
  }

  private key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.cancel()
  }

  private cancel = () => {
    this.hoverGround = undefined
    this.updateHover()
    this.selected = this.targetId = null
    this.reserveDrop = undefined
    this.drag = this.pointer = undefined
    this.hint = ''
    this.effects.clearAim()
    this.changed()
  }

  private notify(hint: string) {
    this.hint = hint
    this.hintUntil = performance.now() + 2400
    this.changed()
  }

  private updateHover() {
    const at = this.hoverGround
    const hover = at && this.game.squads.find((s) => s.side === 'shu' && s.stars <= 4 && holdsLine(s) &&
      Math.abs(s.x - at.x) < 1.6 && Math.abs(s.z - at.z) < 1.6)?.id
    if (this.hoveredBadge === hover) return
    if (this.hoveredBadge) this.plates.get(this.hoveredBadge)?.removeAttribute('data-field-hover')
    if (hover) this.plates.get(hover)?.setAttribute('data-field-hover', '')
    this.hoveredBadge = hover
  }

  private positionPlates() {
    const { host, camera } = this.stage
    const { clientWidth: w, clientHeight: h } = host
    const occupied: PlateBox[] = []
    const view = host.getBoundingClientRect()
    for (const hud of host.parentElement!.querySelectorAll<HTMLElement>('.b3-score, .b3-reserve-estimate, .b3-transfer, .b3-reports, .b3-hint')) {
      const rect = hud.getBoundingClientRect()
      if (rect.height) occupied.push({ x: rect.left - view.left - 4, y: rect.top - view.top - 4, width: rect.width + 8, height: rect.height + 8 })
    }
    const placeLabel = (label: HTMLElement | undefined, at: Point) => {
      if (!label) return
      const screen = this.project(at)
      const x = Math.round(screen.x - view.left), y = Math.round(screen.y - view.top)
      const width = label.offsetWidth, height = label.offsetHeight
      label.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%)'
      occupied.push({ x: x - width / 2 - 3, y: y - height / 2 - 2, width: width + 6, height: height + 4 })
    }
    for (const lane of LANES) placeLabel(this.terrainLabels.get(lane), {
      x: -FIELD.gateX - 0.9, z: LANE_INFO[lane].z + (lane === 'mid' ? 3.6 : lane === 'bot' ? -.25 : 1.25),
    })
    for (const [edge, label] of this.raidEntrances ?? []) placeLabel(label, raidEntrance(edge))
    const onApproach = this.game.elapsed < THREE_LANE_RULES.opening.approachSeconds
    const keepClear = (center: Point, base: number, halfWidth: number, halfDepth: number, height: number) => {
      let left = w, right = 0, near = 0, far = h
      for (const x of [-halfWidth, halfWidth]) for (const z of [-halfDepth, halfDepth]) for (const y of [0, height]) {
        this.projected.set(center.x + x, base + y, center.z + z).project(camera)
        const px = (this.projected.x * 0.5 + 0.5) * w, py = (0.5 - this.projected.y * 0.5) * h
        left = Math.min(left, px); right = Math.max(right, px)
        near = Math.max(near, py); far = Math.min(far, py)
      }
      occupied.push({ x: left, y: far, width: right - left, height: near - far })
    }
    for (const side of ['shu', 'wei'] as const) {
      const gate = campGate(side)
      keepClear(gate, groundHeight(gate.x, gate.z), .8, 1.5, 2.8)
      const flag = this.stage.mainStandards.get(side)
      if (flag && this.game.decision?.objective?.kind === 'flag' && this.game.decision.winner !== side) {
        keepClear(flag, flag.y, 1, .38, 2.12)
      }
    }
    for (const s of this.game.squads) {
      const center = this.army.center(s.id)
      if (center && s.stars >= 7) keepClear(center, center.y, 1.36, 1.18, 2.24)
      else if (center && onApproach) keepClear(center, center.y, 1.48, 1.3, 1.04)
    }
    for (const [id, mark] of this.fieldTactics?.units ?? []) {
      if (mark !== 'target' && mark !== 'pressured' && mark !== 'collapsed') continue
      const center = this.army.center(id)
      if (center) keepClear(center, center.y, 2.4, 2.1, 1.2)
    }
    const bottom = this.deck ? this.deck.getBoundingClientRect().top - host.getBoundingClientRect().top - 7 : h - 7
    const top = Math.min(106, h * 0.19)
    const plates = []
    const labels: { node: HTMLElement; center: number; bottom: number; owner: PlateBox }[] = []
    for (const [id, element] of this.plates) {
      const s = this.game.unit(id)
      const center = this.army.center(id)
      const anchor = element.firstElementChild as HTMLElement | null
      if (!s || !center || !anchor) {
        element.style.visibility = 'hidden'
        this.plateOffsets.delete(id)
        continue
      }
      const dx = (s.side === 'shu' ? -1 : 1) * (onApproach ? -0.65 : 1.2)
      const lift = onApproach ? 1.2 : s.stars >= 7 ? 2.35 : s.stars >= 5 ? 1.75 : 1.3
      this.projected.set(center.x + dx, center.y + lift, center.z - 0.18).project(camera)
      const x = (this.projected.x * 0.5 + 0.5) * w
      const y = (0.5 - this.projected.y * 0.5) * h
      this.projected.set(center.x, center.y + 0.82, center.z).project(camera)
      const pinX = (this.projected.x * 0.5 + 0.5) * w, pinY = (0.5 - this.projected.y * 0.5) * h
      const recall = anchor.querySelector<HTMLElement>('.b3-recall')
      const width = anchor.offsetWidth, height = anchor.offsetHeight
      const recallRise = Math.max(0, ((recall?.offsetHeight ?? 0) - height) / 2)
      const danger = element.matches('.b3-unit-danger')
      const focused = element.matches('.b3-unit-open, [data-field-hover], :hover, :focus-within')
      const mark = this.fieldTactics?.units.get(id)
      const contactTarget = mark === 'target' || mark === 'pressured' || mark === 'collapsed'
      const priority = Number(danger) * 8 + Number(focused) * 5 + Number(contactTarget) * 3 + Number(s.stars === 7) * 2 + Number(!!recall)
      plates.push({ id, element, dx, x, y, pinX, pinY, width, height, recallRise, widthWithRecall: width + (recall?.offsetWidth ?? 0),
        priority, stars: s.stars, danger, focused })
    }
    plates.sort((a, b) => b.priority - a.priority)
    for (const plate of plates) {
      const { id, element, dx } = plate
      const { width, height, widthWithRecall, recallRise } = plate
      const caption = element.querySelector<HTMLElement>('.b3-rear-label')
      const rowHeight = height + recallRise * 2 + (onApproach ? 2 : 6) + (caption?.offsetHeight ?? 0)
      const stepX = Math.sign(dx) * (widthWithRecall + 6)
      const fit = (offset: ScreenPoint): PlateBox => ({
        x: Math.max(6, Math.min(w - widthWithRecall - 6, plate.x - width * 0.48 + offset.x)),
        y: Math.max(top, Math.min(bottom - rowHeight, plate.y - height * 0.9 - recallRise + offset.y)),
        width: widthWithRecall + 4, height: rowHeight,
      })
      const previous = this.plateOffsets.get(id)
      const origin = { x: 0, y: 0 }
      const available = (candidate: ScreenPoint) => {
        const rect = fit(candidate)
        return !occupied.some((box) => overlaps(rect, box))
      }
      let offset = previous && (plate.danger || plate.focused) && available(previous) ? previous : undefined
      for (const candidate of nearbyOffsets) {
        if (offset) break
        const trial = { x: Math.sign(dx) * candidate.x, y: candidate.y }
        if (available(trial)) offset = trial
      }
      if (!offset) {
        const columns = Math.ceil(w / Math.abs(stepX))
        const rows = Math.ceil((bottom - top) / rowHeight)
        for (let row = 0; row <= rows && !offset; row++) {
          for (let column = 0; column <= columns && !offset; column++) {
            offset = [{ x: column * stepX, y: row * rowHeight }, { x: -column * stepX, y: row * rowHeight },
              { x: column * stepX, y: -row * rowHeight }, { x: -column * stepX, y: -row * rowHeight }].find(available)
          }
        }
      }
      offset ??= origin
      const box = fit(offset)
      this.plateOffsets.set(id, offset)
      const pad = plate.danger ? 7 : plate.stars === 7 ? 4 : 0
      const protectedBox = { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad }
      occupied.push(protectedBox)
      element.style.visibility = 'visible'
      const rootX = Math.round(box.x + width * 0.48), rootY = Math.round(box.y + height * 0.9 + recallRise)
      element.style.transform = 'translate3d(' + rootX + 'px,' + rootY + 'px,0)'
      const leader = element.lastElementChild as HTMLElement
      const startX = Math.max(box.x + 3, Math.min(box.x + width - 3, plate.pinX))
      const startY = Math.max(box.y + recallRise + 3, Math.min(box.y + recallRise + height - 3, plate.pinY))
      const length = Math.hypot(plate.pinX - startX, plate.pinY - startY)
      leader.hidden = length < 24
      if (!leader.hidden) {
        leader.style.width = Math.round(length - 4) + 'px'
        leader.style.transform = 'translate(' + Math.round(startX - rootX) + 'px,' + Math.round(startY - rootY) +
          'px) rotate(' + Math.atan2(plate.pinY - startY, plate.pinX - startX) + 'rad)'
      }
      const label = element.querySelector<HTMLElement>('.b3-skill-call')
      if (label) labels.push({ node: label, center: box.x + width / 2, bottom: box.y + recallRise - 1, owner: protectedBox })
    }
    // Fit transient lettering around the already placed cards so a skill never moves a recall button.
    for (const label of labels) {
      const width = label.node.offsetWidth, height = label.node.offsetHeight
      let placed = false
      for (const row of [0, 1, 2, -1, -2, 3]) {
        const rise = row * (height + 5)
        for (const column of [0, -0.5, 0.5, -1, 1]) {
          const x = Math.max(5, Math.min(w - width - 5, label.center + width * (column - 0.5)))
          const area = { x, y: label.bottom - rise - height - 12, width, height: height + 15 }
          if (area.y < top - 8 || area.y + area.height > bottom ||
            occupied.some((box) => (box !== label.owner || row < 0) && overlaps(area, box))) continue
          label.node.style.left = 'calc(50% + ' + Math.round(x + width / 2 - label.center) + 'px)'
          label.node.style.bottom = 'calc(100% + ' + (1 + rise) + 'px)'
          occupied.push(area)
          placed = true
          break
        }
        if (placed) break
      }
      // The side portrait still announces the skill on a crowded field.
      label.node.style.visibility = placed ? '' : 'hidden'
    }
  }

  private project(at: Point, elevation = 0): ScreenPoint {
    const { host, camera } = this.stage
    const rect = host.getBoundingClientRect()
    this.projected.set(at.x, groundHeight(at.x, at.z) + elevation, at.z).project(camera)
    return { x: rect.left + (this.projected.x * 0.5 + 0.5) * rect.width, y: rect.top + (0.5 - this.projected.y * 0.5) * rect.height }
  }

  private publishStep(from: number) {
    const { tick, elapsed, winner, events, squads, strategy, pursuit, ambush } = this.game
    window.dispatchEvent(new CustomEvent('sanguo:battle-step', { detail: {
      tick, elapsed, winner, strategy, ambush, facts: this.game.facts, decision: this.game.decision, events: events.slice(from),
      objective: this.game.objective && this.game.objectiveLines(), speed: this.speed, orders: { ...this.game.orders },
      tactics: {
        rearThreats: this.started ? this.game.rearThreats().map(({ rear, foe, urgent }) => ({ lane: rear.lane, rearId: rear.id, foeId: foe.id, urgent })) : [],
        flanks: this.started ? this.game.cavalryFlanks().map(({ rider, target, approach }) => ({ riderId: rider.id, targetId: target.id, from: rider.lane, to: target.lane, approach })) : [],
        transfers: this.started ? squads.flatMap((unit) => unit.state === 'marching' && unit.march?.from ?
          [{ unitId: unit.id, from: unit.march.from, to: unit.lane }] : []) : [],
      },
      pursuit: pursuit && { side: pursuit.side, startTick: pursuit.startTick, endTick: pursuit.endTick, captured: [...pursuit.captured] },
      squads: squads.filter(({ side }) => this.started || side === 'shu').map((squad) => {
        const { id, name, side, state, lane, arm, stars, x, z, heading, moving, flank, fighting, troops, maxTroops, morale, stamina,
          casualty, dangerUntil, deployed, campStaminaGained, behavior, holdingFor, abilities, volleys, numbers } = squad
        return { id, name, side, state, lane, arm, stars, x, z, heading, moving, flank: flank && { ...flank }, fighting,
          troops, maxTroops, morale, stamina, casualty, dangerUntil, deployed, campStaminaGained, behavior, holdingFor,
          abilities, volleys, rearTask: squad.rearTask && { ...squad.rearTask }, ironWall: squad.ironWall, shieldUntil: squad.shieldUntil, numbers: { ...numbers }, order: this.game.order(squad) }
      }),
    } }))
  }

  private publishLayout() {
    const gates = Object.fromEntries((['shu', 'wei'] as const).map((side) => {
      const gate = campGate(side)
      const corners = [-1.38, 1.38].flatMap((x) => [-2.45, 2.45].flatMap((z) => [0, 3.6].map((y) =>
        this.project({ x: gate.x + x, z }, y),
      )))
      return [side, corners]
    }))
    if (this.started && !this.game.tick && (this.initialGap?.width !== this.stage.host.clientWidth || this.initialGap?.height !== this.stage.host.clientHeight)) {
      this.initialGap = { ...this.army.standoff(this.game), width: this.stage.host.clientWidth, height: this.stage.host.clientHeight }
    }
    window.dispatchEvent(new CustomEvent('sanguo:battle-layout', { detail: {
      tick: this.game.tick, gates, gateWorld: { shu: campGate('shu'), wei: campGate('wei') },
      initialGap: this.initialGap, ranks: this.army.sampleRanks(),
    } }))
  }

  private highlight(event: BattleEvent, now: number) {
    if (event.kind !== 'signature' && event.kind !== 'capture') return
    const squad = this.game.unit(event.unitId)
    if (!squad) return
    this.nextUI = 0
    if (event.kind === 'capture') {
      const names = this.game.pursuit?.captured.map((id) => this.game.unit(id)!.name) ?? [squad.name]
      this.stamp = { key: ++this.cueId, names, until: now + 1400 }
      return
    }
    if (squad.stars < 7) return
    const call = { key: ++this.cueId, name: squad.name, side: squad.side, unitId: squad.id,
      skill: event.skill, title: signatureName(event.skill, squad.identity ?? squad.id), starts: now }
    this.calls = [...this.calls.filter((c) => c.unitId !== squad.id), call]
    if (!this.fieldTactics?.quietSkill(squad.id, this.game)) this.eye = call
  }

  private loop = (now: number) => {
    const real = Math.max(0, (now - (this.previous || now)) / 1000)
    const frameTime = Math.min(0.08, real)
    this.previous = now
    this.visualTime += frameTime * this.speed
    if (this.started) this.carry += real * this.speed
    else if (this.routeArt) {
      this.openingAt ??= now
      const elapsed = (now - this.openingAt) / 1000
      this.openingRemaining = Math.max(0, THREE_LANE_RULES.opening.preview - elapsed)
      this.routeArt.update(elapsed)
      if (this.playtest) window.dispatchEvent(new CustomEvent('sanguo:battle-opening', {
        detail: { elapsed, remaining: this.openingRemaining, routes: this.game.openingRoutes },
      }))
      if (this.openingRemaining === 0) this.start()
    }
    if (this.playtest && (this.game.tick === 0 || this.game.events.length)) this.publishStep(0)
    while (this.carry >= BATTLE_STEP && !this.game.winner) {
      const previousEvents = this.game.events.length
      this.game.step()
      if (this.playtest) this.publishStep(previousEvents)
      this.carry -= BATTLE_STEP
    }
    if (this.game.winner) this.carry = 0
    const events = this.game.events.splice(0)
    for (const event of events) this.fieldTactics?.event(event, this.game)
    if (this.started) this.fieldTactics?.update(this.game)
    // Only animate the most recent impact bursts if the tab is returning after a long gap.
    if (this.calls.length) this.calls = this.calls.filter((call) => now - call.starts < 1120)
    if (this.eye && now - this.eye.starts >= 900) { this.eye = undefined; this.nextUI = 0 }
    if (this.stamp && now >= this.stamp.until) this.stamp = undefined
    for (const [index, event] of events.entries()) {
      if (index < events.length - 40 && (event.kind === 'clash' || event.kind === 'volley')) continue
      this.highlight(event, now)
      this.army.event(event, this.game)
      this.effects.event(event, this.speed, this.game)
      this.audio.event(event, this.game)
    }
    const progress = laneProgress(this.game)
    this.audio.update(this.game, progress && gatePressure(Math.max(...progress.map(Math.abs))))
    if (this.selected && !this.available(this.selected)) this.cancel()
    else if (this.selected && this.pointer) {
      const { x, y } = this.pointer
      this.pointTo(this.resolvePoint(x, y, !!this.drag?.moved))
    }
    if (!this.selected && this.hint && now >= this.hintUntil) this.hint = ''
    this.army.update(this.game, frameTime || BATTLE_STEP, this.visualTime, this.fieldTactics?.units, this.started)
    if (this.hoverGround) this.updateHover()
    this.effects.update(this.game, frameTime, this.carry / BATTLE_STEP, progress)
    this.positionPlates()
    this.stage.render(this.visualTime)
    if (this.playtest) this.publishLayout()
    if (now >= this.nextUI) {
      this.changed()
      this.nextUI = now + 92
    }
    this.frame = requestAnimationFrame(this.loop)
  }

  dispose() {
    this.abort.abort()
    cancelAnimationFrame(this.frame)
    this.audio.dispose()
    this.effects.dispose()
    this.fieldTactics?.dispose()
    this.army.dispose()
    this.routeArt?.dispose()
  }
}
