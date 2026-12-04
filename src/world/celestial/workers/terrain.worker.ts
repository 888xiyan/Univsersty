import { buildChunkMesh } from '../chunkMesh'
import type { ChunkBuildRequest, ChunkBuildResponse } from '../chunkProtocol'

interface WorkerHost {
  postMessage(message: ChunkBuildResponse, transfer: Transferable[]): void
  addEventListener(type: 'message', listener: (event: MessageEvent<ChunkBuildRequest>) => void): void
}

const host = globalThis as unknown as WorkerHost

host.addEventListener('message', (event) => {
  const request = event.data
  if (!request || request.type !== 'BUILD_CHUNK') return
  const mesh = buildChunkMesh(request)
  const response: ChunkBuildResponse = {
    type: 'CHUNK_MESH',
    id: request.id,
    positions: mesh.positions.buffer as ArrayBuffer,
    normals: mesh.normals.buffer as ArrayBuffer,
    colors: mesh.colors.buffer as ArrayBuffer,
    indices: mesh.indices.buffer as ArrayBuffer,
    center: mesh.center,
  }
  host.postMessage(response, [response.positions, response.normals, response.colors, response.indices])
})
