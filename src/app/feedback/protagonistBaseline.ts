import { Vec3 } from '../../core/math64'
import { voxelLodStage } from '../../world/celestial/VoxelLod'
import { createIoBody } from '../../world/io/createIo'
import { ProtagonistSessionLog, type ProtagonistSample, type ProtagonistSession } from './ProtagonistSessionLog'

/**
 * 脚本基线：默认种子上站 2 秒再直行 6 秒。
 * 用来打通日志和分析，不是人工 full-v1 回归。
 */
export function recordIoBaseline(trial: number): ProtagonistSession {
  const body = createIoBody()
  const planet = new Vec3()
  const log = new ProtagonistSessionLog(() => `2026-12-05T12:00:0${trial}.000Z`)
  log.start(
    { id: `baseline-scripted-0${trial}`, trial, label: '脚本站立并直行，不是人工 full-v1' },
    {
      scene: 'scene/io',
      gitSha: 'unknown',
      branch: 'unknown',
      ioSeed: body.seed,
      radius: body.radius,
      heightScale: body.heightScale,
      materialStrategy: 'vertex-color',
      colBranch: null,
      route: 'scripted-r0',
    },
    `ps_baseline_scripted_0${trial}`,
  )
  const dir = new Vec3(0, 0, 1)
  let feet = dir.scale(body.getHeightAtDirection(dir))
  const dt = 1 / 20
  for (let step = 0; step < 40; step++) log.observe(dt, sample(body, feet, 0, 0, planet))
  for (let step = 0; step < 120; step++) {
    const up = feet.normalize()
    const east = new Vec3(1, 0, 0).sub(up.scale(up.x))
    const flat = east.lengthSq() === 0 ? new Vec3(0, 1, 0) : east.normalize()
    feet = feet.add(flat.scale(4.6 * dt))
    const radial = feet.normalize()
    feet = radial.scale(body.getHeightAtDirection(radial))
    log.observe(dt, sample(body, feet, 1, 0, planet))
  }
  const session = log.stop()
  if (!session) throw new Error('基线会话没有开始')
  return session
}

function sample(body: ReturnType<typeof createIoBody>, feet: Vec3, forward: number, right: number, planet: Vec3): ProtagonistSample {
  const offset = feet.sub(planet)
  const feetRadius = offset.length()
  const dir = feetRadius === 0 ? new Vec3(0, 0, 1) : offset.scale(1 / feetRadius)
  const shellHeight = body.getHeightAtDirection(dir)
  const column = body.voxelChunks.sample(dir)
  return {
    feet: [feet.x, feet.y, feet.z],
    up: [dir.x, dir.y, dir.z],
    yaw: 0,
    pitch: 0,
    wish: { f: forward, r: right },
    interior: false,
    shellHeight,
    feetRadius,
    gap: feetRadius - shellHeight,
    voxelStage: voxelLodStage(feetRadius, body.radius),
    blockSize: 4,
    columnDelta: column ? column.height - shellHeight : null,
  }
}
