import { Vec3 } from '../../core/math64'
import { faceDirection, FACE_IDS, type FaceId } from './CubeSphere'

export class QuadNode {
  children: QuadNode[] | null = null

  constructor(
    readonly face: FaceId,
    readonly depth: number,
    readonly ix: number,
    readonly iy: number,
  ) {}

  get size(): number {
    return 2 / (1 << this.depth)
  }

  get uMin(): number {
    return -1 + this.ix * this.size
  }

  get vMin(): number {
    return -1 + this.iy * this.size
  }

  get u(): number {
    return this.uMin + this.size * 0.5
  }

  get v(): number {
    return this.vMin + this.size * 0.5
  }

  split(): QuadNode[] {
    const depth = this.depth + 1
    const ix = this.ix * 2
    const iy = this.iy * 2
    return [
      new QuadNode(this.face, depth, ix, iy),
      new QuadNode(this.face, depth, ix + 1, iy),
      new QuadNode(this.face, depth, ix, iy + 1),
      new QuadNode(this.face, depth, ix + 1, iy + 1),
    ]
  }
}

export interface LodSettings {
  kSplit: number
  kMerge: number
  maxDepth: number
  /** 每帧最多分裂多少个节点，避免一次俯冲卡死主线程。 */
  maxSplitsPerUpdate: number
}

export const DEFAULT_LOD: LodSettings = {
  kSplit: 4.8,
  kMerge: 6.6,
  maxDepth: 9,
  maxSplitsPerUpdate: 48,
}

export type HeightFn = (dir: Vec3) => number

export function createPlanetRoots(): QuadNode[] {
  return FACE_IDS.map((face) => new QuadNode(face, 0, 0, 0))
}

export function nodeKey(node: QuadNode): string {
  return `${node.face}:${node.depth}:${node.ix}:${node.iy}`
}

const dirA = new Vec3()
const dirB = new Vec3()
const centerDir = new Vec3()

export function measureNode(
  node: QuadNode,
  radius: number,
  heightAt: HeightFn,
): { center: Vec3; edge: number } {
  faceDirection(node.face, node.u, node.v, centerDir)
  const center = centerDir.scale(heightAt(centerDir))
  faceDirection(node.face, node.uMin, node.v, dirA)
  faceDirection(node.face, node.uMin + node.size, node.v, dirB)
  const edge = dirA.scaleMut(radius).distance(dirB.scaleMut(radius))
  return { center, edge }
}

export function updateQuadtree(
  roots: QuadNode[],
  cameraLocal: Vec3,
  radius: number,
  heightAt: HeightFn,
  settings: LodSettings = DEFAULT_LOD,
): void {
  let budget = settings.maxSplitsPerUpdate
  for (const root of roots) {
    budget = refine(root, cameraLocal, radius, heightAt, settings, budget)
  }
}

function refine(
  node: QuadNode,
  cameraLocal: Vec3,
  radius: number,
  heightAt: HeightFn,
  settings: LodSettings,
  budget: number,
): number {
  const { center, edge } = measureNode(node, radius, heightAt)
  const ratio = cameraLocal.distance(center) / Math.max(edge, 1e-4)
  // 已经拆开的块要用更低的阈值才算转到背面，避免在 0.25 这条线上一帧拆掉整棵子树。
  const align = center.lengthSq() === 0 ? 1 : cameraLocal.dot(center) / center.lengthSq()
  const facingCamera = node.children ? align > 0.05 : align > 0.25
  const depthLimit = facingCamera ? settings.maxDepth : Math.min(settings.maxDepth, 2)

  if (node.children) {
    if (ratio > settings.kMerge) {
      node.children = null
      return budget
    }
    if (node.depth >= depthLimit) {
      collapseOneLevel(node)
      return budget
    }
    for (const child of node.children) {
      budget = refine(child, cameraLocal, radius, heightAt, settings, budget)
    }
    return budget
  }

  if (node.depth < depthLimit && ratio < settings.kSplit && budget > 0) {
    node.children = node.split()
    budget -= 1
    for (const child of node.children) {
      budget = refine(child, cameraLocal, radius, heightAt, settings, budget)
    }
  }
  return budget
}

export function collectLeaves(nodes: readonly QuadNode[], out: QuadNode[] = []): QuadNode[] {
  for (const node of nodes) {
    if (node.children) collectLeaves(node.children, out)
    else out.push(node)
  }
  return out
}

export function collectNodes(nodes: readonly QuadNode[], out: QuadNode[] = []): QuadNode[] {
  for (const node of nodes) {
    out.push(node)
    if (node.children) collectNodes(node.children, out)
  }
  return out
}

export function maxLeafDepth(roots: readonly QuadNode[]): number {
  let max = 0
  for (const leaf of collectLeaves(roots)) max = Math.max(max, leaf.depth)
  return max
}

/** 和相邻块相差超过 1 层时才需要裙边。差 1 层的接缝不再每分一次拉一条假表面。 */
export function skirtNeeded(node: QuadNode, roots: readonly QuadNode[]): boolean {
  const edges: Array<[number, number]> = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]
  for (const [du, dv] of edges) {
    if (node.depth - depthBeside(node, roots, du, dv) > 1) return true
  }
  return false
}

function collapseOneLevel(node: QuadNode): void {
  if (!node.children) return
  if (node.children.every((child) => !child.children)) {
    node.children = null
    return
  }
  for (const child of node.children) collapseOneLevel(child)
}

function depthBeside(node: QuadNode, roots: readonly QuadNode[], du: number, dv: number): number {
  const u = node.u + du * node.size
  const v = node.v + dv * node.size
  if (u < -1 || u > 1 || v < -1 || v > 1) return node.depth
  return depthAt(roots, node.face, u, v)
}

function depthAt(roots: readonly QuadNode[], face: QuadNode['face'], u: number, v: number): number {
  let current: QuadNode | undefined = roots.find((root) => root.face === face)
  while (current?.children) {
    const cu = u >= current.u ? 1 : 0
    const cv = v >= current.v ? 1 : 0
    const next: QuadNode | undefined = current.children[cv * 2 + cu]
    if (!next) break
    current = next
  }
  return current ? current.depth : 0
}
