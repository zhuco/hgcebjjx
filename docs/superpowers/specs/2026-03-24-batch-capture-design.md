# 商品列表批量采集设计规格

**日期：** 2026-03-24

**目标：** 在现有“采集中心”基础上新增“批量采集工作台”，第一阶段同时支持“列表页 URL 解析预览”和“多商品 URL 粘贴”，将有效商品统一异步入队，并以 `平台 + 来源商品 ID` 作为重复判定主键。

## 1. 背景

当前采集中心只支持单商品 URL 直采：

- 渲染层入口集中在 `src/renderer/src/features/capture/pages/CaptureCenterPage.tsx`
- IPC 合同集中在 `src/main/ipc/contracts/capture.ts`
- IPC 路由集中在 `src/main/ipc/router.ts`
- 任务执行链路集中在 `src/main/tasks/capture-task.ts`
- 落库链路集中在 `src/main/services/product-ingestion-service.ts`

现状可以完成“单条商品链接 -> capture 任务 -> source_product/product 落库 -> 历史展示”，但无法覆盖以下业务场景：

- 从平台商品列表页批量发现多个详情链接
- 一次性粘贴多条商品详情 URL
- 预览本次待采集条目并统一处理重复项
- 批量异步入队后查看当前会话摘要

## 2. 设计结论

本功能采用已确认的 **B 方案：采集中心内的双模式 + 批量工作台**。

核心原则如下：

- 保留顶部“单商品采集”入口，不打断现有最短路径
- 在同一页面中新增“批量采集工作台”，承接列表页和多 URL 两种批量入口
- 列表页采集只负责“发现详情链接”，不直接承担详情抓取与落库
- 真正执行采集的仍然是现有 `capture` 任务
- 第一阶段不新增持久化批次实体，只保留“预览会话 / 当前会话摘要”
- 重复处理采用批量规则，不做逐条交互

## 3. 范围

### 3.1 第一阶段范围

- 批量入口一：列表页 URL
- 批量入口二：多商品 URL 粘贴
- 支持平台：淘宝、1688、拼多多、抖音
- 列表页解析支持手动填写“翻页 / 滚动加载上限”
- 先解析预览，再由用户确认入队
- 预览中支持“一键全选并入队”
- 重复项统一选择：
  - 全部跳过
  - 全部覆盖
- 所有有效条目统一转成异步 `capture` 任务入队
- 页面底部继续保留采集历史，并补充最近一次批量会话摘要

### 3.2 明确不做

- 不新增持久化批次表、批次详情页、批次恢复能力
- 不做定时采集、跨应用重启恢复批次会话
- 不做逐条重复处理弹窗
- 不在列表页阶段直接抓取详情页字段
- 不在第一阶段支持四个平台之外的新平台
- 不做“从历史批次重跑”能力

## 4. 用户场景

### 4.1 列表页批量采集

1. 用户进入采集中心，在“批量采集工作台”切到“列表页 URL”
2. 输入列表页地址，选择或自动识别平台，填写最大翻页 / 滚动加载数量
3. 点击“解析预览”
4. 系统只解析该列表页能够发现的商品详情链接，生成预览会话
5. 用户查看预览结果，选择重复处理规则，确认入队
6. 系统为有效条目批量创建 `capture` 任务
7. 页面展示“已入队 / 已跳过 / 入队失败”摘要，后续采集结果继续出现在采集历史中

### 4.2 多 URL 粘贴批量采集

1. 用户切到“多商品 URL”
2. 粘贴多行详情链接
3. 点击“解析预览”
4. 系统逐行规范化 URL、识别平台、提取来源商品 ID、判定无效和重复
5. 用户查看预览并统一选择重复规则
6. 系统将有效条目批量入队

## 5. 交互与 UI 规格

## 5.1 页面整体结构

采集中心页面调整为自上而下三段式：

1. 顶部：单商品采集卡片
2. 中部：批量采集工作台
3. 底部：采集历史 + 最近批量会话摘要

该结构保证：

- 现有单商品采集路径保持可见、可立即使用
- 批量能力在视觉上成为本页核心增量
- 历史信息仍作为结果区而非输入区

## 5.2 批量采集工作台布局

桌面端采用左右双栏：

- 左侧为配置区，建议宽度 320-360px
- 右侧为预览区，占剩余宽度

左侧配置区：

- 顶部 Tab：
  - `列表页 URL`
  - `多商品 URL`
- 中部为当前模式表单
- 底部为解析操作区和说明提示

右侧预览区：

- 顶部为预览状态条与批量工具栏
- 中部为预览结果表格
- 底部为当前会话统计摘要

当窗口宽度不足时，降级为上下堆叠布局，配置区在上，预览区在下。

## 5.3 左侧配置区

### 列表页 URL 模式

字段：

- 列表页 URL
- 平台（可选，默认自动识别）
- 最大翻页 / 滚动加载数量

按钮：

- `解析预览`
- `清空`

说明提示：

- “列表页阶段只负责发现详情链接，详情采集会在入队后异步执行”
- “翻页 / 滚动上限由你本次手动填写，系统不会默认无限抓取”

### 多商品 URL 模式

字段：

- 多行文本框，每行一个商品详情 URL

按钮：

- `解析预览`
- `清空`

说明提示：

- “支持淘宝、1688、拼多多、抖音商品详情链接”
- “系统会自动去除空行、重复输入和无效 URL”

## 5.4 预览区

预览区包含三部分：

### 预览状态条

- 当前会话状态：`待解析 / 解析中 / 已解析 / 入队中 / 已提交 / 失败`
- 本次来源模式：`列表页` 或 `多 URL`
- 解析时间

### 批量工具栏

- 重复项规则：
  - `重复项全部跳过`
  - `重复项全部覆盖`
- 选择操作：
  - `全选有效项`
  - `清空选择`
- 主操作：
  - `将所选条目加入采集队列`

### 预览表格

建议列：

- 选择框
- 状态
- 平台
- 来源商品 ID
- 标题（列表页模式可展示发现时标题；多 URL 模式可为空）
- 来源链接
- 重复命中信息
- 提示信息

状态标签：

- `新条目`
- `重复`
- `无效`

表格行为：

- 默认仅允许勾选 `new` 和 `duplicate` 条目
- `invalid` 不可选
- “全选有效项”会选中当前会话内所有 `new/duplicate` 条目

## 5.5 页面提示文案

页面需要明确表达以下认知：

- “先解析预览，再决定是否入队”
- “列表页只发现链接，不直接抓详情”
- “重复规则对本次所选条目统一生效”
- “入队后采集会在后台异步执行，可在下方历史中查看结果”

关键提示建议：

- 解析成功：`已解析 {total} 条，新增 {newCount} 条，重复 {duplicateCount} 条，无效 {invalidCount} 条`
- 入队成功：`已加入采集队列 {queuedCount} 条，跳过重复 {skippedCount} 条`
- 部分失败：`{queuedCount} 条已入队，{failedCount} 条入队失败，可根据提示重试`
- 列表页无结果：`未发现可用商品链接，请检查列表页地址或翻页上限`
- 多 URL 全无效：`未识别到可采集的商品链接，请检查粘贴内容`

## 6. 状态模型

## 6.1 预览会话

第一阶段新增“批量采集预览会话”，但不落库存储。

```ts
type BatchCaptureSessionStatus =
  | 'idle'
  | 'parsing'
  | 'parsed'
  | 'submitting'
  | 'submitted'
  | 'failed'

type BatchCaptureSourceMode = 'listing' | 'manual'

interface BatchCapturePreviewSession {
  sessionId: string
  mode: BatchCaptureSourceMode
  status: BatchCaptureSessionStatus
  sourcePlatform?: SourcePlatform
  createdAt: string
  parsedAt?: string
  submittedAt?: string
  duplicatePolicy: 'skip' | 'overwrite'
  totalCount: number
  selectableCount: number
  selectedCount: number
  newCount: number
  duplicateCount: number
  invalidCount: number
  queuedCount?: number
  skippedCount?: number
  failedCount?: number
  items: BatchCapturePreviewItem[]
}
```

预览会话只用于：

- 渲染预览表格
- 承载当前用户的选择状态
- 在入队完成后展示当前会话摘要

预览会话不承担：

- 跨重启恢复
- 历史查询
- 审计存档

## 6.2 预览条目

```ts
type BatchCaptureItemStatus = 'new' | 'duplicate' | 'invalid'

interface BatchCapturePreviewItem {
  itemId: string
  mode: 'listing' | 'manual'
  sourcePlatform?: SourcePlatform
  sourceExternalId?: string
  sourceUrl: string
  title?: string
  status: BatchCaptureItemStatus
  duplicateProductId?: number
  duplicateSourceProductRowId?: number
  message?: string
  selected: boolean
}
```

语义说明：

- `new`：未命中既有 `平台 + 来源商品 ID`
- `duplicate`：命中既有主键
- `invalid`：URL 无法识别、平台不支持、无法提取来源商品 ID 或发现结果缺关键字段

## 7. 业务规则

## 7.1 平台范围

第一阶段只支持：

- `taobao`
- `1688`
- `pdd`
- `douyin`

平台识别优先级：

1. 用户显式选择的平台
2. 根据 URL host 自动识别

若用户显式选择的平台与 URL host 不一致，直接标为无效并提示。

## 7.2 重复判定主键

重复主键为：

- `sourcePlatform`
- `sourceExternalId`

说明：

- `sourceExternalId` 代表平台原始商品 ID
- 对列表页模式，来自列表发现结果
- 对多 URL 模式，来自 URL 解析结果

第一阶段重复检测只针对现有采集链路产出的商品，不扩展到发布记录或其他业务实体。

## 7.3 重复处理规则

### 规则一：全部跳过

- `duplicate` 条目不创建新任务
- `new` 条目照常入队
- 预览会话摘要记入 `skippedCount`

### 规则二：全部覆盖

- `duplicate` 条目允许继续创建采集任务
- 任务执行时不新增第二组商品主记录，而是把最新采集结果写回已命中的既有采集记录
- 若已存在关联标准商品，则复用该标准商品并更新采集来源内容
- 若只存在来源商品记录而尚未生成标准商品，则补齐标准商品
- 覆盖写回必须遵守现有商品字段锁定语义，不能覆盖已被人工锁定的字段

覆盖规则的目标是“刷新同一来源商品的最新采集结果”，不是“制造一条新的重复商品”。

### 规则三：会话内去重

- 同一次预览会话内，如果多次发现同一 `平台 + 来源商品 ID`，只保留一条可提交记录
- 列表页发现的重复候选不应在同一次预览中生成多条可选行
- 多 URL 粘贴中的重复输入应在规范化后折叠

会话内去重优先于“与系统历史重复”的判定，避免同一次提交制造多条相同任务

## 7.4 列表页范围控制

列表页解析支持：

- 手动翻页
- 滚动加载

第一阶段不写死默认上限，由用户每次手动填写。系统只按照本次输入的上限尝试发现详情链接。

## 7.5 提交方式

- 所有有效条目统一转换为异步 `capture` 任务
- 第一阶段不引入新的批量执行任务类型
- 真正进入任务队列的仍然只有现有 `capture` 任务

## 8. 技术方案

## 8.1 渲染层

渲染层沿用现有采集页面，在 `CaptureCenterPage.tsx` 中扩展中段批量工作台。

建议新增以下职责单元：

- `BatchCaptureWorkbench.tsx`
  - 承载双模式批量采集工作台
- `BatchCaptureSourcePanel.tsx`
  - 左侧配置区
- `BatchCapturePreviewTable.tsx`
  - 右侧预览表格
- `BatchCaptureSessionSummary.tsx`
  - 当前会话摘要
- `useBatchCaptureSession.ts`
  - 封装预览解析、勾选状态、提交流程

现有 `CaptureForm.tsx` 保留为单商品采集组件，不混入批量逻辑。

## 8.2 IPC 合同

在现有 `capture` 合同上新增两个方向：

1. 解析预览
2. 批量确认入队

建议合同草案：

```ts
interface PreviewBatchCapturePayload {
  mode: 'listing' | 'manual'
  listingUrl?: string
  manualUrlsText?: string
  sourcePlatform?: SourcePlatform
  pageLimit?: number
}

interface SubmitBatchCapturePayload {
  sessionId: string
  duplicatePolicy: 'skip' | 'overwrite'
  selectedItemIds: string[]
}

interface BatchCaptureSubmitResult {
  sessionId: string
  queuedCount: number
  skippedCount: number
  failedCount: number
  taskIds: string[]
  failedItems: Array<{
    itemId: string
    message: string
  }>
}

interface CaptureBridgeApi {
  submitCapture(payload: SubmitCapturePayload): Promise<SubmitCaptureResult>
  listCaptureHistory(): Promise<ListCaptureHistoryResult>
  previewBatchCapture(payload: PreviewBatchCapturePayload): Promise<BatchCapturePreviewSession>
  submitBatchCapture(payload: SubmitBatchCapturePayload): Promise<BatchCaptureSubmitResult>
}
```

第一阶段仍由渲染层持有当前会话，但主进程必须返回完整会话对象，避免把平台识别、重复判定等业务逻辑散落在前端。

## 8.3 主进程服务拆分

新增一个独立的批量采集服务层，避免继续把逻辑堆进 `router.ts` 和 `capture-task.ts`。

建议新增目录：

- `src/main/services/batch-capture/`

建议拆分：

- `batch-capture-preview-service.ts`
  - 负责根据输入模式创建预览会话
- `batch-capture-submit-service.ts`
  - 负责按重复策略批量入队
- `detail-url-inspector.ts`
  - 负责多 URL 模式下的平台识别、URL 规范化、来源商品 ID 提取
- `duplicate-detection-service.ts`
  - 负责基于 `平台 + 来源商品 ID` 查询既有记录
- `listing-discovery/`
  - 负责列表页发现能力及各平台适配
- `batch-capture-session-store.ts`
  - 负责在主进程内短暂保存预览会话，供提交阶段按 `sessionId` 重校验

会话存储要求：

- 只保存在主进程内存中，不落库
- 预览成功后写入
- 提交成功、手动清空或超时后移除
- 若用户提交时会话已失效，返回明确错误而不是静默重新解析

## 8.4 列表页发现适配器

列表页能力不应塞进现有 `SourceCaptureService`，因为两者职责不同：

- 详情采集：输入是商品详情 URL，输出是完整抓取结果
- 列表发现：输入是列表页 URL，输出是若干详情候选

建议新增接口：

```ts
interface DiscoveredListingItem {
  sourcePlatform: SourcePlatform
  sourceExternalId?: string
  sourceUrl: string
  title?: string
}

interface SourceListingDiscoveryService {
  readonly sourcePlatform: SourcePlatform
  discover(input: {
    listingUrl: string
    pageLimit: number
  }): Promise<DiscoveredListingItem[]>
}
```

第一阶段每个平台单独实现一个 discovery adapter：

- `taobao`
- `1688`
- `pdd`
- `douyin`

## 8.5 详情采集复用

批量采集不会引入新的详情抓取链路。

真正抓取详情时继续复用：

- `capture-task.ts` 的任务编排
- 各平台现有 `SourceCaptureService`
- `product-ingestion-service.ts` 的落库逻辑

需要补充的只是：

- 批量入队能力
- 重复处理策略
- 覆盖时的落库分支

## 8.6 重复检测与覆盖落库

第一阶段保持“重复判定”和“落库覆盖”分层：

### 预览阶段

- 根据 `平台 + 来源商品 ID` 查询既有记录
- 预览中仅标记为 `duplicate`
- 不在预览阶段直接改库

### 执行阶段

- `skip`：不为重复项创建任务
- `overwrite`：允许重复项进入任务，但最终写回既有来源商品/标准商品，而不是新增重复商品

为保证行为闭环，`product-ingestion-service.ts` 需要显式接收“重复处理策略”或“已有命中目标”上下文，而不是仅保留当前的纯新增写入模型。若覆盖分支需要更新标准商品字段，应复用既有字段来源与手工锁定约束。

## 9. 主链路

## 9.1 列表页预览链路

1. 用户提交列表页 URL
2. 主进程校验 URL 与平台
3. 调用对应平台的 `listing discovery adapter`
4. 发现若干详情链接候选
5. 对每个候选执行规范化、提取来源商品 ID、重复检测
6. 返回完整预览会话

## 9.2 多 URL 预览链路

1. 用户粘贴多行 URL
2. 主进程拆行、去空白、去完全相同输入
3. 对每条 URL 执行：
   - URL 校验
   - 平台识别
   - 来源商品 ID 提取
   - 重复检测
4. 汇总为完整预览会话

## 9.3 批量入队链路

1. 用户在预览中选择条目
2. 用户选择重复处理规则
3. 主进程对会话内所选条目重新校验
4. 根据规则批量执行：
   - `new` -> 创建 `capture` 任务
   - `duplicate + skip` -> 计入跳过
   - `duplicate + overwrite` -> 创建 `capture` 任务，并携带覆盖语义
   - `invalid` -> 拒绝提交
5. 返回本次提交摘要

## 10. 失败分层

失败必须按阶段区分，而不是统一报“采集失败”。

### 10.1 解析失败

发生在预览前半段：

- 列表页打开失败
- 平台不支持
- URL 无效
- 无法提取来源商品 ID
- 列表页未发现可用详情链接

表现：

- 预览会话状态为 `failed` 或条目标记为 `invalid`
- 页面展示解析层提示

### 10.2 入队失败

发生在用户确认提交之后：

- IPC 参数不合法
- 会话已失效
- 某些条目在重新校验时不再合法
- 队列写入失败

表现：

- 返回 `queuedCount / skippedCount / failedCount`
- 对失败条目给出原因摘要

### 10.3 采集失败

发生在已有 `capture` 任务执行期间：

- 详情页抓取失败
- 平台适配器异常
- 快照或图片写入失败
- 覆盖写回失败

表现：

- 沿用现有 `capture` 任务失败状态和历史结果展示
- 不反向污染预览会话

## 11. 最近批量会话摘要

由于第一阶段不做持久化批次实体，页面底部新增“最近批量会话摘要”即可，展示最近一次成功解析并提交的会话统计：

- 来源模式
- 提交时间
- 总条数
- 已入队数
- 跳过重复数
- 入队失败数
- 当前采用的重复规则

该摘要仅保存在当前页面会话状态中，不要求应用重启后恢复。

## 12. 测试策略

### 12.1 单元测试

新增重点：

- 预览请求参数校验
- 多 URL 解析与平台识别
- 列表页发现结果归一化
- 重复检测逻辑
- 批量入队规则：
  - `skip`
  - `overwrite`
- 覆盖语义下的落库行为

### 12.2 IPC / 集成测试

新增重点：

- `previewBatchCapture`
- `submitBatchCapture`
- 预览后批量入队能正确生成多个 `capture` 任务
- 重复规则在主进程侧生效

### 12.3 渲染层测试

新增重点：

- 双模式切换
- 预览表格渲染
- 全选有效项
- 重复规则切换
- 提交摘要提示

### 12.4 E2E

新增一个批量采集链路用例，至少覆盖：

- 列表页模式：解析预览 -> 全选 -> 入队 -> 历史出现结果
- 多 URL 模式：混合新条目 / 重复条目 / 无效条目 -> 按规则入队 -> 验证摘要

## 13. 验收标准

满足以下条件即视为第一阶段完成：

- 采集中心页面可同时使用单商品和批量采集
- 批量工作台支持“列表页 URL / 多 URL”双入口
- 支持淘宝、1688、拼多多、抖音四个平台
- 用户必须先看到预览，再决定是否入队
- 预览中能区分新条目、重复、无效
- 重复项支持“全部跳过 / 全部覆盖”两种统一规则
- 有效条目最终都转为现有 `capture` 任务异步执行
- 不新增持久化批次实体
- 采集历史仍可查看最终结果

## 14. 后续预留

本设计保留以下扩展空间，但第一阶段不实现：

- 持久化批次实体与批次详情页
- 历史批次重跑
- 更细粒度的重复处理策略
- 列表页解析进度可视化
- 更多平台 discovery adapter
