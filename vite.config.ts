import { execSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vitest/config'
import { buildInfoPayload } from './src/app/buildInfo'

function buildInfo(): Plugin {
  return {
    name: 'univsersty-build-info',
    apply: 'build',
    closeBundle() {
      const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
      let sha = 'unknown'
      try {
        sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
      } catch {
        sha = 'unknown'
      }
      const payload = buildInfoPayload(pkg.version, sha, new Date().toISOString())
      writeFileSync('dist/build-info.json', `${JSON.stringify(payload, null, 2)}\n`)
    },
  }
}

export default defineConfig({
  plugins: [buildInfo()],
  server: { port: 5173 },
  preview: { port: 4173 },
  build: { target: 'es2022', sourcemap: true },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})
