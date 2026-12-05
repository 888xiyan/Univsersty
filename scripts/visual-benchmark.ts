#!/usr/bin/env tsx
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium, type Browser } from 'playwright'
import type { VisualBenchmarkReport } from '../src/visual/visualScoring'
import { formatReportMarkdown } from '../src/visual/visualScoring'

const HOST = process.env.VISUAL_BENCH_HOST ?? '127.0.0.1'
const PORT = Number(process.env.VISUAL_BENCH_PORT ?? 5173)
const BASE = `http://${HOST}:${PORT}`

interface RunOptions {
  strategy: string
  scenarios: string
  duration: number
  outDir: string
}

function parseArgs(): RunOptions {
  const args = process.argv.slice(2)
  const pick = (flag: string, fallback: string) => {
    const i = args.indexOf(flag)
    return i >= 0 ? (args[i + 1] ?? fallback) : fallback
  }
  return {
    strategy: pick('--strategy', 'vertex-color'),
    scenarios: pick('--scenarios', 'standing,slow-walk,dive,build'),
    duration: Number(pick('--duration', '10')),
    outDir: resolve(pick('--out', 'reports/visual')),
  }
}

async function waitForServer(url: string, timeoutMs = 60_000): Promise<void> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url)
      if (res.ok) return
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  throw new Error(`开发服未在 ${timeoutMs}ms 内就绪: ${url}`)
}

function spawnVite(): ReturnType<typeof spawn> {
  return spawn('pnpm', ['dev', '--host', HOST, '--port', String(PORT)], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: true,
  })
}

async function runBench(browser: Browser, opts: RunOptions): Promise<VisualBenchmarkReport> {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })
  const url = `${BASE}/scene/io?visualAuto=1&strategy=${encodeURIComponent(opts.strategy)}&scenarios=${opts.scenarios}&duration=${opts.duration}&story=0&audio=0`
  console.log(`打开 ${url}`)
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 120_000 })
  await page.waitForFunction(() => window.__VISUAL_BENCH__?.status === 'done', undefined, {
    timeout: (opts.duration * opts.scenarios.split(',').length + 30) * 1000,
  })
  const state = await page.evaluate(() => window.__VISUAL_BENCH__)
  if (!state?.report) throw new Error(state?.error ?? '基准未完成且无报告')
  await page.close()
  return state.report as VisualBenchmarkReport
}

async function main(): Promise<void> {
  const opts = parseArgs()
  mkdirSync(opts.outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const base = `io-${opts.strategy}-${stamp}`

  const ownServer = !process.env.VISUAL_BENCH_URL
  let vite: ReturnType<typeof spawnVite> | null = null
  if (ownServer) {
    vite = spawnVite()
    await waitForServer(BASE)
  } else {
    await waitForServer(process.env.VISUAL_BENCH_URL!)
  }

  const browser = await chromium.launch({ headless: true })
  try {
    const report = await runBench(browser, opts)
    const jsonPath = join(opts.outDir, `${base}.json`)
    const mdPath = join(opts.outDir, `${base}.md`)
    writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`)
    writeFileSync(mdPath, `${formatReportMarkdown(report)}\n`)
    console.log(`JSON → ${jsonPath}`)
    console.log(`Markdown → ${mdPath}`)
    console.log(`加权得分 ${report.aggregate.weightedScore} · 门禁 ${report.aggregate.gates.passed ? '通过' : '未通过'}`)
  } finally {
    await browser.close()
    if (vite) vite.kill('SIGTERM')
  }
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})