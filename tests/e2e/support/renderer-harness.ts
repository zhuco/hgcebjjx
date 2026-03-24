import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import type { Page } from '@playwright/test'

const BUILD_LOCK_DIR = join(process.cwd(), '.e2e-build-lock')
const BUILD_OUTPUTS = [join(process.cwd(), 'out', 'main', 'index.js'), join(process.cwd(), 'out', 'renderer', 'index.html')]
const BUILD_INPUTS = [
  join(process.cwd(), 'src'),
  join(process.cwd(), 'package.json'),
  join(process.cwd(), 'electron.vite.config.ts')
]

let buildChecked = false

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })
}

function resolveContentType(filePath: string): string {
  if (filePath.endsWith('.html')) return 'text/html; charset=utf-8'
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) return 'text/javascript; charset=utf-8'
  if (filePath.endsWith('.css')) return 'text/css; charset=utf-8'
  if (filePath.endsWith('.json')) return 'application/json; charset=utf-8'
  if (filePath.endsWith('.svg')) return 'image/svg+xml'
  if (filePath.endsWith('.png')) return 'image/png'
  if (filePath.endsWith('.jpg') || filePath.endsWith('.jpeg')) return 'image/jpeg'
  if (filePath.endsWith('.woff2')) return 'font/woff2'
  return 'application/octet-stream'
}

function hasBuildOutputs() {
  return BUILD_OUTPUTS.every((filePath) => existsSync(filePath))
}

function getLatestModifiedTimeMs(path: string): number {
  if (!existsSync(path)) {
    return 0
  }

  const stats = statSync(path)
  if (!stats.isDirectory()) {
    return stats.mtimeMs
  }

  return readdirSync(path).reduce((latest, entry) => {
    return Math.max(latest, getLatestModifiedTimeMs(join(path, entry)))
  }, stats.mtimeMs)
}

function hasFreshBuildOutputs() {
  if (!hasBuildOutputs()) {
    return false
  }

  const newestInputTime = BUILD_INPUTS.reduce((latest, path) => {
    return Math.max(latest, getLatestModifiedTimeMs(path))
  }, 0)

  return BUILD_OUTPUTS.every((filePath) => statSync(filePath).mtimeMs >= newestInputTime)
}

export async function ensureBuiltArtifacts() {
  if (buildChecked && hasFreshBuildOutputs()) {
    return
  }

  if (hasFreshBuildOutputs()) {
    buildChecked = true
    return
  }

  const deadline = Date.now() + 120_000

  for (;;) {
    try {
      mkdirSync(BUILD_LOCK_DIR)
      break
    } catch (error) {
      const nodeError = error as NodeJS.ErrnoException
      if (nodeError.code !== 'EEXIST') {
        throw error
      }

      if (hasFreshBuildOutputs()) {
        buildChecked = true
        return
      }

      if (Date.now() >= deadline) {
        throw new Error('Timed out waiting for shared E2E build lock')
      }

      await sleep(100)
    }
  }

  try {
    if (!hasFreshBuildOutputs()) {
      execSync('npm run build', { cwd: process.cwd(), stdio: 'inherit' })
    }
    buildChecked = true
  } finally {
    rmSync(BUILD_LOCK_DIR, { recursive: true, force: true })
  }
}

export async function startStaticRendererServer(rootDir: string): Promise<{ origin: string; close: () => Promise<void> }> {
  const normalizedRoot = rootDir.replace(/[\\/]+$/, '')
  const server: Server = createServer((request, response) => {
    const requestUrl = request.url ?? '/'
    const urlPath = decodeURIComponent(new URL(requestUrl, 'http://127.0.0.1').pathname)
    const relativePath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
    const filePath = join(normalizedRoot, relativePath)
    const safePrefix = normalizedRoot.toLowerCase()
    if (!filePath.toLowerCase().startsWith(safePrefix)) {
      response.writeHead(403).end('Forbidden')
      return
    }

    try {
      const stats = statSync(filePath)
      const finalPath = stats.isDirectory() ? join(filePath, 'index.html') : filePath
      const file = readFileSync(finalPath)
      response.writeHead(200, { 'content-type': resolveContentType(finalPath) })
      response.end(file)
    } catch {
      response.writeHead(404).end('Not Found')
    }
  })

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind renderer static server')
  }

  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error)
            return
          }
          resolve()
        })
      })
    }
  }
}

export async function installCaptureBridge(
  page: Page,
  invoke: (channel: string, payload?: unknown) => Promise<unknown>
) {
  await page.exposeFunction('__captureIpcInvoke', invoke)
  await page.addInitScript(() => {
    const scopedWindow = window as unknown as {
      __captureIpcInvoke: (channel: string, payload?: unknown) => Promise<unknown>
      captureBridge: {
        submitCapture: (payload: unknown) => Promise<unknown>
        listCaptureHistory: () => Promise<unknown>
        previewBatchCapture: (payload: unknown) => Promise<unknown>
        submitBatchCapture: (payload: unknown) => Promise<unknown>
      }
    }

    const invokeChannel = (channel: string, payload?: unknown) =>
      scopedWindow.__captureIpcInvoke(channel, payload)

    scopedWindow.captureBridge = {
      submitCapture: (payload: unknown) => invokeChannel('capture:submit', payload),
      listCaptureHistory: () => invokeChannel('capture:list-history'),
      previewBatchCapture: (payload: unknown) => invokeChannel('capture:preview-batch', payload),
      submitBatchCapture: (payload: unknown) => invokeChannel('capture:submit-batch', payload)
    }
  })
}
