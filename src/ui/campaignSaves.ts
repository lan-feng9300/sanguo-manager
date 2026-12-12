import { Campaign } from '../core/campaign'
import { LORDS, openingDraw, type Lord } from '../core/dynasty'

const slots = {
  classic: 'sanguo-manager:campaign-v1',
  dynasty: 'sanguo-manager:dynasty-v1',
}
const activeKey = 'sanguo-manager:active-campaign'
const draftKey = 'sanguo-manager:opening-v1'
export type Mode = keyof typeof slots | 'opening'
export type OpeningDraft = { seed: number; lord: Lord; choice: string }

function read(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

function write(key: string, value: string) {
  try { localStorage.setItem(key, value); return true } catch { return false }
}

function restore(slot: keyof typeof slots) {
  try {
    const raw = read(slots[slot])
    const g = raw ? Campaign.restore(JSON.parse(raw)) : undefined
    if (g && !!g.dynasty === (slot === 'dynasty')) return g
  } catch { /* A broken save in one slot must not prevent reading the other. */ }
}

export function loadSlots() {
  const classic = restore('classic'), dynasty = restore('dynasty')
  const last = read(activeKey)
  const mode: Mode = last === 'opening' && read(draftKey) ? 'opening'
    : last === 'dynasty' && dynasty ? 'dynasty'
    : classic ? 'classic' : dynasty ? 'dynasty' : 'opening'
  return { classic, dynasty, mode }
}

export const activate = (mode: Mode) => write(activeKey, mode)

export function saveCampaign(g: Campaign) {
  if (g.rehearsal || (g.inBattle && !g.result)) return true
  return write(g.dynasty ? slots.dynasty : slots.classic, JSON.stringify(g.snapshot()))
}

// Reserve one draw until the founding is actually committed. Changing lords,
// visiting the classic campaign or reloading cannot reroll the three names.
export function readDraft(): OpeningDraft {
  try {
    const draft: OpeningDraft = JSON.parse(read(draftKey) ?? 'null')
    if (draft && Number.isInteger(draft.seed) && Object.hasOwn(LORDS, draft.lord) &&
        openingDraw(draft.seed).some(h => h.id === draft.choice)) return draft
  } catch { /* Ignore a malformed draft. */ }
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  return { seed, lord: '刘备', choice: openingDraw(seed)[0].id }
}

export const saveDraft = (draft: OpeningDraft) => write(draftKey, JSON.stringify(draft))

export function finishDraft() {
  try { localStorage.removeItem(draftKey) } catch { /* Storage may be disabled. */ }
}
