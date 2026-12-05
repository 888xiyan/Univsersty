import { startPlanetDemo } from '../planet/main'

export function startStage3(): () => void {
  return startPlanetDemo({
    title: 'Stage 3 线框星球',
    stageLabel: 'Stage 3 · Cube-Sphere 四叉树线框',
    wireframe: true,
    atmosphere: false,
    clampToGround: false,
    shell: 'quadtree',
  })
}
