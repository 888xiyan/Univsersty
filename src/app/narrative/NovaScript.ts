export interface NovaLine {
  id: string
  trigger: string
  speaker: string
  text: string
}

export function parseNovaScript(input: unknown): NovaLine[] {
  if (!input || typeof input !== 'object') throw new Error('Nova 脚本不是对象')
  const record = input as { speaker?: unknown; lines?: unknown }
  if (!Array.isArray(record.lines)) throw new Error('Nova 脚本缺少 lines')
  return record.lines.map((line) => {
    const row = line as { id?: unknown; trigger?: unknown; speaker?: unknown; text?: unknown }
    const speaker = typeof row.speaker === 'string' ? row.speaker : record.speaker
    if (speaker !== 'Nova') throw new Error('Nova 台词的 speaker 必须是 Nova')
    if (typeof row.id !== 'string' || typeof row.trigger !== 'string' || typeof row.text !== 'string') {
      throw new Error('Nova 台词缺少 id、trigger 或 text')
    }
    return { id: row.id, trigger: row.trigger, speaker, text: row.text }
  })
}

/** 同一个触发只说一次，按脚本顺序取第一条还没说过的。 */
export class NovaCue {
  private readonly said = new Set<string>()

  constructor(readonly lines: readonly NovaLine[]) {}

  fire(trigger: string): NovaLine | null {
    const line = this.lines.find((entry) => entry.trigger === trigger && !this.said.has(entry.id))
    if (!line) return null
    this.said.add(line.id)
    return line
  }
}
