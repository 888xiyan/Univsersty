import './styles.css'
import { GAME_CONFIG } from './app/GameConfig'
import { startStage1 } from './demos/stage1-floating-origin/main'
import { startStage2 } from './demos/stage2-reparenting/main'
import { startStage3 } from './demos/stage3-planet-wireframe/main'
import { startStage4 } from './demos/stage4-landing/main'
import { startIoScene } from './scene/io/main'

const routes: Record<string, () => () => void> = {
  '/scene/io': startIoScene,
  '/demo/floating-origin': startStage1,
  '/demo/reparenting': startStage2,
  '/demo/planet-wireframe': startStage3,
  '/demo/landing': startStage4,
}

const path = window.location.pathname.replace(/\/$/, '') || '/'
const start = routes[path]

if (!start) {
  renderLauncher()
} else {
  const stop = start()
  if (import.meta.hot) import.meta.hot.dispose(() => stop())
}

function renderLauncher(): void {
  const app = document.querySelector('#app')
  if (!app) return
  document.title = `Univsersty ${GAME_CONFIG.version}`
  app.innerHTML = `
    <main class="launcher">
      <section class="panel">
        <h1>Univsersty</h1>
        <p class="tag">${GAME_CONFIG.version} · ${GAME_CONFIG.channel} · 试验机 Alpha-2</p>
        <p>木卫一可以在地表放下一块直角基地：对着准星放置、拆除，刷新后还在。行走碰撞和剧情还没接上。</p>
        <ol>
          <li><a href="/scene/io">木卫一 · 生成与建造</a><br />俯冲着陆后按 B 打开建造，左键放置、右键拆除，1/2/3 换材料。刷新后基地还在。</li>
          <li><a href="/demo/floating-origin">Stage 1 · 双精度与浮动原点</a><br />在 10⁹ 米处看两个方块。N 可以切到会抖动的 Float32 对照。</li>
          <li><a href="/demo/reparenting">Stage 2 · 嵌套容器与出舱</a><br />在滚转、公转的飞船里走动，走出舱体后速度连续。</li>
          <li><a href="/demo/planet-wireframe">Stage 3 · 立方球面四叉树</a><br />线框星球随距离分裂、合并，裙边盖住接缝。</li>
          <li><a href="/demo/landing">Stage 4 · 噪声地表与俯冲</a><br />同一高度函数驱动外壳，并在降落时托住相机。</li>
        </ol>
        <p class="note">本地验证：<code>pnpm test</code> 与 <code>pnpm dev</code>。行星放在 x = 10⁸ 米，用来同时检查浮动原点。</p>
      </section>
    </main>
  `
}
