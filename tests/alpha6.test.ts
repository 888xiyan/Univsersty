import { describe, expect, it } from 'vitest'
import { Vec3 } from '../src/core/math64'
import { faceOfDirection } from '../src/world/celestial/CubeSphere'
import { CelestialBody } from '../src/world/celestial/CelestialBody'
import { l3BlockSize, outerVoxelRadius, shellGrid, voxelLodStage } from '../src/world/celestial/VoxelLod'
import { buildVoxelShell, voxelShellKey } from '../src/world/celestial/VoxelShell'
import { createIoBody } from '../src/world/io/createIo'

describe('行星体素壳', () => {
  it('L3 块高包住宏观表面，同一方向重复采样不变', () => {
    const body = new CelestialBody({ radius: 6_000, heightScale: 420, seed: 11 })
    const dir = new Vec3(0.3, -0.2, 0.9).normalize()
    const macro = body.macroFunction(dir).height
    const block = l3BlockSize(body.radius)
    const outer = outerVoxelRadius(macro, block)
    expect(block).toBeGreaterThanOrEqual(1)
    expect(block).toBeLessThanOrEqual(4)
    expect(outer).toBe(body.getHeightAtDirection(dir))
    expect(body.fillRule(dir, macro)).toBe(true)
    expect(body.fillRule(dir, outer + 0.01)).toBe(false)
    expect(buildVoxelShell({
      radius: body.radius,
      cameraLocal: dir.scale(body.radius * 30),
      sample: (sampleDir) => body.surfaceSample(sampleDir),
    }).stage).toBe('L0_DEEP')
  })

  it('近地壳比远景更细，相机小幅移动不改变缓存键', () => {
    const body = createIoBody()
    const grid = shellGrid(body.radius)
    expect(grid.fineBlock).toBeGreaterThanOrEqual(1)
    expect(grid.fineBlock).toBeLessThanOrEqual(8)
    expect(grid.l3).toBeGreaterThan(grid.l1)
    const near = new Vec3(0, 0, body.radius + 40)
    const shell = buildVoxelShell({
      radius: body.radius,
      cameraLocal: near,
      sample: (dir) => body.surfaceSample(dir),
    })
    expect(shell.stage).toBe('L3_SURFACE')
    expect(voxelLodStage(body.radius * 4, body.radius)).toBe('L1_COARSE')
    expect(shell.blockSize).toBeLessThan(400)
    const signature = `${body.seed}`
    const nudged = near.add(new Vec3(0.2, 0, 0))
    expect(voxelShellKey(body.radius, signature, near)).toBe(voxelShellKey(body.radius, signature, nudged))
    const jumped = new Vec3(0, body.radius, 0)
    expect(voxelShellKey(body.radius, signature, near)).not.toBe(voxelShellKey(body.radius, signature, jumped))
    expect(faceOfDirection(new Vec3(0, 0, 1)).face).toBe(4)
  })
})
