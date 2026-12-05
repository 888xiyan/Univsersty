import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Scene,
  type Material,
} from 'three'
import { Quat, Vec3 } from '../core/math64'
import { buildChunkMesh } from '../world/celestial/chunkMesh'
import { isChunkResponse, type ChunkBuildRequest, type ChunkBuildResponse } from '../world/celestial/chunkProtocol'
import type { CelestialBody } from '../world/celestial/CelestialBody'
import {
  collectLeaves,
  collectNodes,
  createPlanetRoots,
  DEFAULT_LOD,
  maxLeafDepth,
  nodeKey,
  skirtNeeded,
  updateQuadtree,
  type LodSettings,
  type QuadNode,
} from '../world/celestial/QuadtreeLOD'
import type { FaceId } from '../world/celestial/CubeSphere'
import TerrainWorker from '../world/celestial/workers/terrain.worker.ts?worker'
import { buildColumnPatch, buildVoxelShell, voxelShellKey, type VoxelShellPart } from '../world/celestial/VoxelShell'
import { voxelLodStage, type VoxelLodStage } from '../world/celestial/VoxelLod'
import { nearChunkKey, nearChunksAround, surfaceCoverKey } from '../world/celestial/NearField'
import type { FloatingOrigin } from './FloatingOrigin'

const LOD_COLORS = [0x3d7ea6, 0x2a9d8f, 0x8ab832, 0xe9c46a, 0xf4a261, 0xe76f51, 0xd4a5ff, 0xf4f7fb]

interface ChunkRecord {
  mesh: Mesh
  center: Vec3
  skirt: boolean
}

export type PlanetShell = 'voxel' | 'quadtree'

export interface CelestialRendererOptions {
  wireframe?: boolean
  gridRes?: number
  maxDepth?: number
  workerCount?: number
  /** 主路径是体素壳。四叉树只留给线框演示。 */
  shell?: PlanetShell
}

export interface CelestialFrameStats {
  leaves: number
  pending: number
  maxDepth: number
  cached: number
  shell: PlanetShell
  voxelStage: VoxelLodStage | null
  blockSize: number
}

/**
 * 行星壳。默认按 L0–L3 体素块生成；`shell: 'quadtree'` 才走旧的连续四叉树。
 * 四叉树的父块网格会留到子块齐套，避免俯冲时露出空洞。
 */
export class CelestialRenderer {
  readonly roots = createPlanetRoots()
  wireframe: boolean
  shell: PlanetShell
  gridRes: number
  private readonly scene: Scene
  private readonly settings: LodSettings
  private readonly cache = new Map<string, ChunkRecord>()
  private readonly inFlight = new Map<number, string>()
  private readonly keyToRequest = new Map<string, number>()
  private readonly liveKeys = new Set<string>()
  private readonly holdParent = new Set<string>()
  private readonly requestSkirt = new Map<number, boolean>()
  private readonly workers: Worker[] = []
  private readonly shaded: MeshStandardMaterial
  private readonly wireMaterials: MeshBasicMaterial[] = []
  private nextId = 1
  private voxelKey = ''
  private voxelStage: VoxelLodStage | null = null
  private voxelBlock = 0
  private nearSignature = ''
  private readonly voxelMeshes: Mesh[] = []
  private readonly nearMeshes = new Map<string, Mesh>()
  private readonly voxelMaterials: MeshStandardMaterial[] = []
  private readonly worldCenter = new Vec3()
  private readonly rotated = new Vec3()
  private readonly cameraLocal = new Vec3()
  private readonly inverseRotation = new Quat()

  constructor(scene: Scene, options: CelestialRendererOptions = {}) {
    this.scene = scene
    this.wireframe = options.wireframe ?? false
    this.shell = options.shell ?? 'voxel'
    this.gridRes = options.gridRes ?? 8
    this.settings = {
      ...DEFAULT_LOD,
      maxDepth: options.maxDepth ?? DEFAULT_LOD.maxDepth,
    }
    this.shaded = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.05,
      side: DoubleSide,
    })
    const workerCount = options.workerCount ?? 2
    for (let i = 0; i < workerCount; i++) {
      try {
        const worker = new TerrainWorker()
        worker.onmessage = (event: MessageEvent<ChunkBuildResponse>) => {
          if (!isChunkResponse(event.data)) return
          this.finish(event.data)
        }
        this.workers.push(worker)
      } catch (error) {
        console.error('地形 Worker 启动失败，改为主线程生成', error)
        break
      }
    }
  }

  update(body: CelestialBody, cameraWorld: Vec3, floating: FloatingOrigin): CelestialFrameStats {
    this.inverseRotation.copy(body.worldRot).invertMut()
    this.cameraLocal.copy(cameraWorld).subMut(body.worldPos)
    this.inverseRotation.rotateInto(this.cameraLocal, this.cameraLocal)

    if (body.scaleClass !== 'PLANETARY') {
      for (const record of this.cache.values()) record.mesh.visible = false
      for (const mesh of this.voxelMeshes) mesh.visible = false
      for (const mesh of this.nearMeshes.values()) mesh.visible = false
      return { leaves: 0, pending: this.keyToRequest.size, maxDepth: 0, cached: this.cache.size, shell: this.shell, voxelStage: null, blockSize: 0 }
    }

    if (this.shell === 'voxel') return this.updateVoxel(body, floating)

    updateQuadtree(this.roots, this.cameraLocal, body.radius, (dir) => body.getHeightAtDirection(dir), this.settings)

    const live = collectNodes(this.roots)
    this.liveKeys.clear()
    for (const node of live) this.liveKeys.add(nodeKey(node))

    for (const node of live) {
      const key = nodeKey(node)
      const skirt = skirtNeeded(node, this.roots)
      const cached = this.cache.get(key)
      if (cached && cached.skirt !== skirt) {
        this.scene.remove(cached.mesh)
        cached.mesh.geometry.dispose()
        this.cache.delete(key)
        const requestId = this.keyToRequest.get(key)
        if (requestId !== undefined) {
          this.keyToRequest.delete(key)
          this.inFlight.delete(requestId)
          this.requestSkirt.delete(requestId)
        }
      }
      if (!this.cache.has(key) && !this.keyToRequest.has(key)) this.request(node, body, skirt)
    }

    for (const [key, requestId] of this.keyToRequest) {
      if (!this.liveKeys.has(key)) {
        this.keyToRequest.delete(key)
        this.inFlight.delete(requestId)
      }
    }

    for (const [key, record] of this.cache) {
      if (this.liveKeys.has(key)) continue
      this.scene.remove(record.mesh)
      record.mesh.geometry.dispose()
      this.cache.delete(key)
    }

    for (const key of this.holdParent) {
      if (!this.liveKeys.has(key)) this.holdParent.delete(key)
    }
    const draw = new Set<string>()
    for (const root of this.roots) this.collectDraw(root, draw)

    for (const [key, record] of this.cache) {
      record.mesh.visible = draw.has(key)
      if (!record.mesh.visible) continue
      body.worldRot.rotateInto(record.center, this.rotated)
      this.worldCenter.copy(body.worldPos).addMut(this.rotated)
      floating.sync(record.mesh, this.worldCenter, body.worldRot)
    }

    return {
      leaves: collectLeaves(this.roots).length,
      pending: this.keyToRequest.size,
      maxDepth: maxLeafDepth(this.roots),
      cached: this.cache.size,
      shell: 'quadtree',
      voxelStage: null,
      blockSize: 0,
    }
  }

  /** 高度函数变了之后丢掉已生成的块，下一帧按新参数重算。 */
  invalidate(): void {
    for (const record of this.cache.values()) {
      this.scene.remove(record.mesh)
      record.mesh.geometry.dispose()
    }
    this.cache.clear()
    this.keyToRequest.clear()
    this.inFlight.clear()
    this.requestSkirt.clear()
    this.holdParent.clear()
    this.liveKeys.clear()
    for (const root of this.roots) collapse(root)
    this.clearVoxel()
  }

  setShell(shell: PlanetShell): void {
    if (this.shell === shell) return
    this.shell = shell
    this.invalidate()
  }

  setWireframe(wireframe: boolean): void {
    if (this.wireframe === wireframe) return
    this.wireframe = wireframe
    for (const [key, record] of this.cache) {
      const depth = Number(key.split(':')[1] ?? 0)
      record.mesh.material = this.materialFor(depth)
    }
    for (const mesh of this.voxelMeshes) mesh.material = this.voxelMaterial(Number(mesh.userData.layer ?? 0))
    for (const mesh of this.nearMeshes.values()) mesh.material = this.voxelMaterial(Number(mesh.userData.layer ?? 2))
  }

  dispose(): void {
    for (const worker of this.workers) worker.terminate()
    for (const record of this.cache.values()) {
      this.scene.remove(record.mesh)
      record.mesh.geometry.dispose()
    }
    this.cache.clear()
    this.shaded.dispose()
    for (const material of this.wireMaterials) material.dispose()
    for (const material of this.voxelMaterials) material.dispose()
    this.clearVoxel()
  }

  private updateVoxel(body: CelestialBody, floating: FloatingOrigin): CelestialFrameStats {
    const signature = [
      body.name,
      body.seed,
      body.radius,
      body.heightScale,
      body.surface,
      body.bodyKind,
      body.continentFrequency,
      body.volcanoFrequency,
      body.volcanoMix,
      body.voxelChunks.size,
    ].join(':')
    const distance = this.cameraLocal.length()
    if (voxelLodStage(distance, body.radius) === 'L3_SURFACE') return this.updateNearSurface(body, floating, signature)
    if (this.nearMeshes.size > 0) this.clearNear()
    const key = voxelShellKey(body.radius, signature, this.cameraLocal)
    if (key !== this.voxelKey) {
      const shell = buildVoxelShell({
        radius: body.radius,
        cameraLocal: this.cameraLocal,
        sample: (dir) => body.surfaceSample(dir),
      })
      this.clearFar()
      for (const part of shell.parts) this.addVoxelPart(part)
      this.voxelKey = key
      this.voxelStage = shell.stage
      this.voxelBlock = shell.blockSize
    }
    for (const mesh of this.voxelMeshes) {
      mesh.visible = true
      floating.sync(mesh, body.worldPos, body.worldRot)
    }
    const ready = this.voxelMeshes.length > 0
    return {
      leaves: ready ? 6 : 0,
      pending: 0,
      maxDepth: this.voxelStage === 'L3_SURFACE' ? 3 : this.voxelStage === 'L2_STREAM' ? 2 : this.voxelStage === 'L1_COARSE' ? 1 : 0,
      cached: this.voxelMeshes.length,
      shell: 'voxel',
      voxelStage: this.voxelStage,
      blockSize: this.voxelBlock,
    }
  }

  /** 贴地时粗壳留着，近处按块补上。每帧最多新做一块，避免走路时整壳闪一下再卡住。 */
  private updateNearSurface(body: CelestialBody, floating: FloatingOrigin, signature: string): CelestialFrameStats {
    if (this.nearSignature !== signature) {
      this.clearNear()
      this.nearSignature = signature
    }
    const coverKey = surfaceCoverKey(signature, this.cameraLocal, body.radius)
    if (coverKey !== this.voxelKey) {
      const shell = buildVoxelShell({
        radius: body.radius,
        cameraLocal: this.cameraLocal,
        sample: (dir) => body.surfaceSample(dir),
        coverOnly: true,
      })
      this.clearFar()
      for (const part of shell.parts) this.addVoxelPart(part)
      this.voxelKey = coverKey
      this.voxelStage = 'L3_SURFACE'
      this.voxelBlock = shell.blockSize
    }
    const wanted = nearChunksAround(this.cameraLocal, body.radius)
    const keep = new Set(wanted.map((chunk) => nearChunkKey(chunk)))
    for (const [key, mesh] of this.nearMeshes) {
      if (keep.has(key)) continue
      this.scene.remove(mesh)
      mesh.geometry.dispose()
      this.nearMeshes.delete(key)
    }
    const sample = (dir: Vec3) => body.surfaceSample(dir)
    let built = 0
    for (const chunk of wanted) {
      const key = nearChunkKey(chunk)
      if (this.nearMeshes.has(key)) continue
      if (built >= 1) break
      const part = buildColumnPatch(
        { radius: body.radius, cameraLocal: this.cameraLocal, sample },
        chunk,
      )
      this.nearMeshes.set(key, this.meshFromPart(part))
      built += 1
    }
    for (const mesh of this.voxelMeshes) {
      mesh.visible = true
      floating.sync(mesh, body.worldPos, body.worldRot)
    }
    for (const mesh of this.nearMeshes.values()) {
      mesh.visible = true
      floating.sync(mesh, body.worldPos, body.worldRot)
    }
    let missing = 0
    for (const chunk of wanted) if (!this.nearMeshes.has(nearChunkKey(chunk))) missing += 1
    return {
      leaves: this.voxelMeshes.length > 0 ? 6 : 0,
      pending: missing,
      maxDepth: 3,
      cached: this.voxelMeshes.length + this.nearMeshes.size,
      shell: 'voxel',
      voxelStage: 'L3_SURFACE',
      blockSize: this.voxelBlock,
    }
  }

  private addVoxelPart(part: VoxelShellPart): void {
    this.voxelMeshes.push(this.meshFromPart(part))
  }

  private meshFromPart(part: VoxelShellPart): Mesh {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(part.positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(part.normals, 3))
    geometry.setAttribute('color', new BufferAttribute(part.colors, 3))
    geometry.setIndex(new BufferAttribute(part.indices, 1))
    geometry.computeBoundingSphere()
    const mesh = new Mesh(geometry, this.voxelMaterial(part.layer))
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.userData.kind = 'terrain'
    mesh.userData.layer = part.layer
    this.scene.add(mesh)
    return mesh
  }

  private voxelMaterial(layer: number): Material {
    if (this.wireframe) return this.materialFor(layer)
    let material = this.voxelMaterials[layer]
    if (!material) {
      material = new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.04,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1 - layer,
        polygonOffsetUnits: -2 - layer,
      })
      this.voxelMaterials[layer] = material
    }
    return material
  }

  private clearVoxel(): void {
    this.clearFar()
    this.clearNear()
    this.voxelKey = ''
    this.nearSignature = ''
  }

  private clearFar(): void {
    for (const mesh of this.voxelMeshes) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
    }
    this.voxelMeshes.length = 0
    this.voxelKey = ''
  }

  private clearNear(): void {
    for (const mesh of this.nearMeshes.values()) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
    }
    this.nearMeshes.clear()
  }

  private request(node: QuadNode, body: CelestialBody, skirt: boolean): void {
    const id = this.nextId++
    const key = nodeKey(node)
    this.requestSkirt.set(id, skirt)
    const surface = body.macroParams()
    const request: ChunkBuildRequest = {
      type: 'BUILD_CHUNK',
      id,
      face: node.face as FaceId,
      depth: node.depth,
      ix: node.ix,
      iy: node.iy,
      radius: surface.radius,
      heightScale: surface.heightScale,
      seed: surface.seed,
      bodyKind: surface.bodyKind,
      gridRes: this.gridRes,
      surface: surface.surface,
      continentFrequency: surface.continentFrequency,
      volcanoFrequency: surface.volcanoFrequency,
      volcanoMix: surface.volcanoMix,
      skirt,
    }
    this.keyToRequest.set(key, id)
    this.inFlight.set(id, key)
    const worker = this.workers[id % Math.max(1, this.workers.length)]
    if (!worker) {
      const mesh = buildChunkMesh(request)
      this.finish({
        type: 'CHUNK_MESH',
        id,
        positions: mesh.positions.buffer as ArrayBuffer,
        normals: mesh.normals.buffer as ArrayBuffer,
        colors: mesh.colors.buffer as ArrayBuffer,
        indices: mesh.indices.buffer as ArrayBuffer,
        center: mesh.center,
      })
      return
    }
    worker.postMessage(request)
  }

  private finish(message: ChunkBuildResponse): void {
    const key = this.inFlight.get(message.id)
    const skirt = this.requestSkirt.get(message.id) ?? true
    this.inFlight.delete(message.id)
    this.requestSkirt.delete(message.id)
    if (!key || this.keyToRequest.get(key) !== message.id || !this.liveKeys.has(key)) return
    this.keyToRequest.delete(key)

    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(message.positions), 3))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(message.normals), 3))
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(message.colors), 3))
    geometry.setIndex(new BufferAttribute(new Uint32Array(message.indices), 1))
    geometry.computeBoundingSphere()

    const depth = Number(key.split(':')[1] ?? 0)
    const mesh = new Mesh(geometry, this.materialFor(depth))
    mesh.frustumCulled = true
    mesh.userData.kind = 'terrain'
    mesh.visible = false
    this.scene.add(mesh)
    this.cache.set(key, {
      mesh,
      center: new Vec3(message.center[0], message.center[1], message.center[2]),
      skirt,
    })
  }

  private materialFor(depth: number): Material {
    if (!this.wireframe) return this.shaded
    const index = Math.min(depth, LOD_COLORS.length - 1)
    let material = this.wireMaterials[index]
    if (!material) {
      material = new MeshBasicMaterial({
        color: LOD_COLORS[index],
        wireframe: true,
        side: DoubleSide,
      })
      this.wireMaterials[index] = material
    }
    return material
  }

  private isCovered(node: QuadNode): boolean {
    if (!node.children) return this.cache.has(nodeKey(node))
    return node.children.every((child) => this.isCovered(child))
  }

  private collectDraw(node: QuadNode, out: Set<string>): void {
    const key = nodeKey(node)
    if (!node.children) {
      if (this.cache.has(key)) out.add(key)
      return
    }
    if (!this.isCovered(node)) {
      this.holdParent.delete(key)
      if (this.cache.has(key)) out.add(key)
      return
    }
    if (!this.holdParent.has(key)) {
      this.holdParent.add(key)
      if (this.cache.has(key)) out.add(key)
      return
    }
    for (const child of node.children) this.collectDraw(child, out)
  }
}

function collapse(node: QuadNode): void {
  if (!node.children) return
  for (const child of node.children) collapse(child)
  node.children = null
}
