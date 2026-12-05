import { StoryError } from './StoryError'

export interface StoryNode {
  tag: string
  attrs: Record<string, string>
  text: string
  children: StoryNode[]
}

const ROOT_CHILDREN = new Set(['when', 'slot', 'timeline'])
const STEP_TAGS = new Set(['narrator', 'camera', 'wait-for', 'objective', 'box-action', 'wait'])

/** 白名单 HTML。浏览器里先用 DOMParser 丢掉 script / on*，再收成同一棵标签树。 */
export function parseStoryHtml(html: string): StoryNode {
  rejectUnsafe(html)
  const root = typeof DOMParser !== 'undefined' ? fromDom(html) : fromMarkup(html)
  if (root.tag !== 'story') throw new StoryError('缺少 <story>')
  assertTree(root)
  return root
}

export function storyIdsIn(node: StoryNode, into = new Set<string>()): Set<string> {
  for (const key of ['box', 'target-box']) {
    const value = node.attrs[key]
    if (value) into.add(value)
  }
  for (const child of node.children) storyIdsIn(child, into)
  return into
}

function rejectUnsafe(html: string): void {
  if (/<script[\s/>]/i.test(html) || /\son(?!ce\b)[a-z0-9_-]*\s*=/i.test(html)) {
    throw new StoryError('脚本含有不允许的标记')
  }
  if (typeof DOMParser === 'undefined') return
  const doc = new DOMParser().parseFromString(html, 'text/html')
  if (doc.querySelector('script, iframe, object, embed')) throw new StoryError('脚本含有不允许的标记')
  const walk = (el: Element) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on') && name !== 'once') throw new StoryError('脚本含有不允许的标记')
    }
    for (const child of [...el.children]) walk(child)
  }
  if (doc.body) walk(doc.body)
}

function assertTree(root: StoryNode): void {
  for (const child of root.children) {
    if (!ROOT_CHILDREN.has(child.tag)) throw new StoryError(`未知标签: ${child.tag}`)
    if (child.tag === 'when' || child.tag === 'timeline') {
      for (const step of child.children) {
        if (!STEP_TAGS.has(step.tag)) throw new StoryError(`未知标签: ${step.tag}`)
        if (step.children.length > 0) throw new StoryError(`未知标签: ${step.children[0]!.tag}`)
      }
    } else if (child.children.length > 0) {
      throw new StoryError(`未知标签: ${child.children[0]!.tag}`)
    }
  }
}

function fromDom(html: string): StoryNode {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const story = doc.querySelector('story')
  if (!story) throw new StoryError('缺少 <story>')
  return elementNode(story)
}

function elementNode(el: Element): StoryNode {
  const attrs: Record<string, string> = {}
  for (const attr of [...el.attributes]) attrs[attr.name] = attr.value
  const children: StoryNode[] = []
  let text = ''
  for (const child of [...el.childNodes]) {
    if (child.nodeType === 3) text += child.textContent ?? ''
    else if (child.nodeType === 1) children.push(elementNode(child as Element))
  }
  return { tag: el.tagName.toLowerCase(), attrs, text: text.trim(), children }
}

function fromMarkup(html: string): StoryNode {
  const source = html.replace(/<!--[\s\S]*?-->/g, '')
  const cursor = { n: 0 }
  skipWs(source, cursor)
  const root = readElement(source, cursor)
  if (!root) throw new StoryError('缺少 <story>')
  return root
}

function readElement(source: string, cursor: { n: number }): StoryNode | null {
  skipWs(source, cursor)
  if (source[cursor.n] !== '<') return null
  if (source.startsWith('</', cursor.n)) return null
  cursor.n += 1
  const tag = readName(source, cursor)
  const attrs = readAttrs(source, cursor)
  skipWs(source, cursor)
  let selfClosing = false
  if (source[cursor.n] === '/') {
    selfClosing = true
    cursor.n += 1
  }
  if (source[cursor.n] !== '>') throw new StoryError(`标签没有结束: ${tag}`)
  cursor.n += 1
  if (selfClosing) return { tag, attrs, text: '', children: [] }
  const children: StoryNode[] = []
  let text = ''
  while (cursor.n < source.length) {
    if (source.startsWith(`</${tag}`, cursor.n) && /[\s>]/.test(source[cursor.n + tag.length + 2] ?? '')) {
      cursor.n += tag.length + 2
      while (cursor.n < source.length && source[cursor.n] !== '>') cursor.n += 1
      cursor.n += 1
      break
    }
    if (source[cursor.n] === '<') {
      const child = readElement(source, cursor)
      if (child) children.push(child)
      else break
    } else {
      const start = cursor.n
      while (cursor.n < source.length && source[cursor.n] !== '<') cursor.n += 1
      text += source.slice(start, cursor.n)
    }
  }
  return { tag, attrs, text: text.trim(), children }
}

function readAttrs(source: string, cursor: { n: number }): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (;;) {
    skipWs(source, cursor)
    const ch = source[cursor.n]
    if (!ch || ch === '>' || ch === '/') break
    const name = readName(source, cursor)
    skipWs(source, cursor)
    if (source[cursor.n] !== '=') throw new StoryError(`属性缺少取值: ${name}`)
    cursor.n += 1
    skipWs(source, cursor)
    attrs[name] = readValue(source, cursor)
  }
  return attrs
}

function readValue(source: string, cursor: { n: number }): string {
  const quote = source[cursor.n]
  if (quote === '"' || quote === "'") {
    cursor.n += 1
    const start = cursor.n
    while (cursor.n < source.length && source[cursor.n] !== quote) cursor.n += 1
    const value = source.slice(start, cursor.n)
    cursor.n += 1
    return value
  }
  const start = cursor.n
  while (cursor.n < source.length && !/[\s>/"']/.test(source[cursor.n] ?? '')) cursor.n += 1
  return source.slice(start, cursor.n)
}

function readName(source: string, cursor: { n: number }): string {
  const start = cursor.n
  while (cursor.n < source.length && /[A-Za-z0-9_:-]/.test(source[cursor.n] ?? '')) cursor.n += 1
  const name = source.slice(start, cursor.n).toLowerCase()
  if (!name) throw new StoryError('读到空标签')
  return name
}

function skipWs(source: string, cursor: { n: number }): void {
  while (cursor.n < source.length && /\s/.test(source[cursor.n] ?? '')) cursor.n += 1
}
