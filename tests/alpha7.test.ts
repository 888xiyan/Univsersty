import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Vec3 } from '../src/core/math64'
import { StoryEngine } from '../src/narrative/StoryEngine'
import { parseStoryHtml, storyIdsIn } from '../src/narrative/parseStoryHtml'
import { StoryError } from '../src/narrative/StoryError'
import { StoryRegistry } from '../src/narrative/StoryRegistry'
import { IO_STORY_DEFAULTS, restoreRegistry } from '../src/narrative/storyBindings'
import { applySandbox, packSandbox, unpackSandbox } from '../src/voxel/sandboxPackage'

const html = readFileSync('public/assets/narrative/story/io_awakening.story.html', 'utf8')
const slots = JSON.parse(readFileSync('public/assets/narrative/story/opening-slots.json', 'utf8')) as {
  escapePod: { blueprintId: string; scaleClass: string; model: null }
  mothershipFall: { id: string; nodes: unknown[] }
}

function loaded(): StoryEngine {
  const registry = new StoryRegistry()
  for (const row of IO_STORY_DEFAULTS) registry.bind(row.storyId, row.containerId, row.kind)
  const story = new StoryEngine(registry)
  story.load(html)
  return story
}

describe('alpha-7 story and sandbox', () => {
  it('loads the awakening script and at least three story ids', () => {
    const root = parseStoryHtml(html)
    const ids = storyIdsIn(root)
    expect([...ids].sort()).toEqual(['Escape_Pod', 'Io_Surface', 'Mothership', 'Scout_Io'])
    const story = loaded()
    expect(story.id).toBe('io_awakening')
    const pod = story.slots.find((slot) => slot.attrs.id === 'escape_pod')
    expect(pod?.attrs['scale-class']).toBe('REGULAR')
    expect(pod?.attrs['scale-class']).toBe(slots.escapePod.scaleClass)
    expect(pod?.attrs['blueprint-id']).toBe(slots.escapePod.blueprintId)
    expect(slots.escapePod.model).toBeNull()
    const fall = story.timelines.find((node) => node.attrs.id === slots.mothershipFall.id)
    expect(fall?.children).toEqual([])
    expect(slots.mothershipFall.nodes).toEqual([])
  })

  it('plays landing, mining, building and repair placeholders as Nova', () => {
    const story = loaded()
    const wake = story.signal('scene_start')
    const wakeLine = wake.find((line) => line.type === 'narrator')
    expect(wakeLine).toMatchObject({ type: 'narrator', speaker: 'Nova' })
    if (wakeLine?.type === 'narrator') expect(wakeLine.text.includes('占位')).toBe(true)

    const landed = story.signal('landed')
    expect(landed.some((line) => line.type === 'narrator' && line.text.includes('PLACEHOLDER_LANDED'))).toBe(true)
    expect(landed.some((line) => line.type === 'box-action' && line.box === 'Mothership')).toBe(true)

    const mined = story.signal('mined')
    expect(mined.some((line) => line.type === 'narrator' && line.speaker === 'Nova' && line.text.includes('PLACEHOLDER_MINED'))).toBe(true)

    const placed = story.signal('placed')
    expect(placed.some((line) => line.type === 'narrator' && line.text.includes('PLACEHOLDER_PLACED'))).toBe(true)
    expect(placed.some((line) => line.type === 'objective')).toBe(false)
    const five = story.signal('placed_5')
    expect(five.some((line) => line.type === 'objective' && line.text.includes('占位'))).toBe(true)

    const repair = story.signal('repair_10')
    expect(repair.some((line) => line.type === 'narrator' && line.text.includes('PLACEHOLDER_REPAIR_10'))).toBe(true)
    expect(repair.some((line) => line.type === 'objective' && line.text.includes('+10%'))).toBe(true)
  })

  it('reports an unknown storyId and rejects tags outside the whitelist', () => {
    const registry = new StoryRegistry()
    registry.bind('Known', 'container', 'anchor')
    const story = new StoryEngine(registry)
    story.load(
      '<story id="bad"><when box="Known" event="go"><box-action box="Other" type="hold"></box-action></when></story>',
    )
    expect(() => story.signal('go')).toThrow(/unknown storyId: Other/)
    expect(() => parseStoryHtml('<story id="x"><script>alert(1)</script></story>')).toThrow(StoryError)
    expect(() => parseStoryHtml('<story id="x" onclick="alert(1)"></story>')).toThrow(StoryError)
    expect(() => parseStoryHtml('<story id="x"><when box="Known" event="go"><explode></explode></when></story>')).toThrow(/未知标签/)
    expect(() => new StoryRegistry().bind('no', 'container', 'box')).toThrow(StoryError)
    expect(() => new StoryRegistry().resolve('Missing')).toThrow(/unknown storyId: Missing/)
  })

  it('round-trips fifty sandbox blocks onto a surface plot', () => {
    const blocks = Array.from({ length: 50 }, (_, index) => [index % 10, 0, Math.floor(index / 10), 1] as [number, number, number, number])
    const back = unpackSandbox(packSandbox(blocks))
    expect(back.blocks).toHaveLength(50)
    const plot = applySandbox(null, back, new Vec3(8, 0, 3), new Vec3(0, 1, 0), new Vec3(1, 0, 0))
    expect(plot.grid.size).toBe(50)
    expect(plot.grid.has(0, 0, 0)).toBe(true)
    expect(plot.grid.has(9, 0, 4)).toBe(true)
    const again = applySandbox(plot, back, new Vec3(0, 0, 0), new Vec3(0, 1, 0), new Vec3(0, 0, -1))
    expect(again).toBe(plot)
    expect(again.grid.size).toBe(50)
  })

  it('names the Io defaults when the binding store is empty', () => {
    const mem = new Map<string, string>()
    const store = {
      getItem: (key: string) => mem.get(key) ?? null,
      setItem: (key: string, value: string) => mem.set(key, value),
      removeItem: (key: string) => mem.delete(key),
    }
    const registry = restoreRegistry(store)
    expect(registry.list().length).toBeGreaterThanOrEqual(3)
    expect(registry.resolve('Scout_Io').kind).toBe('ship')
    expect(registry.resolve('Escape_Pod').containerId).toBe('escape-pod-slot')
  })
})
