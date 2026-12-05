#!/usr/bin/env tsx
import { execSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { isProtagonistSession, type ProtagonistSession } from '../src/app/feedback/ProtagonistSessionLog'
import { compareWalk } from '../src/app/feedback/protagonistAnalyze'
import { recordIoBaseline } from '../src/app/feedback/protagonistBaseline'

function gitMeta(): { sha: string; branch: string } {
  try {
    return {
      sha: execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim(),
      branch: execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim(),
    }
  } catch {
    return { sha: 'unknown', branch: 'unknown' }
  }
}

function loadSession(path: string): ProtagonistSession {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isProtagonistSession(parsed)) throw new Error(`${path} 不是步行会话`)
  return parsed
}

function collect(paths: string[]): string[] {
  const files: string[] = []
  for (const path of paths) {
    const full = resolve(path)
    if (statSync(full).isDirectory()) {
      for (const name of readdirSync(full)) {
        if (name.endsWith('.json')) files.push(join(full, name))
      }
    } else files.push(full)
  }
  return files
}

function writeCompare(sessions: ProtagonistSession[], outDir: string): void {
  mkdirSync(outDir, { recursive: true })
  const markdown = `${compareWalk(sessions)}\n`
  const target = join(outDir, 'compare-walk.md')
  writeFileSync(target, markdown)
  console.log(markdown)
  console.log(`对比报告 → ${target}`)
}

function recordBaseline(outDir: string): void {
  const git = gitMeta()
  mkdirSync(outDir, { recursive: true })
  const sessions = [1, 2, 3].map((trial) => {
    const session = recordIoBaseline(trial)
    session.meta.gitSha = git.sha
    session.meta.branch = git.branch
    const file = join(outDir, `${session.round.id}.json`)
    writeFileSync(file, `${JSON.stringify(session, null, 2)}\n`)
    console.log(`基线 → ${file} · ${session.frames.length} 帧`)
    return session
  })
  writeCompare(sessions, outDir)
}

function main(): void {
  const args = process.argv.slice(2)
  const outIdx = args.indexOf('--out')
  const outDir = resolve(outIdx >= 0 ? (args[outIdx + 1] ?? 'reports/protagonist') : 'reports/protagonist')
  if (args.includes('--record-baseline')) {
    recordBaseline(outDir)
    return
  }
  const files = collect(
    args.filter((arg, index) => arg !== '--compare' && arg !== '--out' && !(outIdx >= 0 && index === outIdx + 1) && !arg.startsWith('--')),
  )
  if (files.length === 0) {
    console.error('用法: pnpm protagonist:analyze <session.json> [more.json ...] [--compare] [--out dir]')
    console.error('      pnpm protagonist:analyze --record-baseline [--out reports/protagonist]')
    process.exit(1)
  }
  const sessions = files.map(loadSession)
  if (sessions.length > 1 || args.includes('--compare')) writeCompare(sessions, outDir)
  else {
    const gate = compareWalk(sessions)
    console.log(gate)
  }
  for (const file of files) console.log(`已读 ${basename(file)}`)
}

main()
