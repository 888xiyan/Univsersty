import './styles.css'
import { GAME_CONFIG } from './app/GameConfig'
import { startStage1 } from './demos/stage1-floating-origin/main'
import { startStage2 } from './demos/stage2-reparenting/main'
import { startStage3 } from './demos/stage3-planet-wireframe/main'
import { startStage4 } from './demos/stage4-landing/main'
import { startIoScene } from './scene/io/main'
import { startSolScene } from './scene/sol/main'
import { startStarmap } from './scene/starmap/main'
import { startSectorScene } from './scene/sector/main'
import { startBoot } from './app/boot/BootShell'
import { startSandbox } from './scene/sandbox/main'

const routes: Record<string, () => () => void> = {
  '/boot': startBoot,
  '/scene/io': startIoScene,
  '/scene/sol': startSolScene,
  '/scene/starmap': startStarmap,
  '/scene/sector': startSectorScene,
  '/sandbox': startSandbox,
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
        <p class="tag">${GAME_CONFIG.version} · ${GAME_CONFIG.channel} · 试验机 Alpha-8</p>
        <p>木卫一能看出硫磺地和木星。新游戏从逃生舱旁开始，Nova 用定稿口吻带你把母舰修过百分之三十。</p>
        <ol>
          <li><a href="/scene/starmap">星图 · 噪声场</a><br />选三个 Sector，看 T/M/D。离开太阳系会落到一颗由种子决定的白膜星。</li>
          <li><a href="/boot">Boot · 离线进入</a><br />新游戏或继续，勾选母舰和侦查艇，再进入木卫一。</li>
          <li><a href="/scene/sol">太阳系 · 飞船与探测车</a><br />木卫一起飞到近地轨道再降落。Q/E 俯仰，W/S 推力，G 换探测车。</li>
          <li><a href="/scene/io">木卫一 · 行走与建造</a><br />俯冲着陆后步行，E 采集，B 建造。Esc 打开剧情模式，里面可以去反馈。</li>
          <li><a href="/sandbox">工程沙盒</a><br />平坦白膜上堆方块，导出后在木卫一着陆点附近能看见。</li>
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
