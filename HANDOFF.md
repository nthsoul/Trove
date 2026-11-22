# Trove 文件浏览器 · 开发交接说明

> 交接时间：2026-11-22  
> 当前版本：**1.6.21**  
> 业务代码最新提交：`e490217 fix: allow cross-drive copy and move`  
> 项目路径：`D:\04_AISpace\02_WinExeApp\01_FileExplorer`

---

## 1. 项目概览

Trove 是一个 Windows 本地文件浏览器，Electron + React + TypeScript 实现。

核心定位：

- 单窗口、多标签页
- 快速文件浏览与搜索
- 本地磁盘索引
- 文件操作、撤销、冲突处理
- 内置 PowerShell 终端
- 磁盘占用分析
- 托盘常驻与开机自启动

技术栈：

| 层 | 技术 |
| --- | --- |
| 桌面容器 | Electron 38.4.0 |
| 前端 | React 19 + TypeScript 5.9 |
| 构建 | electron-vite / Vite |
| UI 图标 | lucide-react |
| 终端 | xterm.js + node-pty（ConPTY） |
| 原生 Windows 调用 | koffi |
| 安装包 | electron-builder + NSIS（per-user） |

---

## 2. 当前交付状态

已安装位置：

```text
%LOCALAPPDATA%\Programs\trove-file-browser\Trove.exe
```

当前安装版本：

```text
1.6.21
```

项目内交付物：

```text
dist/Trove-Setup-1.6.21-x64.exe
dist/Trove-1.6.21-win64.zip
```

桌面策略：

- 桌面只保留 `Trove.lnk`
- 不再把安装包 exe 复制到桌面
- `scripts/ship.ps1` 已移除桌面复制逻辑

---

## 3. 快速开始

```powershell
cd D:\04_AISpace\02_WinExeApp\01_FileExplorer
npm install
npm run dev
```

类型检查：

```powershell
npm run typecheck
```

构建：

```powershell
npm run build
```

生成安装包但不安装：

```powershell
npm run installer
```

构建、静默安装并启动：

```powershell
npm run ship
```

截图：

```powershell
npm run shots
```

---

## 4. 目录结构

```text
src/
  main/                 Electron 主进程
    index.ts            IPC 注册、生命周期、托盘、开机启动
    windows.ts          BrowserWindow、关闭到托盘、窗口状态
    fs-service.ts       目录读取、驱动器枚举、路径规范化、错误文案
    file-operations.ts  复制/移动/撤销/冲突策略
    trash.ts            Windows 回收站
    search.ts           文件名搜索
    index-service.ts    后台索引、全局搜索、占用分析数据
    folder-size.ts      文件夹大小统计
    tools.ts            磁盘占用分析入口
    terminal.ts         PowerShell / ConPTY 会话
    settings.ts         设置持久化
    settings-schema.ts  设置默认值与校验
    native-menu.ts      Windows 原生右键菜单
    openers.ts          文件夹打开方式
    windows-attributes.ts 隐藏/系统属性
  preload/
    index.ts            window.trove API
  renderer/
    src/
      App.tsx           核心状态、标签页、文件操作、快捷键
      components/       UI 组件
      lib/              格式化、搜索、快捷入口
      styles.css        全局样式与设计 token
  shared/
    types.ts            主进程/渲染进程共享类型
```

---

## 5. 已完成功能

### 标签页

- 单窗口多标签
- `Ctrl+N` / `Ctrl+T` 新建
- `Ctrl+W` 关闭
- `Ctrl+Tab` / `Ctrl+Shift+Tab`
- `Ctrl+1 … Ctrl+9`
- 圆润胶囊式标签栏
- 标签右键：
  - 新建
  - 复制
  - 添加到快速访问 / 从快速访问移除
  - 关闭
  - 关闭其他
- 标签页图钉固定：
  - 关闭按钮前有图钉
  - 固定后不能关闭
  - 固定标签不会被“关闭其他”关掉
  - 固定标签切换路径时自动打开新标签，而不是改掉原标签
- 固定标签状态只保存在内存里，重启后不保留（当前是已知设计决定）

### 左侧栏

顺序：

```text
驱动器
快速访问
常用位置
最近
```

- 驱动器显示容量与剩余空间
- “快速访问”是用户手动添加的项目
- “常用位置”是主目录、桌面、下载、图片、音乐、视频
- 支持拖拽添加到快速访问
- 快速访问项目可上下拖动排序

### 搜索

- 顶部搜索框，占位文字“搜索”
- 当前目录即时过滤
- 后台索引搜索
- 支持：
  - 模糊匹配
  - `ext:md`
  - `type:image`
  - `size:>10mb`
  - `modified:today`
  - `after:` / `before:`
  - `-排除词`
- 搜索范围按钮：
  - **当前**：当前目录及子目录
  - **全局**：所有本地驱动器
- 每次启动默认“当前”，不记忆上一次选择
- 搜索结果行显示相对路径
- 启动时后台静默扫描所有本地驱动器
- 索引按驱动器分桶，每盘最多 300,000 条
- 索引是内存索引，重启后重新扫描
- 文件操作后会清空索引，下一次搜索再重建

### 文件操作

- 复制 / 剪切 / 粘贴
- `Ctrl+Z` 撤销
- 进度面板
- 冲突处理：
  - 保留两者
  - 替换
  - 跳过
  - 取消
- 原地复制自动生成 `名称 (2)`
- 跨盘复制/移动
- 删除到 Windows 原生回收站
- 新建文件 / 新建文件夹
- 重命名显示完整文件名，默认选中主文件名，扩展名保持可见

### 磁盘占用分析

- 优先读取后台索引，打开即显示
- 支持无限层级下钻
- 进入文件夹从右侧轻推淡入
- 返回从左侧轻推淡入
- 条目右键：
  - 在 Trove 中打开所在位置
  - 在资源管理器中显示

### 磁盘空间提醒

- 每个磁盘独立阈值
- 默认 10 GB
- 低于阈值时提醒并在底部显示警告条
- 阈值填 0 表示关闭该磁盘提醒

### 终端

- 内置 PowerShell
- 每个标签页独立终端
- 切换标签不会清空终端
- 新建标签默认不打开终端
- 支持 Tab 补全、Ctrl+C、历史、颜色、右键复制/粘贴
- 终端会话只存在于本次程序运行期间

### 托盘 / 自启动

- 关闭主窗口后继续在托盘运行
- 托盘菜单：
  - 打开 Trove
  - 退出 Trove
- 开机自启动默认开启
- 自启动时通过 `--autostart` 静默启动到托盘，不打开主界面
- 单实例运行，第二次启动会显示已有窗口
- 只在打包版本中写入 Windows 启动项

### UI

- 保留原有米白 / 绿色 / 铜色配色
- 毛玻璃浮层：
  - 设置 / 对话框
  - 右键菜单
  - 快速访问面板
  - 磁盘占用分析
  - 操作进度
- 按钮、标签、列表、面板都有短促过渡
- 支持 `prefers-reduced-motion`
- 支持 `prefers-reduced-transparency` 回退
- 不引入渐变或新的强调色

---

## 6. 关键机制

### 6.1 标签页状态

核心在 `src/renderer/src/App.tsx`：

```ts
interface ExplorerTab {
  id
  title
  path
  listing
  pendingPath
  error
  errorPath
  loading
  history
  historyIndex
  selection
  anchorPath
  query
}
```

每个标签页独立保存：

- 当前目录
- 历史
- 选择
- 搜索词
- 加载/错误状态

### 6.2 固定标签

状态：

```ts
pinnedTabIds: Set<string>
```

行为：

- 图钉在 `TabBar.tsx`
- 关闭按钮在固定状态下 `disabled`
- `closeTab()` 有二次拦截
- 中键关闭会跳过固定标签
- `closeOtherTabs()` 保留所有固定标签
- 固定标签路径变更通过 `navigate()` / `goHistory()` 转到 `openNewTab()`
- 因为 `navigate` 定义早于 `openNewTab`，使用 `openNewTabRef` 转发调用

注意：如果后续新增导航入口，**不要直接调用 `loadPath()` 改变固定标签路径**，否则会绕过固定保护。应先判断 `pinnedTabIds`。

### 6.3 后台索引

`src/main/index-service.ts`

- `ensureIndex(root)`：为某个根目录启动/复用索引
- `startGlobalScan(roots)`：启动时扫描所有驱动器
- `searchIndex(root, filters)`：单根目录搜索
- `searchGlobalIndex(filters)`：跨驱动器合并搜索
- `getIndexedUsage(root)`：把索引转换成磁盘占用树
- `getIndexStatus()`：扫描状态
- `invalidateIndexes()`：文件操作后清空索引

索引会同步累计文件夹大小，磁盘占用分析直接复用。

### 6.4 跨盘复制判断

`src/main/file-operations.ts` 的 `isSubPath()` 曾有一个重要 bug：

- Windows 跨盘 `path.relative()` 会返回绝对路径
- 旧逻辑把它误判成“目标在源里面”
- 结果从 C/D 复制任何文件到 E 都会报“不能复制到自身”

1.6.21 已修复：

```ts
if (!rel || isAbsolute(rel)) return false
```

不要在后续修改中把 `isAbsolute` 判断删掉。

### 6.5 关闭到托盘

- `windows.ts` 拦截 `close` 事件
- 未退出时 `preventDefault()` 并 `hide()`
- `allowClose()` 供托盘退出使用
- `window-all-closed` 不退出应用
- 托盘退出才真正 `app.quit()`

### 6.6 开机启动

- `settings-schema.ts` 默认 `autoLaunch: true`
- `applyAutoLaunch()` 调用 `app.setLoginItemSettings`
- 只在 `app.isPackaged` 时执行
- 启动参数为 `--autostart`
- 主进程根据 `process.argv.includes('--autostart')` 决定是否隐藏窗口

---

## 7. 最近修复与决策记录

| 版本 | 内容 |
| --- | --- |
| 1.5.5 | 递归搜索并入原搜索框，移除地球按钮 |
| 1.5.6 | 后台预扫描索引 |
| 1.5.7 | 搜索框“当前 / 全局”切换 |
| 1.5.8 | 启动全局扫描、开机自启动、默认当前范围 |
| 1.5.9 | 全局跨盘搜索、重命名修复、桌面不再放安装包 |
| 1.6.0 | 每磁盘空间阈值 |
| 1.6.1 | 按钮/焦点/微交互动效 |
| 1.6.2 | 托盘、静默自启动 |
| 1.6.3 | 空间分析复用索引 |
| 1.6.4 | 空间分析无限层级下钻 |
| 1.6.5 | 左下角扫描状态、空间分析右键 |
| 1.6.6 | 毛玻璃浮层与过渡动画 |
| 1.6.7 | 删除设置中两块冗余说明 |
| 1.6.8 / 1.6.9 | 圆润标签、工具栏顺序 |
| 1.6.10 / 1.6.11 | 移除列表焦点绿框、顺序调整 |
| 1.6.12 | 标签页右键添加到快速访问 |
| 1.6.13 | 空间分析进入/返回方向动画 |
| 1.6.14 | 固定文案调整 |
| 1.6.15 | 驱动器移动到左侧栏最上方 |
| 1.6.16 | 标签页图钉固定、侧栏改名为“快速访问 / 常用位置” |
| 1.6.17 | 固定标签切路径自动开新标签 |
| 1.6.18 / 1.6.19 | 标签页/文件右键统一为“添加到快速访问” |
| 1.6.20 | 驱动器错误更明确、资源管理器打开回退 |
| 1.6.21 | 修复跨盘复制/移动被误判为复制到自身 |

用户明确确认过：

- 固定标签状态不跨重启保存：**无问题**
- 全局索引扫描偏激进：**无问题**
- 搜索默认当前，不记忆：**保留**
- 桌面不放安装包：**保留**

---

## 8. 已知问题 / 风险

### 8.1 测试不完全隔离

- `search-test.mjs` 依赖 `.trove-demo`
- `operations-test.mjs` 会修改 `.trove-demo`
- 测试会留下 `.trove-*` 临时配置目录
- `operations-test` 曾出现“撤销后列表仍有文件”的失败，清理测试数据后通过，存在时序/测试数据污染风险

建议：

```powershell
Remove-Item .trove-demo -Recurse -Force -ErrorAction SilentlyContinue
python scripts/make-demo.py
```

每个测试开始前重建独立测试目录，结束后清理。

### 8.2 索引上限

每个驱动器最多 300,000 条：

```ts
const MAX_ENTRIES = 300000
```

超出后会截断，但搜索 UI 没有明显提示。超大盘可能搜不到全部结果。

### 8.3 索引状态可能短暂误报

`invalidateIndexes()` 会清空索引；此时 `getIndexStatus()` 可能返回 `scanning: false`，左下角短暂显示“扫描完成”，实际要等下一次 `ensureIndex` 才重建。

### 8.4 固定标签不跨重启

这是已确认的当前行为：

- 关闭到托盘再恢复：固定状态还在
- 退出程序或重启电脑：固定标签状态丢失

如果需要持久化，应把 `pinnedTabIds` 与 tab 会话一起写入 settings，但当前未实现。

### 8.5 其他限制

- 搜索只搜文件名，不搜文件内容
- 索引不是 Everything 的 MFT/USN 持久索引，重启后重新扫描
- 剪贴板是 Trove 内部剪贴板，不支持从系统资源管理器直接粘贴文件
- 拖拽只在 Trove 内部有效
- 替换文件后的操作不可撤销
- 删除到回收站的操作不可撤销
- 终端会话不跨程序重启
- 程序未做代码签名，SmartScreen 可能提示
- 打包依赖 `koffi` / `node-pty`，`asarUnpack` 已配置

### 8.6 其他电脑 D 盘打不开

1.6.20 已增加：

- 更具体的错误原因
- “在资源管理器中打开”
- “重试”

可能原因：

- D 是光驱/读卡器但没有介质
- BitLocker 未解锁
- D 是网络映射盘且断开
- 权限不足
- 恢复分区/OEM 分区

如果用户再次反馈，需要拿到错误页标题下面的具体文字，以及磁盘管理中的驱动器类型。

---

## 9. 测试

建议顺序：

```powershell
Remove-Item .trove-demo -Recurse -Force -ErrorAction SilentlyContinue
python scripts/make-demo.py

npm run typecheck
npm run features3
npm run search
npm run operations
npm run tabs
npm run columns
npm run terminal-tabs
```

当前验证结果：

- `typecheck`：通过
- `features3`：通过
- `search`：通过（需要 `.trove-demo`）
- `tabs`：通过
- `columns`：通过
- `terminal-tabs`：通过
- `operations`：通过过，但存在测试数据污染后的时序型不稳定

`packaged-test.mjs` 需要以远程调试端口启动已安装程序：

```text
--remote-debugging-port=9333
```

---

## 10. 发布流程

1. 修改 `package.json` 的 `version`
2. 同步更新 `README.md` 中安装包/zip 版本号
3. 更新 `dist/使用说明.txt`
4. 执行：

```powershell
npm run typecheck
# 按需运行功能测试，例如：
npm run features3
npm run search
npm run operations
npm run tabs
npm run columns
npm run terminal-tabs
npm run ship
```

`ship.ps1` 会：

- 构建
- 生成 NSIS 安装包
- 关闭运行中的 Trove
- 静默安装
- 启动新版本

安装包只留在：

```text
dist\
```

不会再复制到桌面。

便携 zip 当前是手工用 7za 打包，未封装成 npm script。

---

## 11. 后续建议

按价值排序：

1. **空格快速预览**
   - 图片 / PDF / 文本 / 代码 / 视频 / 压缩包
   - 文件属性、EXIF、哈希
2. **`Ctrl+K` 命令面板**
   - 跳路径、执行操作、搜索
3. **批量重命名**
   - 查找替换、正则、编号、预览、冲突检测
4. **重复文件 / 大文件清理**
   - 与磁盘占用分析打通
5. **标签页会话恢复**
   - 重启恢复标签
   - 恢复已关闭标签
   - 固定标签持久化
6. **文件内容搜索**
   - 文本 / Markdown / 代码
7. **NTFS USN/MFT 持久索引**
   - 启动即用，接近 Everything
8. **压缩包预览 / 解压**
9. **复制校验 / 哈希**
10. **网络路径 / WSL 路径**

不建议做：内置代码编辑器、内置视频播放器、云盘同步、完整下载器。

---

## 12. 交接注意事项

- 不要改现有配色体系，当前 UI 是米白 + 绿色 + 铜色
- 不要重新引入桌面安装包复制
- 不要删除 `isSubPath` 的 `isAbsolute(rel)` 判断
- 修改固定标签导航时，优先走 `navigate` / `goHistory` / `openNewTabRef`
- 修改托盘关闭行为时，确保托盘菜单仍然能真正退出
- 修改搜索/索引后，确认磁盘占用分析仍然优先使用索引
- 提交前清理：
  - `.trove-*`
  - `.trove-demo`
  - `shots/`
  - 临时测试脚本
- 当前工作区源码是干净的，业务代码最新提交为 `e490217`

---

## 13. 参考

项目内文档：

- `README.md`：功能与使用说明
- `dist/使用说明.txt`：交付版说明
- `scripts/`：测试、构建、截图、安装脚本

如果后续接手者只读一个文件，优先读本文件，再读 `src/renderer/src/App.tsx`、`src/main/index.ts`、`src/main/file-operations.ts`、`src/main/index-service.ts`。
