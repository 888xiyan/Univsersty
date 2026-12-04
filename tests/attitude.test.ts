import { describe, expect, it } from 'vitest'
import { Quat, Vec3 } from '../src/core/math64'
import { formatAttitude, readAttitude, readHorizonVisible, writeHorizonVisible } from '../src/game/hud/attitude'

const UP = new Vec3(0, 1, 0)

describe('人工地平仪', () => {
  it('平飞时俯仰和坡度都是 0', () => {
    const attitude = readAttitude(Quat.identity(), UP)
    expect(attitude.pitch).toBeCloseTo(0, 6)
    expect(attitude.bank).toBeCloseTo(0, 6)
  })

  it('绕右轴抬机头时俯仰为正，坡度保持 0', () => {
    const attitude = readAttitude(Quat.fromAxisAngle(new Vec3(1, 0, 0), 0.35), UP)
    expect(attitude.pitch).toBeCloseTo(0.35, 5)
    expect(attitude.bank).toBeCloseTo(0, 5)
  })

  it('绕机头右滚时坡度为正', () => {
    const rolled = Quat.fromAxisAngle(new Vec3(0, 0, -1), 0.4)
    expect(rolled.rotate(new Vec3(1, 0, 0)).y).toBeLessThan(0)
    const attitude = readAttitude(rolled, UP)
    expect(attitude.pitch).toBeCloseTo(0, 5)
    expect(attitude.bank).toBeCloseTo(0.4, 5)
  })

  it('先抬头再绕机头滚转时，两项都留在各自的轴上', () => {
    const pitched = Quat.fromAxisAngle(new Vec3(1, 0, 0), 0.25)
    const attitude = readAttitude(pitched.multiplyNew(Quat.fromAxisAngle(new Vec3(0, 0, -1), 0.4)), UP)
    expect(attitude.pitch).toBeCloseTo(0.25, 5)
    expect(attitude.bank).toBeCloseTo(0.4, 5)
  })

  it('机头冲着天顶时坡度不再乱跳', () => {
    const attitude = readAttitude(Quat.fromAxisAngle(new Vec3(1, 0, 0), Math.PI / 2), new Vec3(0, 4, 0))
    expect(attitude.pitch).toBeCloseTo(Math.PI / 2, 5)
    expect(attitude.bank).toBeCloseTo(0, 5)
  })

  it('没有记下选择时默认显示，写入 0 后隐藏', () => {
    const storage = memoryStorage()
    expect(readHorizonVisible(storage)).toBe(true)
    writeHorizonVisible(storage, false)
    expect(readHorizonVisible(storage)).toBe(false)
    writeHorizonVisible(storage, true)
    expect(storage.getItem('univsersty.horizon')).toBe('1')
  })

  it('读数带符号，接近 0 时显示 0.0°', () => {
    expect(formatAttitude({ pitch: 0, bank: -0.4 })).toBe('俯仰 0.0°  坡度 -22.9°')
  })
})

function memoryStorage(): Storage {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
  } as Storage
}
