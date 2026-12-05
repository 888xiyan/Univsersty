export class PointerInput {
  private readonly keys = new Set<string>()
  private readonly pressed = new Set<string>()
  private lookX = 0
  private lookY = 0
  private readonly clicks = new Map<number, number>()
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
  private readonly onMouseDown = (event: MouseEvent) => {
    if (event.button === 2) event.preventDefault()
    if (event.target !== this.canvas && document.pointerLockElement !== this.canvas) return
    this.clicks.set(event.button, (this.clicks.get(event.button) ?? 0) + 1)
  }
  private readonly onContext = (event: Event) => {
    event.preventDefault()
  }

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('mousemove', this.onMouseMove)
    window.addEventListener('mousedown', this.onMouseDown)
    canvas.addEventListener('click', this.onClick)
    canvas.addEventListener('contextmenu', this.onContext)
  }

  down(code: string): boolean {
    return this.keys.has(code)
  }

  consumePress(code: string): boolean {
    if (!this.pressed.has(code)) return false
    this.pressed.delete(code)
    return true
  }

  consumeClick(button: number): boolean {
    const count = this.clicks.get(button) ?? 0
    if (count <= 0) return false
    if (count === 1) this.clicks.delete(button)
    else this.clicks.set(button, count - 1)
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
    window.removeEventListener('mousedown', this.onMouseDown)
    this.canvas.removeEventListener('click', this.onClick)
    this.canvas.removeEventListener('contextmenu', this.onContext)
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
  'KeyB',
  'Digit1',
  'Digit2',
  'Digit3',
  'Digit4',
  'KeyV',
  'Escape',
  'KeyF',
  'KeyG',
  'KeyH',
  'KeyT',
  'KeyN',
  'KeyR',
  'KeyM',
  'F8',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
])
