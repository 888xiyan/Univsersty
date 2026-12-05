import type { WebGLRenderer } from 'three'

export interface RenderInfoSnapshot {
  calls: number
  triangles: number
}

export interface VisualSample {
  flickerRatePercent: number
  sharpnessScore: number
  frameMs: number
  frameJitterMs: number
  cameraSpeedMps: number
  effectiveDpr: number
  voxelBlockScreenPx: number | null
  renderCalls: number
  renderTriangles: number
  stationaryFlicker: boolean
  stationaryBlur: boolean
}

const FLICKER_LUMA_DELTA = 25
const STATIONARY_SPEED = 0.08
const FLICKER_ALARM_STATIONARY = 0.5
const SHARPNESS_BASELINE = 180

/** 低分辨率帧差分 + 拉普拉斯锐度；每 N 帧调用一次即可。 */
export class VisualHealthProbe {
  private readonly probeCanvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private prevLuma: Float32Array | null = null
  private prevFrameMs = 0
  private readonly w: number
  private readonly h: number

  constructor(width = 160, height = 90) {
    this.w = width
    this.h = height
    this.probeCanvas = document.createElement('canvas')
    this.probeCanvas.width = width
    this.probeCanvas.height = height
    const ctx = this.probeCanvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('VisualHealthProbe 需要 2D canvas')
    this.ctx = ctx
  }

  sample(
    source: HTMLCanvasElement,
    cameraSpeedMps: number,
    frameMs: number,
    renderInfo?: RenderInfoSnapshot,
    voxelBlockScreenPx?: number | null,
  ): VisualSample {
    this.ctx.drawImage(source, 0, 0, this.w, this.h)
    const data = this.ctx.getImageData(0, 0, this.w, this.h).data
    const currentLuma = new Float32Array(this.w * this.h)
    let flickerPixels = 0

    for (let i = 0; i < this.w * this.h; i++) {
      const idx = i * 4
      const luma = 0.2126 * data[idx]! + 0.7152 * data[idx + 1]! + 0.0722 * data[idx + 2]!
      currentLuma[i] = luma
      if (this.prevLuma && Math.abs(luma - this.prevLuma[i]!) > FLICKER_LUMA_DELTA) flickerPixels++
    }

    let laplacianSum = 0
    let laplacianSqSum = 0
    let count = 0
    for (let y = 1; y < this.h - 1; y++) {
      for (let x = 1; x < this.w - 1; x++) {
        const c = y * this.w + x
        const lap =
          4 * currentLuma[c]! -
          currentLuma[c - 1]! -
          currentLuma[c + 1]! -
          currentLuma[c - this.w]! -
          currentLuma[c + this.w]!
        laplacianSum += lap
        laplacianSqSum += lap * lap
        count++
      }
    }
    const mean = count > 0 ? laplacianSum / count : 0
    const sharpnessScore = count > 0 ? laplacianSqSum / count - mean * mean : 0
    const flickerRatePercent = (flickerPixels / (this.w * this.h)) * 100
    const frameJitterMs = this.prevFrameMs > 0 ? Math.abs(frameMs - this.prevFrameMs) : 0
    this.prevFrameMs = frameMs
    this.prevLuma = currentLuma

    const clientW = Math.max(1, source.clientWidth)
    const effectiveDpr = source.width / clientW
    const stationary = cameraSpeedMps < STATIONARY_SPEED

    return {
      flickerRatePercent: Number(flickerRatePercent.toFixed(3)),
      sharpnessScore: Math.round(sharpnessScore),
      frameMs: Number(frameMs.toFixed(2)),
      frameJitterMs: Number(frameJitterMs.toFixed(2)),
      cameraSpeedMps: Number(cameraSpeedMps.toFixed(4)),
      effectiveDpr: Number(effectiveDpr.toFixed(3)),
      voxelBlockScreenPx: voxelBlockScreenPx ?? null,
      renderCalls: renderInfo?.calls ?? 0,
      renderTriangles: renderInfo?.triangles ?? 0,
      stationaryFlicker: stationary && flickerRatePercent > FLICKER_ALARM_STATIONARY,
      stationaryBlur: stationary && sharpnessScore < SHARPNESS_BASELINE,
    }
  }
}

export function readRenderInfo(renderer: WebGLRenderer): RenderInfoSnapshot {
  const { calls, triangles } = renderer.info.render
  return { calls, triangles }
}

/** 体素水平边长在屏幕上的近似像素宽度。 */
export function estimateBlockScreenPx(blockMeters: number, distanceM: number, fovDeg: number, canvasHeight: number): number {
  if (!(blockMeters > 0) || !(distanceM > 0) || !(canvasHeight > 0)) return 0
  const fovRad = (fovDeg * Math.PI) / 180
  return (blockMeters / distanceM) * (canvasHeight / (2 * Math.tan(fovRad / 2)))
}

export const VISUAL_THRESHOLDS = {
  flickerStationaryPercent: FLICKER_ALARM_STATIONARY,
  sharpnessBaseline: SHARPNESS_BASELINE,
  frameJitterMs: 4,
  minBlockScreenPx: 16,
} as const