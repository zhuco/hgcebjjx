# 商品列表批量采集 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在采集中心交付“双入口批量采集工作台”，支持列表页 URL 和多商品 URL 粘贴预览，支持统一重复规则，并将有效条目异步转为现有 `capture` 任务执行。

**Architecture:** 以现有单商品采集链路为主干，在主进程新增批量预览与批量提交服务，在渲染层新增批量工作台组件。列表页解析新增独立 discovery adapter，详情采集仍复用现有 `capture-task.ts` 与平台 `SourceCaptureService`。重复项采用 `skip / overwrite` 规则，其中 `overwrite` 复用既有 `source_product / product` 主记录并遵守人工锁定字段约束。

**Tech Stack:** Electron、TypeScript、React 19、Ant Design 6、React Query 5、Vitest、Playwright、Drizzle ORM、SQLite

---

## File Structure

### 合同与边界

- Modify: `src/main/ipc/contracts/capture.ts`
  - 新增批量预览 / 提交 IPC 通道与类型
- Modify: `src/preload/index.ts`
  - 暴露新的 `captureBridge` 方法
- Modify: `src/renderer/src/vite-env.d.ts`
  - 补齐 `window.captureBridge` 的类型

### 主进程批量采集核心

- Create: `src/main/services/batch-capture/batch-capture-session-store.ts`
  - 主进程内存会话缓存
- Create: `src/main/services/batch-capture/detail-url-identity.ts`
  - 多 URL 模式的 URL 规范化、平台识别、来源商品 ID 提取
- Create: `src/main/services/batch-capture/duplicate-detection-service.ts`
  - 基于 `平台 + 来源商品 ID` 检测已存在来源商品 / 标准商品
- Create: `src/main/services/batch-capture/batch-capture-preview-service.ts`
  - 负责生成 `BatchCapturePreviewSession`
- Create: `src/main/services/batch-capture/batch-capture-submit-service.ts`
  - 负责批量入队和返回会话摘要
- Modify: `src/main/services/internal-capture-store.ts`
  - 若需要，新增内部采集店铺名 / 查询辅助方法

### 列表页发现适配器

- Create: `src/main/platform/sources/listing/base-listing-discovery-adapter.ts`
  - discovery 抽象接口与公共 fixture 辅助
- Create: `src/main/platform/sources/taobao/taobao-listing-discovery-service.ts`
- Create: `src/main/platform/sources/1688/a1688-listing-discovery-service.ts`
- Create: `src/main/platform/sources/pdd/pdd-listing-discovery-service.ts`
- Create: `src/main/platform/sources/douyin/douyin-listing-discovery-service.ts`
- Modify: `src/main/platform/sources/base-source-adapter.ts`
  - 提炼共享的来源商品 ID 解析规则，避免手工模式与详情采集规则漂移

### IPC 路由与任务 / 落库链路

- Modify: `src/main/ipc/router.ts`
  - 注册 `previewBatchCapture` / `submitBatchCapture`
  - 增加对应 payload 解析
- Modify: `src/main/tasks/capture-task.ts`
  - 允许批量覆盖语义透传到落库阶段
- Modify: `src/main/services/product-ingestion-service.ts`
  - 支持 overwrite 写回既有来源商品 / 标准商品
- Modify: `src/main/services/product-update-service.ts`
  - 暴露事务内可复用的商品字段写回 helper，复用人工锁定与字段来源逻辑

### 渲染层批量工作台

- Create: `src/renderer/src/features/capture/hooks/useBatchCaptureSession.ts`
  - 封装预览、勾选、提交流程
- Create: `src/renderer/src/features/capture/components/BatchCaptureWorkbench.tsx`
- Create: `src/renderer/src/features/capture/components/BatchCaptureListingForm.tsx`
- Create: `src/renderer/src/features/capture/components/BatchCaptureManualForm.tsx`
- Create: `src/renderer/src/features/capture/components/BatchCapturePreviewTable.tsx`
- Create: `src/renderer/src/features/capture/components/BatchCaptureSessionSummary.tsx`
- Modify: `src/renderer/src/features/capture/pages/CaptureCenterPage.tsx`

### 测试

- Modify: `tests/unit/preload/preload-shell-boundary.test.ts`
- Create: `tests/unit/main/batch-capture-preview-service.test.ts`
- Create: `tests/unit/main/batch-capture-submit-service.test.ts`
- Modify: `tests/unit/main/capture-ipc-router.test.ts`
- Modify: `tests/unit/main/capture-task.test.ts`
- Modify: `tests/unit/main/product-ingestion.test.ts`
- Create: `tests/unit/renderer/capture-center-page.test.tsx`
- Create: `tests/e2e/batch-capture.spec.ts`
- Modify: `tests/e2e/capture-to-products.spec.ts`
  - 视需要提炼共用 harness

## Task 1: 扩展 Capture Bridge 合同与 Preload 边界

**Files:**
- Modify: `src/main/ipc/contracts/capture.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/renderer/src/vite-env.d.ts`
- Test: `tests/unit/preload/preload-shell-boundary.test.ts`

- [ ] **Step 1: 先写 preload 边界的失败测试**

在 `tests/unit/preload/preload-shell-boundary.test.ts` 里为 `captureBridge` 增加两个断言：

```ts
expect(captureBridgeCall?.[1]).toEqual(
  expect.objectContaining({
    previewBatchCapture: expect.any(Function),
    submitBatchCapture: expect.any(Function)
  })
)
```

并补两次 `invokeMock` 断言，验证新方法走向新 IPC channel。

- [ ] **Step 2: 运行 preload 单测，确认先失败**

Run: `npm run test:unit -- tests/unit/preload/preload-shell-boundary.test.ts`

Expected: FAIL，提示 `captureBridge` 缺少 `previewBatchCapture` 或 `submitBatchCapture`

- [ ] **Step 3: 在 capture 合同中新增批量类型**

在 `src/main/ipc/contracts/capture.ts` 中新增：

```ts
export const CAPTURE_IPC_CHANNELS = {
  submit: 'capture:submit',
  listHistory: 'capture:list-history',
  previewBatch: 'capture:preview-batch',
  submitBatch: 'capture:submit-batch'
} as const
```

并补齐：

- `PreviewBatchCapturePayload`
- `SubmitBatchCapturePayload`
- `BatchCapturePreviewSession`
- `BatchCapturePreviewItem`
- `BatchCaptureSubmitResult`

- [ ] **Step 4: 扩展 preload 和 renderer 边界**

在 `src/preload/index.ts` 中为 `captureBridge` 暴露：

```ts
previewBatchCapture: (payload) => ipcRenderer.invoke(CAPTURE_IPC_CHANNELS.previewBatch, payload),
submitBatchCapture: (payload) => ipcRenderer.invoke(CAPTURE_IPC_CHANNELS.submitBatch, payload)
```

在 `src/renderer/src/vite-env.d.ts` 中无需新增新桥名，只需要让 `CaptureBridgeApi` 的新方法自动透出。

- [ ] **Step 5: 回跑 preload 单测和类型检查**

Run: `npm run test:unit -- tests/unit/preload/preload-shell-boundary.test.ts`

Expected: PASS

Run: `npm run typecheck`

Expected: PASS

- [ ] **Step 6: 提交这一层边界改动**

```bash
git add tests/unit/preload/preload-shell-boundary.test.ts src/main/ipc/contracts/capture.ts src/preload/index.ts src/renderer/src/vite-env.d.ts
git commit -m "feat: add batch capture bridge contracts"
```

## Task 2: 实现主进程预览会话核心与多 URL 解析

**Files:**
- Create: `src/main/services/batch-capture/batch-capture-session-store.ts`
- Create: `src/main/services/batch-capture/detail-url-identity.ts`
- Create: `src/main/services/batch-capture/duplicate-detection-service.ts`
- Create: `src/main/services/batch-capture/batch-capture-preview-service.ts`
- Modify: `src/main/platform/sources/base-source-adapter.ts`
- Modify: `src/main/services/internal-capture-store.ts`
- Test: `tests/unit/main/batch-capture-preview-service.test.ts`

- [ ] **Step 1: 写 manual 模式预览服务测试**

创建 `tests/unit/main/batch-capture-preview-service.test.ts`，至少覆盖：

- 多行 URL 去空行
- host 自动识别平台
- 根据 URL 提取来源商品 ID
- 同会话内去重
- 命中历史重复时标成 `duplicate`
- 非法 URL 标成 `invalid`

核心断言示例：

```ts
expect(result.items.map((item) => item.status)).toEqual(['new', 'duplicate', 'invalid'])
expect(result.newCount).toBe(1)
expect(result.duplicateCount).toBe(1)
expect(result.invalidCount).toBe(1)
```

- [ ] **Step 2: 运行新测试，确认失败**

Run: `npm run test:unit -- tests/unit/main/batch-capture-preview-service.test.ts`

Expected: FAIL，提示服务文件或实现不存在

- [ ] **Step 3: 提炼共享的来源商品 ID 解析规则**

把 `src/main/platform/sources/base-source-adapter.ts` 里当前仅供 capture fixture 使用的 URL -> 商品 ID 推断逻辑提炼成可复用 helper，让以下链路共享同一规则：

- 单商品 capture
- 批量 manual 预览
- 列表页 preview 归一化

目标是避免“预览认为不是重复，但实际采集后落成另一个 ID”的规则漂移。

- [ ] **Step 4: 实现 detail-url-identity 与 duplicate-detection**

`detail-url-identity.ts` 负责：

- `normalizeSourceUrl`
- `detectSourcePlatform`
- `resolveSourceExternalId`

`duplicate-detection-service.ts` 负责返回：

```ts
{
  sourceProductRowId?: number
  productId?: number
}
```

查询时优先用内部采集店铺 + 来源商品 ID 锁定同平台历史数据。

- [ ] **Step 5: 实现 preview service 与 session store**

`batch-capture-preview-service.ts` 负责把 manual 输入转成完整 `BatchCapturePreviewSession`。

`batch-capture-session-store.ts` 至少支持：

- `save(session)`
- `get(sessionId)`
- `remove(sessionId)`
- `clearExpired(now?)`

会话状态先按内存 TTL 管理，不落库。

- [ ] **Step 6: 回跑 preview 服务测试**

Run: `npm run test:unit -- tests/unit/main/batch-capture-preview-service.test.ts`

Expected: PASS

建议补一轮相关回归：

Run: `npm run test:unit -- tests/unit/main/capture-task.test.ts`

Expected: PASS

- [ ] **Step 7: 提交预览核心改动**

```bash
git add tests/unit/main/batch-capture-preview-service.test.ts src/main/services/batch-capture src/main/platform/sources/base-source-adapter.ts src/main/services/internal-capture-store.ts
git commit -m "feat: add batch preview session core"
```

## Task 3: 接入列表页 discovery adapter 与 preview IPC

**Files:**
- Create: `src/main/platform/sources/listing/base-listing-discovery-adapter.ts`
- Create: `src/main/platform/sources/taobao/taobao-listing-discovery-service.ts`
- Create: `src/main/platform/sources/1688/a1688-listing-discovery-service.ts`
- Create: `src/main/platform/sources/pdd/pdd-listing-discovery-service.ts`
- Create: `src/main/platform/sources/douyin/douyin-listing-discovery-service.ts`
- Modify: `src/main/services/batch-capture/batch-capture-preview-service.ts`
- Modify: `src/main/ipc/router.ts`
- Test: `tests/unit/main/batch-capture-preview-service.test.ts`
- Test: `tests/unit/main/capture-ipc-router.test.ts`

- [ ] **Step 1: 先补 listing 模式的失败测试**

在 `tests/unit/main/batch-capture-preview-service.test.ts` 中追加 listing 用例：

- 输入列表页 URL + `pageLimit`
- fixture discovery 返回若干详情 URL
- preview service 产出 `parsed` 会话

在 `tests/unit/main/capture-ipc-router.test.ts` 中追加：

- `CAPTURE_IPC_CHANNELS.previewBatch` handler 已注册
- 调用 handler 能返回预览会话

- [ ] **Step 2: 运行两组测试，确认先失败**

Run: `npm run test:unit -- tests/unit/main/batch-capture-preview-service.test.ts tests/unit/main/capture-ipc-router.test.ts`

Expected: FAIL，提示 listing 模式或 preview IPC handler 缺失

- [ ] **Step 3: 新增 discovery 抽象与四个平台 fixture 实现**

`base-listing-discovery-adapter.ts` 只负责“给定列表页 URL，返回详情候选”：

```ts
export interface SourceListingDiscoveryService {
  readonly sourcePlatform: SourcePlatform
  discover(input: { listingUrl: string; pageLimit: number }): Promise<DiscoveredListingItem[]>
}
```

第一阶段 discovery 可以继续采用 fixture 风格，保证测试闭环即可，不要在这一步引入真实浏览器抓取。

- [ ] **Step 4: 扩展 preview service 支持 listing 模式**

让 `batch-capture-preview-service.ts` 在 listing 模式中：

- 校验 `listingUrl`
- 选择 discovery adapter
- 执行 `pageLimit`
- 把发现结果归一化成和 manual 模式一致的 `BatchCapturePreviewItem`

- [ ] **Step 5: 在 IPC router 注册 previewBatch**

在 `src/main/ipc/router.ts` 中：

- 增加 `parsePreviewBatchCapturePayload`
- 注册 `CAPTURE_IPC_CHANNELS.previewBatch`
- 在 handler 中调用 preview service 并返回完整会话

保持 router 只做参数校验与依赖装配，不把 preview 业务逻辑写回 router。

- [ ] **Step 6: 回跑 preview / IPC 测试**

Run: `npm run test:unit -- tests/unit/main/batch-capture-preview-service.test.ts tests/unit/main/capture-ipc-router.test.ts`

Expected: PASS

- [ ] **Step 7: 提交 discovery 与 preview IPC**

```bash
git add tests/unit/main/batch-capture-preview-service.test.ts tests/unit/main/capture-ipc-router.test.ts src/main/platform/sources/listing src/main/platform/sources/taobao/taobao-listing-discovery-service.ts src/main/platform/sources/1688/a1688-listing-discovery-service.ts src/main/platform/sources/pdd/pdd-listing-discovery-service.ts src/main/platform/sources/douyin/douyin-listing-discovery-service.ts src/main/services/batch-capture/batch-capture-preview-service.ts src/main/ipc/router.ts
git commit -m "feat: add listing preview discovery flow"
```

## Task 4: 实现批量提交服务与 overwrite 落库语义

**Files:**
- Create: `src/main/services/batch-capture/batch-capture-submit-service.ts`
- Modify: `src/main/tasks/capture-task.ts`
- Modify: `src/main/services/product-ingestion-service.ts`
- Modify: `src/main/services/product-update-service.ts`
- Modify: `src/main/ipc/router.ts`
- Test: `tests/unit/main/batch-capture-submit-service.test.ts`
- Test: `tests/unit/main/capture-task.test.ts`
- Test: `tests/unit/main/product-ingestion.test.ts`
- Test: `tests/unit/main/capture-ipc-router.test.ts`

- [ ] **Step 1: 先写 submit / overwrite 相关失败测试**

创建 `tests/unit/main/batch-capture-submit-service.test.ts`，覆盖：

- `duplicatePolicy=skip` 时重复项不入队
- `duplicatePolicy=overwrite` 时重复项入队并携带覆盖上下文
- 失效 session 提交时报错

在 `tests/unit/main/product-ingestion.test.ts` 中增加 overwrite 用例：

- 已存在 `source_products + products`
- 新采集命中重复
- overwrite 后仍只有一条标准商品记录
- `source_snapshots` 增加新快照
- 标题更新遵守人工锁定

在 `tests/unit/main/capture-task.test.ts` 中增加覆盖上下文透传用例。

- [ ] **Step 2: 运行测试，确认失败**

Run: `npm run test:unit -- tests/unit/main/batch-capture-submit-service.test.ts tests/unit/main/product-ingestion.test.ts tests/unit/main/capture-task.test.ts tests/unit/main/capture-ipc-router.test.ts`

Expected: FAIL，提示 submit service、overwrite 分支或 submit IPC handler 缺失

- [ ] **Step 3: 定义 capture task payload 的覆盖上下文**

在 `src/main/tasks/capture-task.ts` 中扩展 payload，例如：

```ts
interface CaptureTaskPayload {
  sourceUrl: string
  sourcePlatform?: SourcePlatform
  overwriteTarget?: {
    sourceProductRowId: number
    productId?: number
  }
}
```

要求：

- serialize / parse 行为对老任务兼容
- 非 overwrite 情况不必携带该字段

- [ ] **Step 4: 让 ingestion 支持复用既有记录**

在 `src/main/services/product-ingestion-service.ts` 中增加 overwrite 分支：

- 若无命中目标，沿用当前新增逻辑
- 若命中 `sourceProductRowId`
  - 更新既有 `source_products.title/raw_payload/captured_at`
  - 追加新的 `source_snapshots`
  - 若 `productId` 存在，则复用现有 `products` 记录
  - 若 `productId` 不存在，则新建一个并挂回该 `source_products`

不要在 overwrite 分支下新建第二条重复 `source_products` 记录。

- [ ] **Step 5: 复用现有手工锁定逻辑更新标准商品**

在 `src/main/services/product-update-service.ts` 中暴露一个“事务内系统更新 helper”，供 ingestion overwrite 分支调用。

目标：

- 标题写回遵守 `manualLocks`
- 继续维护字段来源
- 不把 capture overwrite 直接写成一次普通“手工编辑”

建议额外区分字段来源标签，例如 `采集覆盖`。

- [ ] **Step 6: 实现 submit service 与 submitBatch IPC**

`batch-capture-submit-service.ts` 负责：

- 从 `sessionStore` 取会话
- 重新校验 `selectedItemIds`
- 依据 `duplicatePolicy` 决定是跳过还是创建任务
- 返回：
  - `queuedCount`
  - `skippedCount`
  - `failedCount`
  - `taskIds`
  - `failedItems`

`src/main/ipc/router.ts` 只负责：

- payload 校验
- 调用 submit service
- 返回摘要

- [ ] **Step 7: 回跑 submit / overwrite 相关测试**

Run: `npm run test:unit -- tests/unit/main/batch-capture-submit-service.test.ts tests/unit/main/product-ingestion.test.ts tests/unit/main/capture-task.test.ts tests/unit/main/capture-ipc-router.test.ts`

Expected: PASS

- [ ] **Step 8: 提交提交链路改动**

```bash
git add tests/unit/main/batch-capture-submit-service.test.ts tests/unit/main/product-ingestion.test.ts tests/unit/main/capture-task.test.ts tests/unit/main/capture-ipc-router.test.ts src/main/services/batch-capture/batch-capture-submit-service.ts src/main/tasks/capture-task.ts src/main/services/product-ingestion-service.ts src/main/services/product-update-service.ts src/main/ipc/router.ts
git commit -m "feat: add batch capture submission flow"
```

## Task 5: 构建采集中心批量工作台 UI

**Files:**
- Create: `src/renderer/src/features/capture/hooks/useBatchCaptureSession.ts`
- Create: `src/renderer/src/features/capture/components/BatchCaptureWorkbench.tsx`
- Create: `src/renderer/src/features/capture/components/BatchCaptureListingForm.tsx`
- Create: `src/renderer/src/features/capture/components/BatchCaptureManualForm.tsx`
- Create: `src/renderer/src/features/capture/components/BatchCapturePreviewTable.tsx`
- Create: `src/renderer/src/features/capture/components/BatchCaptureSessionSummary.tsx`
- Modify: `src/renderer/src/features/capture/pages/CaptureCenterPage.tsx`
- Test: `tests/unit/renderer/capture-center-page.test.tsx`

- [ ] **Step 1: 先写 renderer 失败测试**

创建 `tests/unit/renderer/capture-center-page.test.tsx`，至少覆盖：

- 页面同时显示单商品采集区和批量工作台
- 可在“列表页 URL / 多商品 URL”两种模式切换
- 收到预览数据后表格能展示 `新条目 / 重复 / 无效`
- 点击“全选有效项”后仅选中 `new/duplicate`
- 提交后显示摘要提示

像现有 renderer 测试一样，在测试里挂载 `window.captureBridge` mock。

- [ ] **Step 2: 运行 renderer 测试，确认先失败**

Run: `npm run test:unit -- tests/unit/renderer/capture-center-page.test.tsx`

Expected: FAIL，提示批量工作台组件或文案不存在

- [ ] **Step 3: 实现 hook 和左右双栏工作台**

`useBatchCaptureSession.ts` 负责：

- 调 `previewBatchCapture`
- 管理当前 session
- 切换条目选中状态
- 执行 `submitBatchCapture`
- 暴露操作状态给 UI

`BatchCaptureWorkbench.tsx` 负责：

- 双模式容器
- 左侧输入区
- 右侧预览区与工具栏

- [ ] **Step 4: 实现预览表格与摘要区**

`BatchCapturePreviewTable.tsx` 负责：

- 表格列渲染
- 状态 tag
- 批量勾选行为

`BatchCaptureSessionSummary.tsx` 负责：

- 会话状态
- 统计数
- 最近一次提交摘要

- [ ] **Step 5: 将工作台接入 CaptureCenterPage**

`CaptureCenterPage.tsx` 中保持：

- 顶部仍是 `CaptureForm`
- 中部插入 `BatchCaptureWorkbench`
- 底部继续渲染历史表格

不要把批量逻辑重新塞回 `CaptureForm.tsx`。

- [ ] **Step 6: 回跑 renderer 测试与类型检查**

Run: `npm run test:unit -- tests/unit/renderer/capture-center-page.test.tsx`

Expected: PASS

Run: `npm run typecheck`

Expected: PASS

- [ ] **Step 7: 提交 UI 改动**

```bash
git add tests/unit/renderer/capture-center-page.test.tsx src/renderer/src/features/capture/pages/CaptureCenterPage.tsx src/renderer/src/features/capture/hooks/useBatchCaptureSession.ts src/renderer/src/features/capture/components/BatchCaptureWorkbench.tsx src/renderer/src/features/capture/components/BatchCaptureListingForm.tsx src/renderer/src/features/capture/components/BatchCaptureManualForm.tsx src/renderer/src/features/capture/components/BatchCapturePreviewTable.tsx src/renderer/src/features/capture/components/BatchCaptureSessionSummary.tsx
git commit -m "feat: add batch capture workbench ui"
```

## Task 6: 扩展 E2E 并做完整回归

**Files:**
- Create: `tests/e2e/batch-capture.spec.ts`
- Modify: `tests/e2e/capture-to-products.spec.ts`
- Modify: `tests/e2e/support/renderer-harness.ts`

- [ ] **Step 1: 先写 batch capture E2E 用例**

创建 `tests/e2e/batch-capture.spec.ts`，至少覆盖两条主路径：

1. listing 模式：
   - 输入列表页 URL
   - 解析预览
   - 全选有效项
   - 提交
   - 轮询数据库确认生成多个 `capture` 任务和产品记录

2. manual 模式：
   - 粘贴混合 URL
   - 看到 `新条目 / 重复 / 无效`
   - 选择规则后提交
   - 验证摘要和数据库结果

- [ ] **Step 2: 扩展 E2E harness 暴露新的 captureBridge 行为**

让测试页能调用：

- `previewBatchCapture`
- `submitBatchCapture`

并在 harness 内复用主进程服务，而不是在浏览器侧拼装业务逻辑。

- [ ] **Step 3: 跑目标 E2E，确认通过**

Run: `npm run test:e2e -- batch-capture.spec.ts`

Expected: PASS

- [ ] **Step 4: 跑批量功能相关的完整回归**

Run: `npm run test:unit -- tests/unit/preload/preload-shell-boundary.test.ts tests/unit/main/batch-capture-preview-service.test.ts tests/unit/main/batch-capture-submit-service.test.ts tests/unit/main/capture-ipc-router.test.ts tests/unit/main/capture-task.test.ts tests/unit/main/product-ingestion.test.ts tests/unit/renderer/capture-center-page.test.tsx`

Expected: PASS

Run: `npm run test:e2e -- capture-to-products.spec.ts batch-capture.spec.ts`

Expected: PASS

Run: `npm run typecheck`

Expected: PASS

- [ ] **Step 5: 提交验证收尾**

```bash
git add tests/e2e/batch-capture.spec.ts tests/e2e/capture-to-products.spec.ts tests/e2e/support/renderer-harness.ts
git commit -m "test: cover batch capture end-to-end flow"
```

## Plan Review Checklist

在开始执行前，先逐项自查：

- [ ] 预览会话是否明确由主进程内存缓存，不落库
- [ ] manual 模式是否与单商品 capture 共享同一套来源商品 ID 解析规则
- [ ] listing 模式是否只负责发现详情链接，不承担详情抓取
- [ ] overwrite 是否明确复用既有来源商品 / 标准商品，而不是新增重复记录
- [ ] overwrite 是否明确遵守 `manualLocks`
- [ ] UI 是否保留现有单商品采集入口
- [ ] 测试是否覆盖 preload、main、renderer、e2e 四层

## Execution Notes

- 如果 `tests/unit/main/product-ingestion.test.ts` 中的 overwrite 语义实现复杂，优先保证“单条重复覆盖”正确，再扩展到批量入口复用。
- 如果 `capture-task.ts` 的 payload 变更影响兼容性，必须保留旧 payload 的解析能力。
- 如果 `router.ts` 继续膨胀，允许在执行过程中把 payload parser 抽到 `src/main/ipc/contracts/capture.ts` 邻近 helper 文件，但不要做无关重构。
