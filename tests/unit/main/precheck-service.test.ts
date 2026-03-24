import { describe, expect, it } from 'vitest'
import { gradePrecheckResult } from '../../../src/main/services/precheck/precheck-service'

describe('precheck grading', () => {
  it('returns green when category, images and required fields are complete', () => {
    const result = gradePrecheckResult({
      categoryMatched: true,
      requiredAttributesMissing: 0,
      mainImageReady: true,
      skuPriceReady: true,
      forbiddenWordsBlocked: false
    })

    expect(result.level).toBe('green')
    expect(result.summary).toContain('可直接发布')
    expect(result.recommendedActions).toEqual(['建议抽检主图与价格'])
  })

  it('returns yellow when only required attributes are missing', () => {
    const result = gradePrecheckResult({
      categoryMatched: true,
      requiredAttributesMissing: 2,
      mainImageReady: true,
      skuPriceReady: true,
      forbiddenWordsBlocked: false
    })

    expect(result.level).toBe('yellow')
    expect(result.recommendedActions).toContain('补齐 2 个必填属性')
  })

  it('returns red when forbidden words are blocked', () => {
    const result = gradePrecheckResult({
      categoryMatched: true,
      requiredAttributesMissing: 0,
      mainImageReady: true,
      skuPriceReady: true,
      forbiddenWordsBlocked: true
    })

    expect(result.level).toBe('red')
    expect(result.blockReasons).toContain('命中违禁词')
    expect(result.recommendedActions).toContain('修改标题或卖点文案')
  })
})
