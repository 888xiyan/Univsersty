import { GAME_CONFIG } from '../GameConfig'
import { IO_DEFAULTS } from '../../world/io/createIo'
import { L1_LOADOUT, normalizeLoadout } from './LoadoutState'
import { defaultNetworkMode } from './NetworkMode'
import { clearIoSave, loadProgress, readManifest, writeManifest, type SaveStore } from '../SaveManager'
import { OPENING_KEY } from '../stageSettings'
import { AudioBus } from '../../audio/AudioBus'
import { mountAudioSettings } from '../../audio/AudioSettings'
import { loadPlot } from '../../voxel/BuildPlot'

const SESSION: SaveStore = {
  getItem: (key) => sessionStorage.getItem(key),
  setItem: (key, value) => sessionStorage.setItem(key, value),
  removeItem: (key) => sessionStorage.removeItem(key),
}

/** 离线 Boot。新游戏清掉木卫一存档，继续带着修复进度和基地进去。 */
export function startBoot(): () => void {
  const app = document.querySelector('#app')
  if (!(app instanceof HTMLElement)) return () => {}
  const progress = loadProgress(localStorage, IO_DEFAULTS.seed)
  const blocks = loadPlot(localStorage, IO_DEFAULTS.seed)?.grid.size ?? 0
  const previous = readManifest(sessionStorage.getItem('univsersty:alpha3:manifest'))
  const selected = new Set(previous?.loadout ?? normalizeLoadout([]))

  app.innerHTML = ''
  document.title = `Boot · Univsersty ${GAME_CONFIG.version}`
  const main = document.createElement('main')
  main.className = 'launcher'
  const panel = document.createElement('section')
  panel.className = 'panel boot'
  panel.innerHTML = `
    <h1>Univsersty</h1>
    <p class="tag">${GAME_CONFIG.version} · ${GAME_CONFIG.channel} · 试验机 · 联网：离线</p>
    <p>默认不联网。在线目录和账号留到体验服，这里只使用随包带上的母舰和侦查艇。</p>
    <h2>存档摘要</h2>
    <p class="summary">木卫一 · Sector (0, 0, 0) · 母舰修复 ${progress.repair}% · 基地 ${blocks} 块</p>
    <h2>Loadout</h2>
    <div class="loadout"></div>
    <p class="note">本地库 L2 还是空的。体验服才会把下载的蓝图放进来。</p>
    <div class="boot-actions">
      <button type="button" data-new>新游戏</button>
      <button type="button" data-continue>继续</button>
      <a href="/scene/starmap">星图</a>
      <a href="/scene/sol">太阳系试飞</a>
      <a href="/sandbox">工程沙盒</a>
      <a href="/">演示目录</a>
    </div>
  `
  const loadout = panel.querySelector('.loadout')!
  for (const entry of L1_LOADOUT) {
    const label = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.value = entry.id
    box.checked = selected.has(entry.id)
    label.append(box, document.createTextNode(`${entry.title} · ${entry.source}`))
    loadout.append(label)
  }
  const settings = document.createElement('p')
  settings.className = 'note'
  settings.textContent = `联网开关：${defaultNetworkMode()}（体验服开启在线）`
  panel.append(settings)
  main.append(panel)
  app.append(main)
  const audio = new AudioBus(localStorage)
  void audio.playLoop('/assets/audio/boot_menu.wav')
  const audioSettings = mountAudioSettings(app, audio)

  const chosen = () => normalizeLoadout([...loadout.querySelectorAll('input:checked')].map((node) => (node as HTMLInputElement).value))

  panel.querySelector('[data-new]')?.addEventListener('click', () => {
    clearIoSave(localStorage, IO_DEFAULTS.seed)
    sessionStorage.setItem(OPENING_KEY, '1')
    writeManifest(SESSION, { reset: true, loadout: chosen() })
    window.location.assign('/scene/io')
  })
  panel.querySelector('[data-continue]')?.addEventListener('click', () => {
    writeManifest(SESSION, { reset: false, loadout: chosen() })
    window.location.assign('/scene/io')
  })

  return () => {
    audioSettings.dispose()
    audio.dispose()
    app.innerHTML = ''
  }
}
