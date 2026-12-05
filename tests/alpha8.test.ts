import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildInfoPayload } from '../src/app/buildInfo'
import { buildDebugBundle } from '../src/app/feedback/debugBundle'
import { clampVolume, readStageSettings } from '../src/app/stageSettings'
import { Vec3 } from '../src/core/math64'
import { StoryEngine } from '../src/narrative/StoryEngine'
import { IO_STORY_DEFAULTS } from '../src/narrative/storyBindings'
import { StoryRegistry } from '../src/narrative/StoryRegistry'
import { parseBlueprint } from '../src/voxel/Blueprint'
import { BUILD_PALETTE } from '../src/voxel/blockPalette'
import { ESCAPE_POD_BLUEPRINT } from '../src/voxel/blueprints/ioShips'
import { sampleMacro } from '../src/world/celestial/MacroSurface'
import { IO_DEFAULTS } from '../src/world/io/createIo'

describe('alpha-8 io landing', () => {
  it('splits the Io surface into more than one material', () => {
    const ids = new Set<number>()
    let farthest = 0
    const sulfur = [0.84, 0.64, 0.2]
    for (let i = 0; i < 80; i++) {
      const dir = new Vec3(Math.sin(i), Math.cos(i * 0.7), Math.sin(i * 0.31) + 0.2).normalize()
      const sample = sampleMacro(dir, { ...IO_DEFAULTS, bodyKind: 'NATURAL', surface: 'IO' })
      ids.add(sample.materialId)
      farthest = Math.max(
        farthest,
        Math.hypot(sample.albedo[0] - sulfur[0], sample.albedo[1] - sulfur[1], sample.albedo[2] - sulfur[2]),
      )
    }
    expect(ids.size).toBeGreaterThanOrEqual(2)
    expect(farthest).toBeGreaterThan(0.25)
  })

  it('offers four build materials', () => {
    expect(BUILD_PALETTE.map((block) => block.name)).toEqual(['合金', '硫板', '玄武', '矿渣'])
    expect(new Set(BUILD_PALETTE.map((block) => block.color.join(','))).size).toBe(4)
  })

  it('plays the fall line and the thirty-percent repair beat as Nova', () => {
    const html = readFileSync('public/assets/narrative/story/io_awakening.story.html', 'utf8')
    const registry = new StoryRegistry()
    for (const row of IO_STORY_DEFAULTS) registry.bind(row.storyId, row.containerId, row.kind)
    const story = new StoryEngine(registry)
    story.load(html)
    const fall = story.play('mothership_fall')
    const line = fall.find((entry) => entry.type === 'narrator')
    expect(line).toMatchObject({ type: 'narrator', speaker: 'Nova' })
    if (line?.type === 'narrator') {
      expect(line.text.includes('PLACEHOLDER')).toBe(false)
      expect(line.text.includes('反物质')).toBe(true)
    }
    expect(fall.some((entry) => entry.type === 'wait' && entry.sec >= 3)).toBe(true)
    const repair = story.signal('repair_30')
    expect(repair.some((entry) => entry.type === 'narrator' && entry.text.includes('百分之三十'))).toBe(true)
  })

  it('keeps the escape pod on a REGULAR blueprint', () => {
    const pod = parseBlueprint(ESCAPE_POD_BLUEPRINT)
    expect(pod.blueprintId).toBe('ship_escape_pod')
    expect(pod.scaleClass).toBe('REGULAR')
  })

  it('records volume, mute and near-surface stats', () => {
    expect(clampVolume(4)).toBe(1)
    expect(clampVolume(Number.NaN)).toBe(0.7)
    const saved = JSON.stringify({ volume: 2, muted: true, jupiter: false, haze: false })
    const settings = readStageSettings({
      getItem: (key) => (key === 'univsersty:alpha8:settings' ? saved : null),
    })
    expect(settings).toMatchObject({ volume: 1, muted: true, jupiter: false, haze: false })
    const bundle = buildDebugBundle({
      version: '0.1.0-alpha.8',
      channel: 'alpha',
      renderer: 'test',
      fps: 48,
      consoleLines: [],
      position: [0, 0, 0],
      parents: ['木卫一'],
      leaves: 6,
      voxelStage: 'L3_SURFACE',
      blockSize: 4,
    })
    expect(bundle.fps).toBe(48)
    expect(bundle.leaves).toBe(6)
    expect(bundle.voxelStage).toBe('L3_SURFACE')
    expect(bundle.blockSize).toBe(4)
  })

  it('builds the release info payload and ships wav loops', () => {
    const info = buildInfoPayload('0.1.0-alpha.8', 'abc123', '2026-12-05T08:00:00.000Z')
    expect(info).toMatchObject({ name: 'univsersty', version: '0.1.0-alpha.8', channel: 'alpha', sha: 'abc123' })
    for (const name of ['io_surface.wav', 'boot_menu.wav', 'sfx_land.wav', 'sfx_mine.wav', 'sfx_place.wav']) {
      expect(readFileSync(`public/assets/audio/${name}`).subarray(0, 4).toString()).toBe('RIFF')
    }
  })
})
