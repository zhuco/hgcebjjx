import {
  buildFixtureSourceProductId,
  resolveSourceIdentityTokenFromUrl,
  type SourcePlatform
} from '../../platform/sources/base-source-adapter'

const hostMatchers: Record<SourcePlatform, string[]> = {
  taobao: ['taobao'],
  pdd: ['yangkeduo', 'pinduoduo', 'pdd'],
  '1688': ['1688'],
  douyin: ['douyin']
}

export interface InspectedDetailUrlIdentity {
  sourcePlatform: SourcePlatform
  sourceExternalId: string
  sourceUrl: string
}

export function normalizeDetailSourceUrl(sourceUrl: string): string {
  let parsedUrl: URL
  try {
    parsedUrl = new URL(sourceUrl)
  } catch {
    throw new Error(`Invalid source URL: ${sourceUrl}`)
  }

  return parsedUrl.toString()
}

export function detectSourcePlatformFromDetailUrl(sourceUrl: string): SourcePlatform {
  const normalizedUrl = normalizeDetailSourceUrl(sourceUrl)
  const hostname = new URL(normalizedUrl).hostname.toLowerCase()

  for (const [sourcePlatform, tokens] of Object.entries(hostMatchers) as Array<[SourcePlatform, string[]]>) {
    if (tokens.some((token) => hostname.includes(token))) {
      return sourcePlatform
    }
  }

  throw new Error(`Unsupported source URL host: ${hostname}`)
}

export function inspectDetailSourceUrl(input: {
  sourceUrl: string
  sourcePlatform?: SourcePlatform
}): InspectedDetailUrlIdentity {
  const normalizedUrl = normalizeDetailSourceUrl(input.sourceUrl)
  const detectedPlatform = detectSourcePlatformFromDetailUrl(normalizedUrl)
  const sourcePlatform = input.sourcePlatform ?? detectedPlatform

  if (sourcePlatform !== detectedPlatform) {
    throw new Error(
      `Provided sourcePlatform "${sourcePlatform}" does not match source URL host for "${normalizedUrl}"`
    )
  }

  const sourceIdentityToken = resolveSourceIdentityTokenFromUrl(normalizedUrl)

  return {
    sourcePlatform,
    sourceExternalId: buildFixtureSourceProductId(sourcePlatform, sourceIdentityToken),
    sourceUrl: normalizedUrl
  }
}
