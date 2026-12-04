import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Vec3 } from '../src/core/math64'
import { allowOnlineWrite, defaultNetworkMode } from '../src/app/boot/NetworkMode'
import { normalizeLoadout } from '../src/app/boot/LoadoutState'
import { buildDebugBundle, rememberConsoleLine } from '../src/app/feedback/debugBundle'
import { NovaCue, parseNovaScript } from '../src/app/narrative/NovaScript'
import { clearIoSave, loadProgress, readManifest, repairFromCollected, saveProgress, type SaveStore } from '../src/app/SaveManager'
import { clampSpringArm } from '../src/world/entity/SpringArm'
import { CAPSULE_RADIUS, hollowInterior, plantOnSurface, pushCapsule, stepWalk, type BlockVolume } from '../src/world/entity/Walker'

describe('walker', () => {
  it('松开按键后脚停在高度函数上，不再沿切向漂', () => {
    const planet = new Vec3()
    const start = plantOnSurface(new Vec3(30, 40, 80), planet, () => 100)
    let feet = start
    for (let step = 0; step < 120; step++) feet = stepWalk(feet, 0, 0, 0, 1 / 60, planet, () => 100, [])
    expect(feet.distance(start)).toBeLessThan(1e-6)
    expect(Math.abs(feet.length() - 100)).toBeLessThan(1e-6)
  })

  it('按住前进会沿球面走，径向长度仍贴着地表', () => {
    const planet = new Vec3()
    let feet = new Vec3(0, 0, 100)
    for (let step = 0; step < 60; step++) feet = stepWalk(feet, 0, 0, 1, 1 / 60, planet, () => 100, [])
    expect(Math.abs(feet.length() - 100)).toBeLessThan(1e-3)
    expect(feet.distance(new Vec3(0, 0, 100))).toBeGreaterThan(4)
    expect(feet.distance(new Vec3(0, 0, 100))).toBeLessThan(5)
  })

  it('侧面撞上实心格会被推开', () => {
    const pushed = pushCapsule(new Vec3(0.2, 0, 0.5), CAPSULE_RADIUS, 1.8, (x, y, z) => x === 0 && y === 0 && z === 0)
    expect(pushed.x + CAPSULE_RADIUS).toBeLessThanOrEqual(0.001)
  })

  it('走进体素体积时不会留在方块里面', () => {
    const planet = new Vec3()
    const volume = zUpVolume((x, y, z) => x === 0 && y === 0 && z === 0)
    let feet = new Vec3(0.2, 0.5, 100)
    for (let step = 0; step < 10; step++) feet = stepWalk(feet, 0, 0, 0, 1 / 60, planet, () => 100, [volume])
    const local = volume.worldToLocal(feet)
    expect(local.x + CAPSULE_RADIUS).toBeLessThanOrEqual(0.001)
  })

  it('空舱算进舱，实心格和舱外不算', () => {
    const bounds = { min: [0, 0, 0] as const, max: [4, 3, 6] as const }
    const solid = (x: number) => x === 0
    expect(hollowInterior(new Vec3(1.2, 1.2, 1.2), bounds, solid)).toBe(true)
    expect(hollowInterior(new Vec3(0.2, 1.2, 1.2), bounds, solid)).toBe(false)
    expect(hollowInterior(new Vec3(8, 1, 1), bounds, solid)).toBe(false)
  })
})

describe('spring arm', () => {
  it('目标点埋进地表时，相机收回地表之上', () => {
    const planet = new Vec3()
    const head = new Vec3(0, 0, 11.65)
    const desired = new Vec3(0, 0, 7.5)
    const camera = clampSpringArm(head, desired, planet, () => 10, () => false, 0.25)
    expect(camera.length()).toBeGreaterThanOrEqual(10.24)
    expect(camera.z).toBeLessThan(head.z)
  })
})

describe('nova and save', () => {
  it('木卫一教程至少 10 句，说话的都是 Nova', () => {
    const script = parseNovaScript(JSON.parse(readFileSync('public/assets/narrative/nova/io_tutorial.json', 'utf8')))
    expect(script.length).toBeGreaterThanOrEqual(10)
    expect(new Set(script.map((line) => line.trigger)).size).toBe(script.length)
    expect(script.every((line) => line.speaker === 'Nova')).toBe(true)
    const cue = new NovaCue(script)
    expect(cue.fire('landed')?.speaker).toBe('Nova')
    expect(cue.fire('landed')).toBeNull()
  })

  it('采一块矿，修复进度增加 10%', () => {
    expect(repairFromCollected(1)).toBe(10)
    expect(repairFromCollected(12)).toBe(100)
    const store = memoryStore()
    saveProgress(store, 7, { version: 1, repair: 10, collected: ['a'], feet: [1, 2, 3], walking: true })
    expect(loadProgress(store, 7).repair).toBe(10)
    clearIoSave(store, 7)
    expect(loadProgress(store, 7).repair).toBe(0)
  })

  it('Loadout 至少留下一艘内置船，联网写入在试验机关着', () => {
    expect(normalizeLoadout([])).toEqual(['ship_io_mothership_wreck_v1', 'ship_io_scout_v1'])
    expect(normalizeLoadout(['nope', 'ship_io_scout_v1'])).toEqual(['ship_io_scout_v1'])
    expect(defaultNetworkMode()).toBe('offline')
    expect(allowOnlineWrite('offline')).toBe(false)
    expect(readManifest('{')).toBeNull()
    expect(readManifest(JSON.stringify({ reset: true, loadout: [] }))?.reset).toBe(true)
  })

  it('调试包只留最近 50 行控制台', () => {
    const lines: string[] = []
    for (let i = 0; i < 60; i++) rememberConsoleLine(lines, `line ${i}`)
    const bundle = buildDebugBundle({
      version: '0.1.0-alpha.3',
      channel: 'alpha',
      renderer: 'test',
      fps: 59.2,
      consoleLines: lines,
      position: [1, 2, 3],
      parents: ['木卫一'],
    })
    expect(bundle.console).toHaveLength(50)
    expect((bundle.console as string[])[49]).toBe('line 59')
    expect(bundle.parents).toEqual(['木卫一'])
  })
})

function memoryStore(): SaveStore {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  }
}

function zUpVolume(solid: (x: number, y: number, z: number) => boolean): BlockVolume {
  return {
    worldToLocal: (world) => new Vec3(world.x, world.z - 100, world.y),
    localToWorld: (local) => new Vec3(local.x, local.z, local.y + 100),
    occupies: solid,
  }
}
