import { mkdirSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'

export const IMAGE_DOWNLOAD_TASK_TYPE = 'image-download'

export interface RunImageDownloadTaskInput {
  sourcePlatform: string
  sourceProductId: string
  imageUrl: string
  imageRootPath: string
  index: number
}

function safeFileStem(input: string): string {
  return input.replace(/[^a-zA-Z0-9-_]/g, '_').slice(0, 80)
}

function deriveExtension(imageUrl: string): string {
  try {
    const parsed = new URL(imageUrl)
    const maybeExt = extname(parsed.pathname)
    return maybeExt || '.jpg'
  } catch {
    return '.jpg'
  }
}

export async function runImageDownloadTask(input: RunImageDownloadTaskInput): Promise<string> {
  mkdirSync(input.imageRootPath, { recursive: true })

  const ext = deriveExtension(input.imageUrl)
  const imageName = `${safeFileStem(input.sourcePlatform)}-${safeFileStem(input.sourceProductId)}-${input.index}${ext}`
  const outputPath = join(input.imageRootPath, imageName)
  const now = new Date().toISOString()

  // Stage-1 fixture mode: use deterministic local files instead of remote fetch.
  writeFileSync(
    outputPath,
    JSON.stringify(
      {
        mode: 'fixture',
        sourceUrl: input.imageUrl,
        sourcePlatform: input.sourcePlatform,
        sourceProductId: input.sourceProductId,
        createdAt: now,
        filename: basename(outputPath)
      },
      null,
      2
    ),
    'utf8'
  )

  return outputPath
}
