import { bindNamed, saveBindings, type BindingStore } from './storyBindings'
import { StoryError } from './StoryError'
import { StoryRegistry, type StoryKind } from './StoryRegistry'

/** 剧情模式：给盒子起 storyId。Esc 打开，名字写入和木卫一共用的存档。 */
export class StoryModePanel {
  readonly root: HTMLFormElement
  isOpen = false
  private readonly list: HTMLElement
  private readonly status: HTMLElement
  private readonly idInput: HTMLInputElement
  private readonly containerInput: HTMLInputElement
  private readonly kindInput: HTMLSelectElement

  constructor(
    parent: HTMLElement,
    private readonly registry: StoryRegistry,
    private readonly store: BindingStore,
    private readonly onFeedback: () => void,
  ) {
    this.root = document.createElement('form')
    this.root.className = 'story-mode'
    this.root.hidden = true
    this.root.innerHTML = `
      <h2>剧情模式</h2>
      <p class="note">给盒子、载具或锚点起 storyId。脚本只认这个名字。</p>
      <ul class="story-list"></ul>
      <label>storyId<input name="storyId" autocomplete="off" placeholder="Io_Surface" /></label>
      <label>容器<input name="containerId" autocomplete="off" placeholder="io-surface" /></label>
      <label>类型<select name="kind">
        <option value="anchor">锚点</option>
        <option value="ship">载具</option>
        <option value="box">盒子</option>
        <option value="actor">角色</option>
      </select></label>
      <p class="story-status"></p>
      <div class="boot-actions">
        <button type="button" data-bind>命名</button>
        <button type="button" data-feedback>反馈问题</button>
        <button type="button" data-close>关闭</button>
      </div>
    `
    this.list = this.root.querySelector('.story-list')!
    this.status = this.root.querySelector('.story-status')!
    this.idInput = this.root.querySelector('input[name="storyId"]')!
    this.containerInput = this.root.querySelector('input[name="containerId"]')!
    this.kindInput = this.root.querySelector('select[name="kind"]')!
    this.root.querySelector('[data-bind]')?.addEventListener('click', () => this.commit())
    this.root.querySelector('[data-feedback]')?.addEventListener('click', () => {
      this.close()
      this.onFeedback()
    })
    this.root.querySelector('[data-close]')?.addEventListener('click', () => this.close())
    parent.append(this.root)
    this.render()
  }

  toggle(): void {
    if (this.isOpen) this.close()
    else this.open()
  }

  open(): void {
    this.isOpen = true
    this.root.hidden = false
    this.render()
  }

  close(): void {
    this.isOpen = false
    this.root.hidden = true
  }

  dispose(): void {
    this.root.remove()
  }

  private commit(): void {
    const storyId = this.idInput.value.trim()
    const containerId = this.containerInput.value.trim()
    const kind = this.kindInput.value as StoryKind
    try {
      bindNamed(this.registry, storyId, containerId, kind)
      saveBindings(this.store, this.registry.list())
      this.status.textContent = `已命名 ${storyId}`
      this.render()
    } catch (error) {
      this.status.textContent = error instanceof StoryError ? error.message : '命名失败'
    }
  }

  private render(): void {
    this.list.replaceChildren()
    for (const row of this.registry.list()) {
      const item = document.createElement('li')
      const label = document.createElement('span')
      label.textContent = `${row.storyId} · ${row.kind} · ${row.containerId}`
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.textContent = '解除'
      remove.addEventListener('click', () => {
        this.registry.unbind(row.storyId)
        saveBindings(this.store, this.registry.list())
        this.render()
      })
      item.append(label, remove)
      this.list.append(item)
    }
  }
}
