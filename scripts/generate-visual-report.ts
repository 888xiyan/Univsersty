#!/usr/bin/env tsx
import { execSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import {
  formatReportHtml,
  formatReportMarkdown,
  type VisualBenchmarkReport,
} from '../src/visual/visualScoring'

function gitMeta(): { sha?: string; branch?: string } {
  try {
    return {
      sha: execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim(),
      branch: execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8' }).trim(),
    }
  } catch {
    return {}
  }
}

function loadReport(path: string): VisualBenchmarkReport {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as VisualBenchmarkReport
  if (raw.type !== 'visual-benchmark-report') throw new Error(`${path} 不是视觉基准报告`)
  const meta = { ...raw.meta, ...gitMeta() }
  return { ...raw, meta }
}

function compareMarkdown(reports: VisualBenchmarkReport[]): string {
  const lines = [
    '# 视觉基准对比汇总',
    '',
    `报告数：${reports.length} · 生成于 ${new Date().toISOString()}`,
    '',
    '| 路线 | 加权分 | 门禁 | standing | slow-walk | dive | build |',
    '|------|-------:|:----:|---------:|----------:|-----:|------:|',
  ]
  const sorted = [...reports].sort((a, b) => b.aggregate.weightedScore - a.aggregate.weightedScore)
  for (const report of sorted) {
    const byScenario = new Map(report.sessions.map((s) => [s.scenario, s.score]))
    lines.push(
      `| ${report.meta.strategyLabel} | **${report.aggregate.weightedScore}** | ${report.aggregate.gates.passed ? '✅' : '❌'} | ${byScenario.get('standing') ?? '—'} | ${byScenario.get('slow-walk') ?? '—'} | ${byScenario.get('dive') ?? '—'} | ${byScenario.get('build') ?? '—'} |`,
    )
  }
  lines.push('', '## 详情', '')
  for (const report of sorted) {
    lines.push(formatReportMarkdown(report), '\n---\n')
  }
  return lines.join('\n')
}

function emitOne(report: VisualBenchmarkReport, outDir: string, base: string): void {
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, `${base}.json`), `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync(join(outDir, `${base}.md`), `${formatReportMarkdown(report)}\n`)
  writeFileSync(join(outDir, `${base}.html`), formatReportHtml(report))
}

function main(): void {
  const args = process.argv.slice(2)
  if (args.length === 0) {
    console.error('用法: pnpm visual:report <report.json> [more.json ...] [--out dir]')
    process.exit(1)
  }
  const outIdx = args.indexOf('--out')
  const outDir = outIdx >= 0 ? resolve(args[outIdx + 1] ?? 'reports/visual') : resolve('reports/visual')
  const files = args.filter((a, i) => a !== '--out' && !(outIdx >= 0 && i === outIdx + 1))
  const reports = files.map((file) => {
    const report = loadReport(resolve(file))
    const base = basename(file).replace(/\.json$/i, '')
    emitOne(report, outDir, base)
    return report
  })

  if (reports.length > 1) {
    const compare = compareMarkdown(reports)
    writeFileSync(join(outDir, 'compare.md'), `${compare}\n`)
    console.log(`对比报告 → ${join(outDir, 'compare.md')}`)
  }
  console.log(`已写入 ${outDir}`)
}

main()