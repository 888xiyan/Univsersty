import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GAME_CONFIG } from '../src/app/GameConfig'

describe('alpha boundary', () => {
  it('版本是 0.1.0-alpha.8，通道是 alpha', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }
    expect(pkg.version).toBe('0.1.0-alpha.8')
    expect(GAME_CONFIG.version).toBe('0.1.0-alpha.8')
    expect(GAME_CONFIG.channel).toBe('alpha')
  })

  it('core 和 world 不引用 three', () => {
    const roots = ['src/core', 'src/world']
    const offenders: string[] = []
    for (const root of roots) {
      for (const file of walk(root)) {
        const text = readFileSync(file, 'utf8')
        if (text.includes("from 'three'") || text.includes('from "three"')) offenders.push(relative(process.cwd(), file))
      }
    }
    expect(offenders).toEqual([])
  })
})

function walk(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) files.push(...walk(path))
    else if (path.endsWith('.ts')) files.push(path)
  }
  return files
}
