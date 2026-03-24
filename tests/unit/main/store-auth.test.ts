import { describe, expect, it } from 'vitest'
import { decryptToken, encryptToken } from '../../../src/main/security/safe-storage'
import { createDouyinAuthService } from '../../../src/main/platform/targets/douyin/douyin-auth-service'
import { createPddAuthService } from '../../../src/main/platform/targets/pdd/pdd-auth-service'

describe('safe token storage', () => {
  it('round-trips access tokens', () => {
    const encrypted = encryptToken('token-123')
    expect(decryptToken(encrypted)).toBe('token-123')
  })
})

describe('target auth service stubs', () => {
  it('builds authorize URLs and exposes predictable status', async () => {
    const pdd = createPddAuthService()
    const douyin = createDouyinAuthService()

    const pddUrl = await pdd.getAuthorizeUrl('store-1')
    const douyinUrl = await douyin.getAuthorizeUrl('store-2')
    const pddStatus = await pdd.getStatus('store-1')
    const douyinStatus = await douyin.getStatus('store-2')

    expect(pddUrl).toContain('store-1')
    expect(douyinUrl).toContain('store-2')
    expect(['valid', 'expiring', 'expired']).toContain(pddStatus)
    expect(['valid', 'expiring', 'expired']).toContain(douyinStatus)
  })

  it('returns ISO expiry values from refresh calls', async () => {
    const pdd = createPddAuthService()
    const douyin = createDouyinAuthService()

    const pddRefresh = await pdd.refresh('store-1')
    const douyinRefresh = await douyin.refresh('store-2')

    expect(Number.isNaN(Date.parse(pddRefresh.expiresAt))).toBe(false)
    expect(Number.isNaN(Date.parse(douyinRefresh.expiresAt))).toBe(false)
  })
})
