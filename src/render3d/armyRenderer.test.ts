import { CanvasTexture, InstancedMesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { LANES, ThreeLaneBattle } from '../core/threeLaneBattle'
import { ArmyRenderer } from './armyRenderer'
import { formationRanks, visibleRankSize } from './formationRanks'
import { Banner } from './stage'

afterEach(() => vi.unstubAllGlobals())

it('双方前线、后备与伤亡按实际编制写入士兵、阴影和固守盾牌实例', () => {
  // Only texture painting needs the DOM. Use real Three.js instance buffers.
  const noop = () => {}
  const gradient = () => ({ addColorStop: noop })
  const context = { createRadialGradient: gradient, createLinearGradient: gradient, fillRect: noop,
    beginPath: noop, closePath: noop, moveTo: noop, quadraticCurveTo: noop, fill: noop, stroke: noop, lineTo: noop }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) })
  const scene = new Scene()
  const material = new MeshStandardMaterial()
  const stage = { scene, camera: new PerspectiveCamera(), banner: () => new Banner(material, material, material, 1, 1, 1, 0) }
  const map = new CanvasTexture(document.createElement('canvas'))
  const assets = { sprite: () => ({ sheet: 'shield' as const, map, ratio: 1, image: '' }) }
  const game = new ThreeLaneBattle()
  for (const lane of LANES) game.setOrder(lane, 'guard')
  for (const [i, squad] of game.squads.entries()) {
    squad.troops = squad.maxTroops = [15000, 625, 1250, 1875][i % 4]
  }
  const army = new ArmyRenderer(stage, game, assets)
  try {
    for (const fraction of [1, 0.5, 0, 1]) {
      for (const squad of game.squads) squad.troops = squad.maxTroops * fraction
      army.update(game, 1 / 30, 0)
      const sample = army.sampleRanks()
      let total = 0, shields = 0
      for (const s of game.squads) {
        const count = visibleRankSize(s.arm, s.troops, s.maxTroops)
        expect(sample.counts[s.id]).toBe(count)
        total += count
        if (s.side === 'shu' && s.state === 'frontline') {
          shields += formationRanks(s.arm, s.maxTroops).slice(0, count).filter(slot => !slot.rank).length
        }
      }
      expect(sample.figures).toBe(total)
      expect(sample.shadows).toBe(total)
      expect(sample.draws).toBeLessThanOrEqual(3)
      const batches = scene.children.filter((mesh): mesh is InstancedMesh => mesh instanceof InstancedMesh)
      expect(batches.reduce((sum, mesh) => sum + mesh.count, 0)).toBe(total * 2 + shields)
      for (const mesh of batches) expect(mesh.count).toBeLessThanOrEqual(mesh.instanceMatrix.count)
    }
  } finally {
    army.dispose()
    map.dispose()
    material.dispose()
  }
})
