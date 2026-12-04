export class PointerInput {
  private readonly keys = new Set<string>()
  private readonly pressed = new Set<string>()
  private lookX = 0
  private lookY = 0
  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (!this.keys.has(event.code)) this.pressed.add(event.code)
    this.keys.add(event.code)
    if (HANDLED.has(event.code)) event.preventDefault()
  }
  private readonly onKeyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code)
  }
  private readonly onMouseMove = (event: MouseEvent) => {
    if (document.pointerLockElement !== this.canvas) return
    this.lookX += event.movementX
    this.lookY += event.movementY
  }
  private readonly onClick = () => {
    if (document.pointerLockElement !== this.canvas) this.canvas.requestPointerLock()
  }

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('mousemove', this.onMouseMove)
    canvas.addEventListener('click', this.onClick)
  }

  down(code: string): boolean {
    return this.keys.has(code)
  }

  consumePress(code: string): boolean {
    if (!this.pressed.has(code)) return false
    this.pressed.delete(code)
    return true
  }

  consumeLook(): { x: number; y: number } {
    const look = { x: this.lookX, y: this.lookY }
    this.lookX = 0
    this.lookY = 0
    return look
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('mousemove', this.onMouseMove)
    this.canvas.removeEventListener('click', this.onClick)
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }
}

const HANDLED = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'KeyC',
  'KeyF',
  'KeyG',
  'KeyN',
  'KeyR',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
])
