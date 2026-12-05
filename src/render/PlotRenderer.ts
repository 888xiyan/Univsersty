import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshStandardMaterial, Object3D, type Material } from 'three'
import { greedyMesh } from '../voxel/GreedyMesher'
import type { VoxelCell } from '../voxel/VoxelGrid'
import type { PlotMeshRequest, PlotMeshResponse } from '../voxel/workers/mesh.worker'
import MeshWorker from '../voxel/workers/mesh.worker.ts?worker'

/** 基地白膜。合并在 Worker 里做，主线程只换几何体。 */
export class PlotRenderer {
  readonly root = new Object3D()
  readonly mesh: Mesh
  private worker: Worker | null
  private workerDropped = false
  private requestId = 0
  private readonly material: Material
  private lastBlocks: VoxelCell[] = []
  private lastPalette: Record<number, [number, number, number]> = {}
  private lastBlockSize = 1

  constructor() {
    this.material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.16,
      side: DoubleSide,
    })
    this.mesh = new Mesh(new BufferGeometry(), this.material)
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.mesh.userData.kind = 'plot'
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.root.add(this.mesh)
    let worker: Worker | null = null
    try {
      worker = new MeshWorker()
      worker.onmessage = (event: MessageEvent<PlotMeshResponse>) => {
        if (!event.data || event.data.type !== 'PLOT_MESH') return
        this.mesh.userData.mesher = 'worker'
        this.apply(event.data)
      }
      worker.onerror = (event) => {
        event.preventDefault()
        console.error('建造网格 Worker 运行失败，改为主线程合并', event.message)
        this.dropWorker()
      }
    } catch (error) {
      console.error('建造网格 Worker 启动失败，改为主线程合并', error)
    }
    this.worker = worker
  }

  rebuild(blocks: readonly VoxelCell[], palette: Record<number, [number, number, number]>, blockSize = 1): void {
    this.lastBlocks = blocks.map((block) => ({ ...block }))
    this.lastPalette = palette
    this.lastBlockSize = blockSize
    const id = ++this.requestId
    if (!this.worker) {
      this.applyMesh(id, greedyMesh(blocks, palette, blockSize))
      return
    }
    const payload: PlotMeshRequest = {
      type: 'MESH_PLOT',
      id,
      blockSize,
      blocks: blocks.map((block) => [block.x, block.y, block.z, block.id]),
      palette,
    }
    this.worker.postMessage(payload)
  }

  dispose(): void {
    this.worker?.terminate()
    this.mesh.geometry.dispose()
    this.material.dispose()
  }

  private dropWorker(): void {
    if (this.workerDropped) return
    this.workerDropped = true
    this.worker?.terminate()
    this.worker = null
    this.mesh.userData.mesher = 'main'
    const id = ++this.requestId
    this.applyMesh(id, greedyMesh(this.lastBlocks, this.lastPalette, this.lastBlockSize))
  }

  private applyMesh(id: number, mesh: ReturnType<typeof greedyMesh>): void {
    this.apply({
      type: 'PLOT_MESH',
      id,
      positions: mesh.positions.buffer as ArrayBuffer,
      normals: mesh.normals.buffer as ArrayBuffer,
      colors: mesh.colors.buffer as ArrayBuffer,
      indices: mesh.indices.buffer as ArrayBuffer,
      quads: mesh.quads,
    })
  }

  private apply(message: PlotMeshResponse): void {
    if (message.id !== this.requestId) return
    const geometry = new BufferGeometry()
    const positions = new Float32Array(message.positions)
    if (positions.length === 0) {
      geometry.dispose()
      this.mesh.visible = false
      return
    }
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(message.normals), 3))
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(message.colors), 3))
    geometry.setIndex(new BufferAttribute(new Uint32Array(message.indices), 1))
    geometry.computeBoundingSphere()
    this.mesh.geometry.dispose()
    this.mesh.geometry = geometry
    this.mesh.visible = true
  }
}
