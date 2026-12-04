import { Quat, Vec3 } from '../../core/math64'
import { formatAttitude, readAttitude } from './attitude'

const PIXELS_PER_DEGREE = 2.4
const LADDER = [10, 20, 30, 40, 50, -10, -20, -30, -40, -50]
const SCALE = [0, 10, 20, 30, 45, 60, -10, -20, -30, -45, -60]

/** 屏幕上的人工地平仪。飞机符号固定，天地球随载具俯仰和坡度动。 */
export class HorizonIndicator {
  readonly root: HTMLElement
  private readonly roll: HTMLElement
  private readonly shift: HTMLElement
  private readonly index: HTMLElement
  private readonly readout: HTMLElement

  constructor(parent: HTMLElement, visible: boolean) {
    this.root = document.createElement('div')
    this.root.className = 'horizon'
    const dial = document.createElement('div')
    dial.className = 'horizon-dial'
    const bezel = document.createElement('div')
    bezel.className = 'horizon-bezel'
    this.roll = document.createElement('div')
    this.roll.className = 'horizon-roll'
    this.shift = document.createElement('div')
    this.shift.className = 'horizon-shift'
    const sky = document.createElement('div')
    sky.className = 'horizon-sky'
    const ground = document.createElement('div')
    ground.className = 'horizon-ground'
    const line = document.createElement('div')
    line.className = 'horizon-line'
    this.shift.append(sky, ground, line)
    for (const degrees of LADDER) {
      const mark = document.createElement('div')
      mark.className = 'horizon-mark'
      mark.dataset.step = String(Math.abs(degrees))
      mark.style.transform = `translateY(${-degrees * PIXELS_PER_DEGREE}px)`
      const label = document.createElement('span')
      label.textContent = String(Math.abs(degrees))
      mark.append(label)
      this.shift.append(mark)
    }
    this.roll.append(this.shift)
    const scale = document.createElement('div')
    scale.className = 'horizon-scale'
    for (const degrees of SCALE) {
      const tick = document.createElement('i')
      tick.style.transform = `rotate(${degrees}deg)`
      if (degrees % 30 === 0) tick.className = 'major'
      scale.append(tick)
    }
    this.index = document.createElement('div')
    this.index.className = 'horizon-index'
    const caret = document.createElement('i')
    this.index.append(caret)
    const aircraft = document.createElement('div')
    aircraft.className = 'horizon-aircraft'
    bezel.append(this.roll)
    dial.append(bezel, scale, this.index, aircraft)
    this.readout = document.createElement('div')
    this.readout.className = 'horizon-readout'
    this.root.append(dial, this.readout)
    parent.append(this.root)
    this.setVisible(visible)
    this.apply(0, 0)
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('is-hidden', !visible)
  }

  update(rotation: Quat, worldUp: Vec3): void {
    if (this.root.classList.contains('is-hidden')) return
    const attitude = readAttitude(rotation, worldUp)
    this.apply((attitude.pitch * 180) / Math.PI, (attitude.bank * 180) / Math.PI)
    this.readout.textContent = formatAttitude(attitude)
  }

  dispose(): void {
    this.root.remove()
  }

  private apply(pitchDegrees: number, bankDegrees: number): void {
    this.roll.style.transform = `rotate(${-bankDegrees}deg)`
    this.shift.style.transform = `translateY(${pitchDegrees * PIXELS_PER_DEGREE}px)`
    this.index.style.transform = `rotate(${bankDegrees}deg)`
  }
}
