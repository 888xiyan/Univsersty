import { GAME_CONFIG } from '../../app/GameConfig'
import { DEFAULT_GLOBAL_SEED, sectorSeed } from '../../core/hash/sectorSeed'
import { sampleNoiseFields, type NoiseSample } from '../../world/universe/NoiseFields'

const SPAN = 7
const SIZE = SPAN * 2 + 1

type Channel = 't' | 'm' | 'd'

interface Pick {
  sx: number
  sy: number
  sz: number
}

/** 假全息星图。不飞行也能看种子和 T/M/D，再跳到调试星。 */
export function startStarmap(): () => void {
  const app = document.querySelector('#app')
  if (!app) return () => {}
  document.title = `星图 · Univsersty ${GAME_CONFIG.version}`
  app.innerHTML = ''
  const main = document.createElement('main')
  main.className = 'launcher'
  const panel = document.createElement('section')
  panel.className = 'panel starmap'
  panel.innerHTML = `
    <h1>星图</h1>
    <p class="tag">${GAME_CONFIG.version} · ${GAME_CONFIG.channel} · 试验机</p>
    <p>格子是 Sector。金色中心是手工太阳系。颜色是温度 T、金属 M、星云 D，相邻格子慢慢过渡。</p>
    <div class="starmap-layout">
      <div class="starmap-stage"><div class="holo"></div></div>
      <div class="starmap-readout"></div>
    </div>
  `
  const holo = panel.querySelector('.holo')!
  const canvas = document.createElement('canvas')
  canvas.width = 600
  canvas.height = 600
  const grid = document.createElement('div')
  grid.className = 'sector-grid'
  holo.append(canvas, grid)
  const readout = panel.querySelector('.starmap-readout')!
  const coord = document.createElement('p')
  coord.className = 'summary'
  const seedLine = document.createElement('p')
  const fieldLine = document.createElement('p')
  const picksLine = document.createElement('p')
  picksLine.className = 'note'
  const actions = document.createElement('div')
  actions.className = 'boot-actions'
  const channels = (['t', 'm', 'd'] as const).map((id) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = id.toUpperCase()
    button.dataset.channel = id
    return button
  })
  const layerDown = document.createElement('button')
  layerDown.type = 'button'
  layerDown.textContent = '层 −'
  const layerUp = document.createElement('button')
  layerUp.type = 'button'
  layerUp.textContent = '层 +'
  const jump = document.createElement('button')
  jump.type = 'button'
  jump.dataset.jump = 'leave'
  jump.textContent = '离开太阳系（试验）'
  const sol = document.createElement('a')
  sol.href = '/scene/sol'
  sol.textContent = '进入太阳系'
  const home = document.createElement('a')
  home.href = '/'
  home.textContent = '目录'
  actions.append(...channels, layerDown, layerUp, jump, sol, home)
  readout.append(coord, seedLine, fieldLine, picksLine, actions)
  main.append(panel)
  app.append(main)

  let sy = 0
  let channel: Channel = 't'
  let selected: Pick = { sx: 1, sy: 0, sz: 0 }
  const picks: Pick[] = []
  const buttons = new Map<string, HTMLButtonElement>()
  for (let gz = 0; gz < SIZE; gz++) {
    for (let gx = 0; gx < SIZE; gx++) {
      const sx = gx - SPAN
      const sz = gz - SPAN
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.sx = String(sx)
      button.dataset.sz = String(sz)
      button.addEventListener('click', () => choose(sx, sz))
      grid.append(button)
      buttons.set(`${sx},${sz}`, button)
    }
  }
  for (const button of channels) {
    button.addEventListener('click', () => {
      channel = button.dataset.channel as Channel
      paint()
      show()
    })
  }
  layerDown.addEventListener('click', () => {
    sy -= 1
    selected = { ...selected, sy }
    paint()
    show()
  })
  layerUp.addEventListener('click', () => {
    sy += 1
    selected = { ...selected, sy }
    paint()
    show()
  })
  jump.addEventListener('click', () => {
    if (selected.sx === 0 && selected.sy === 0 && selected.sz === 0) return
    const query = new URLSearchParams({
      sx: String(selected.sx),
      sy: String(selected.sy),
      sz: String(selected.sz),
    })
    window.location.assign(`/scene/sector?${query}`)
  })

  paint()
  show()

  return () => {
    app.innerHTML = ''
  }

  function choose(sx: number, sz: number): void {
    selected = { sx, sy, sz }
    const key = `${sx},${sy},${sz}`
    const next = [{ sx, sy, sz }, ...picks.filter((pick) => `${pick.sx},${pick.sy},${pick.sz}` !== key)]
    picks.splice(0, picks.length, ...next.slice(0, 3))
    paint()
    show()
  }

  function show(): void {
    const sample = sampleNoiseFields(selected.sx, selected.sy, selected.sz, DEFAULT_GLOBAL_SEED)
    coord.textContent = `Sector (${selected.sx}, ${selected.sy}, ${selected.sz})`
    seedLine.textContent = `sectorSeed ${sectorSeed(DEFAULT_GLOBAL_SEED, selected.sx, selected.sy, selected.sz).toString(16).padStart(8, '0')}`
    fieldLine.textContent = `T ${sample.t.toFixed(3)} · M ${sample.m.toFixed(3)} · D ${sample.d.toFixed(3)} · 通道 ${channel.toUpperCase()}`
    picksLine.textContent = picks.length ? `已选 ${picks.map((pick) => `(${pick.sx}, ${pick.sy}, ${pick.sz})`).join(' · ')}` : '还没选格子'
    jump.disabled = selected.sx === 0 && selected.sy === 0 && selected.sz === 0
    for (const button of channels) button.classList.toggle('selected', button.dataset.channel === channel)
    for (const [key, button] of buttons) {
      const [sx, sz] = key.split(',').map(Number)
      button.classList.toggle('selected', sx === selected.sx && sz === selected.sz)
    }
  }

  function paint(): void {
    const context = canvas.getContext('2d')
    if (!context) return
    const cell = canvas.width / SIZE
    const sub = 4
    for (let gz = 0; gz < SIZE; gz++) {
      for (let gx = 0; gx < SIZE; gx++) {
        const sx = gx - SPAN
        const sz = gz - SPAN
        for (let iz = 0; iz < sub; iz++) {
          for (let ix = 0; ix < sub; ix++) {
            const sample = sampleNoiseFields(sx + (ix + 0.5) / sub, sy, sz + (iz + 0.5) / sub, DEFAULT_GLOBAL_SEED)
            context.fillStyle = heatColor(channel, valueOf(sample, channel))
            context.fillRect(gx * cell + (ix * cell) / sub, gz * cell + (iz * cell) / sub, cell / sub + 0.6, cell / sub + 0.6)
          }
        }
        if (sx === 0 && sy === 0 && sz === 0) {
          context.strokeStyle = '#f2c14e'
          context.lineWidth = 3
          context.strokeRect(gx * cell + 3, gz * cell + 3, cell - 6, cell - 6)
        }
      }
    }
  }
}

function valueOf(sample: NoiseSample, channel: Channel): number {
  if (channel === 't') return sample.t
  if (channel === 'm') return sample.m
  return sample.d
}

function heatColor(channel: Channel, value: number): string {
  const t = Math.max(0, Math.min(1, (value + 1) / 2))
  if (channel === 't') return `hsl(${(220 - t * 200).toFixed(0)} 72% ${(40 + t * 18).toFixed(0)}%)`
  if (channel === 'm') return `hsl(${(280 - t * 230).toFixed(0)} 58% ${(34 + t * 20).toFixed(0)}%)`
  return `hsl(188 64% ${(14 + t * 52).toFixed(0)}%)`
}
