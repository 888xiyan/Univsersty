import { writeStageSettings } from '../app/stageSettings'
import type { AudioBus } from './AudioBus'

/** 音量、静音、木星穹顶和薄大气。Boot 可以不传天空开关。 */
export function mountAudioSettings(
  parent: HTMLElement,
  bus: AudioBus,
  hooks?: { jupiter?: (on: boolean) => void; haze?: (on: boolean) => void },
): { dispose(): void } {
  const root = document.createElement('div')
  root.className = 'audio-settings'
  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.textContent = '声音'
  const panel = document.createElement('div')
  panel.className = 'audio-panel'
  panel.hidden = true
  const volume = document.createElement('input')
  volume.type = 'range'
  volume.min = '0'
  volume.max = '1'
  volume.step = '0.05'
  volume.value = String(bus.settings.volume)
  const mute = document.createElement('input')
  mute.type = 'checkbox'
  mute.checked = bus.settings.muted
  panel.append(field('音量', volume), field('静音', mute))
  if (hooks?.jupiter) {
    const jupiter = document.createElement('input')
    jupiter.type = 'checkbox'
    jupiter.checked = bus.settings.jupiter
    jupiter.addEventListener('change', () => {
      bus.settings.jupiter = jupiter.checked
      writeStageSettings(localStorage, bus.settings)
      hooks.jupiter?.(jupiter.checked)
    })
    panel.append(field('木星', jupiter))
  }
  if (hooks?.haze) {
    const haze = document.createElement('input')
    haze.type = 'checkbox'
    haze.checked = bus.settings.haze
    haze.addEventListener('change', () => {
      bus.settings.haze = haze.checked
      writeStageSettings(localStorage, bus.settings)
      hooks.haze?.(haze.checked)
    })
    panel.append(field('大气', haze))
  }
  volume.addEventListener('input', () => bus.setVolume(Number(volume.value)))
  mute.addEventListener('change', () => bus.setMuted(mute.checked))
  toggle.addEventListener('click', () => {
    panel.hidden = !panel.hidden
  })
  root.append(toggle, panel)
  parent.append(root)
  return {
    dispose() {
      root.remove()
    },
  }
}

function field(label: string, input: HTMLElement): HTMLLabelElement {
  const row = document.createElement('label')
  row.append(document.createTextNode(label), input)
  return row
}
