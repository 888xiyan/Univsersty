import { greedyMesh } from '../GreedyMesher'

export interface PlotMeshRequest {
  type: 'MESH_PLOT'
  id: number
  blockSize: number
  blocks: Array<[number, number, number, number]>
  palette: Record<number, [number, number, number]>
}

export interface PlotMeshResponse {
  type: 'PLOT_MESH'
  id: number
  positions: ArrayBuffer
  normals: ArrayBuffer
  colors: ArrayBuffer
  indices: ArrayBuffer
  quads: number
}

interface WorkerHost {
  postMessage(message: PlotMeshResponse, transfer: Transferable[]): void
  addEventListener(type: 'message', listener: (event: MessageEvent<PlotMeshRequest>) => void): void
}

const host = globalThis as unknown as WorkerHost

host.addEventListener('message', (event) => {
  const request = event.data
  if (!request || request.type !== 'MESH_PLOT') return
  const mesh = greedyMesh(
    request.blocks.map(([x, y, z, id]) => ({ x, y, z, id })),
    request.palette,
    request.blockSize,
  )
  const response: PlotMeshResponse = {
    type: 'PLOT_MESH',
    id: request.id,
    positions: mesh.positions.buffer as ArrayBuffer,
    normals: mesh.normals.buffer as ArrayBuffer,
    colors: mesh.colors.buffer as ArrayBuffer,
    indices: mesh.indices.buffer as ArrayBuffer,
    quads: mesh.quads,
  }
  host.postMessage(response, [response.positions, response.normals, response.colors, response.indices])
})
