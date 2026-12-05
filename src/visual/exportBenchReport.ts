import { formatReportHtml, formatReportMarkdown, type VisualBenchmarkReport } from './visualScoring'

export function downloadBenchArtifacts(report: VisualBenchmarkReport, prefix = 'visual-benchmark'): void {
  const stamp = Date.now()
  downloadBlob(`${prefix}-${stamp}.json`, JSON.stringify(report, null, 2), 'application/json')
  downloadBlob(`${prefix}-${stamp}.md`, formatReportMarkdown(report), 'text/markdown;charset=utf-8')
  downloadBlob(`${prefix}-${stamp}.html`, formatReportHtml(report), 'text/html;charset=utf-8')
}

function downloadBlob(filename: string, body: string, mime: string): void {
  const blob = new Blob([body], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}