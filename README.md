# 恒策搬家桌面端骨架

基于 Electron、React、TypeScript、Ant Design、React Query 与 SQLite 的桌面端项目骨架。当前仓库已经包含采集中心、商品库、规则中心、发布中心、店铺管理、运维诊断、设置页，以及最近补齐的批量采集工作台与对应测试链路。

## 1. 项目用途

这个项目的目标不是单一页面演示，而是一套桌面端业务壳：

- 主进程负责本地数据库、任务队列、采集与发布相关服务、IPC 路由。
- 预加载层负责把受控能力暴露给渲染层。
- 渲染层负责 React 页面、路由与交互工作台。
- 测试层同时覆盖主进程、预加载、渲染层和 Playwright E2E。

当前已实现的核心业务页面：

- `/#/`：仪表盘
- `/#/capture`：采集中心，包含单商品采集与批量采集工作台
- `/#/products`：商品库
- `/#/rules`：规则中心
- `/#/publish`：发布中心
- `/#/stores`：店铺管理
- `/#/ops`：运维与诊断中心
- `/#/settings`：设置页

## 2. 环境要求

建议使用以下环境：

- Windows + PowerShell
- Node.js 20 或更高版本
- npm 10 或更高版本

说明：

- 项目依赖 `better-sqlite3`，桌面运行前通常需要分别处理 Node ABI 和 Electron ABI。
- 如果你只是做类型检查、单元测试或普通前端代码修改，通常 `npm install` 后即可开始。
- 如果你要真正启动桌面端或跑稳定版 E2E，优先使用仓库提供的脚本，不要手工拼装 Electron 环境变量。

## 3. 安装依赖

首次进入项目后执行：

```bash
npm install
```

## 4. 运行方式

### 4.1 常用开发命令

启动 Electron 开发环境：

```bash
npm run dev
```

推荐的桌面端开发命令：

```bash
npm run dev:desktop
```

两者区别：

- `npm run dev` 直接调用 `electron-vite dev`，适合普通联调。
- `npm run dev:desktop` 会先走脚本处理 `better-sqlite3` 的 Electron 运行时兼容，再启动桌面端，更适合 Windows 本机长期开发。

### 4.2 ABI 相关命令

为 Node 环境重新编译 `better-sqlite3`：

```bash
npm run abi:node
```

为 Electron 环境重新编译 `better-sqlite3`：

```bash
npm run abi:electron
```

建议在以下场景执行：

- 首次拉起桌面端失败
- Electron 版本变更后
- 本地清理依赖后重新安装

### 4.3 构建命令

生成主进程、预加载和渲染层产物：

```bash
npm run build
```

本地预览构建结果：

```bash
npm run preview
```

## 5. 测试与校验

类型检查：

```bash
npm run typecheck
```

单元测试：

```bash
npm run test:unit
```

单元测试监听模式：

```bash
npm run test:unit:watch
```

Playwright E2E：

```bash
npm run test:e2e
```

稳定版桌面 E2E：

```bash
npm run test:e2e:stable
```

建议的本地提交流程：

```bash
npm run typecheck
npm run test:unit
npm run test:e2e -- capture-to-products.spec.ts batch-capture.spec.ts
```

## 6. 目录说明

### 6.1 根目录

- `docs/`
  存放产品规格、实现计划等文档。目前 `docs/superpowers/specs` 与 `docs/superpowers/plans` 中已有批量采集设计与计划。
- `drizzle/`
  数据库迁移脚本目录，`meta/` 存放迁移元信息。
- `scripts/`
  桌面运行、ABI 处理和辅助脚本目录。
- `src/`
  主进程、预加载、渲染层与共享模型源码。
- `tests/`
  单元测试与 E2E 测试。
- `package.json`
  项目依赖和脚本入口。
- `electron.vite.config.ts`
  Electron + Vite 构建配置。
- `playwright.config.ts`
  Playwright 运行配置。
- `vitest.config.ts`
  Vitest 配置。
- `tsconfig.json`
  TypeScript 配置。

### 6.2 `src/` 目录

- `src/main/`
  Electron 主进程代码。
  负责窗口初始化、数据库、IPC、任务队列、采集服务、发布服务、诊断服务等。
- `src/preload/`
  预加载层。
  负责通过受控桥接把主进程能力暴露给渲染层。
- `src/renderer/`
  React 渲染层。
  包含页面、组件、路由和前端交互逻辑。
- `src/shared/`
  主进程与渲染层共享的模型或类型。

### 6.3 `src/main/` 重点子目录

- `bootstrap/`
  启动路径、窗口、运行时路径配置等初始化逻辑。
- `db/`
  SQLite 连接与表结构定义。
- `ipc/`
  IPC 合同与路由注册。
- `platform/`
  各采集源平台、目标平台的适配层。
- `services/`
  业务服务层。
  包括商品入库、商品更新、批量采集、诊断、设置、发布等。
- `tasks/`
  任务队列、任务序列化、任务执行与恢复。

### 6.4 `src/renderer/src/features/` 目录

- `dashboard/`
  仪表盘。
- `capture/`
  采集中心，包含单商品采集和批量采集工作台。
- `products/`
  商品库。
- `rules/`
  规则中心。
- `publish/`
  发布中心。
- `stores/`
  店铺管理。
- `ops/`
  运维与诊断中心。
- `settings/`
  设置页。

### 6.5 `tests/` 目录

- `tests/unit/main/`
  主进程与服务层单元测试。
- `tests/unit/preload/`
  预加载边界测试。
- `tests/unit/renderer/`
  React 页面与组件测试。
- `tests/e2e/`
  Playwright 端到端测试。
- `tests/e2e/support/`
  E2E 共享 harness 和测试辅助逻辑。

## 7. 脚本目录说明

- `scripts/desktop-runtime.ps1`
  PowerShell 入口脚本，转发到 Node 版本的运行时脚本。
- `scripts/desktop-runtime.mjs`
  负责 ABI 处理、桌面启动和稳定版 E2E 启动。
- `scripts/support/desktop-runtime-support.mjs`
  提供桌面运行时环境变量、路径管理与 `better-sqlite3` 辅助逻辑。

## 8. 数据与构建产物说明

以下目录或文件通常属于构建、测试或运行时临时产物，不建议提交到仓库：

- `out/`
  构建输出目录
- `test-results/`
  Playwright 测试结果
- `.e2e-build-lock/`
  E2E 构建锁目录
- `node_modules/.vite/`
  Vite 临时缓存
- `node_modules/.vite-temp/`
  Vite 临时缓存
- `*.db`
  本地 SQLite 数据库文件
- `logs/`
  本地日志
- `snapshots/`
  本地采集快照

如果本地只是想回到干净状态，可以删除这些临时产物后再重新构建或重新跑测试。

## 9. 当前开发重点

最近已经补齐以下链路：

- 批量采集桥接合同与主进程服务
- 批量采集工作台 UI
- 列表页发现预览与多链接手工预览
- 批量入队、重复跳过与覆盖语义
- Renderer 单测
- 批量采集 E2E

如果要继续开发，建议从以下文档进入：

- `docs/superpowers/specs/2026-03-24-batch-capture-design.md`
- `docs/superpowers/plans/2026-03-24-batch-capture-implementation.md`

## 10. 快速上手

最常见的一套启动顺序：

```bash
npm install
npm run abi:node
npm run abi:electron
npm run dev:desktop
```

如果只是验证当前分支质量：

```bash
npm run typecheck
npm run test:unit
npm run test:e2e -- capture-to-products.spec.ts batch-capture.spec.ts
```
