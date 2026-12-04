import '../../styles.css'
import { GAME_CONFIG } from '../../app/GameConfig'

export interface DemoMount {
  canvas: HTMLCanvasElement
  hud: HTMLElement
  setHud: (text: string) => void
  dispose: () => void
}

export function mountDemo(title: string): DemoMount {
  const app = document.querySelector('#app')
  if (!app) throw new Error('缺少 #app')
  app.innerHTML = ''
  const stage = document.createElement('div')
  stage.className = 'stage'
  const canvas = document.createElement('canvas')
  const hud = document.createElement('div')
  hud.className = 'hud'
  const crosshair = document.createElement('div')
  crosshair.className = 'crosshair'
  const watermark = document.createElement('div')
  watermark.className = 'watermark'
  watermark.textContent = GAME_CONFIG.channel === 'alpha' ? `试验机 ${GAME_CONFIG.version}` : GAME_CONFIG.channel
  stage.append(canvas, hud, crosshair, watermark)
  app.append(stage)
  document.title = `${title} · Univsersty ${GAME_CONFIG.version}`
  return {
    canvas,
    hud,
    setHud: (text) => {
      hud.textContent = text
    },
    dispose: () => {
      app.innerHTML = ''
    },
  }
}

export function banner(): string {
  return `Univsersty ${GAME_CONFIG.version} · ${GAME_CONFIG.channel}`
}
