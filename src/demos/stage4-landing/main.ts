import { startPlanetDemo } from '../planet/main'

export function startStage4(): () => void {
  return startPlanetDemo({
    title: 'Stage 4 俯冲降落',
    stageLabel: 'Stage 4 · 噪声地表与俯冲降落',
    wireframe: false,
    atmosphere: true,
    clampToGround: true,
  })
}
