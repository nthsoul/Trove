# Trove

一个为 Windows 桌面设计的本地文件浏览器。界面安静、紧凑，把“文件有多大、什么时候改过、放在哪里”放在第一眼能看到的位置。

![Trove 详细信息视图](docs/screenshots/details.png)

## 功能

- **标签页固定**：关闭按钮前的图钉可固定标签页；固定后不能关闭，切换路径时会自动打开新标签页，固定标签会保留在“关闭其他”中。
- **标签页右键**：新建、复制、添加到快速访问 / 从快速访问移除、关闭、关闭其他。
- **文件操作**：支持复制、剪切、粘贴，`Ctrl+Z` 撤销；复制/移动带进度和冲突处理。
- **拖拽移动 / 复制**：拖动文件或文件夹到目标文件夹，默认移动；按住 `Ctrl` 拖拽为复制，也可以拖到第二窗格。
- **搜索**：顶部搜索框输入 `搜索`；启动后后台静默扫描所有本地驱动器，进入文件夹后预扫描当前目录，输入时直接查内存索引；搜索框末尾可切换“当前 / 全局”，每次启动默认当前。
- **磁盘 / 文件夹打不开时**：错误页会区分“无权限、盘符断开、光驱无介质、BitLocker 未解锁”等情况，并提供“在资源管理器中打开”和“重试”。
- **开机自启动**：设置中默认开启；登录 Windows 时静默在托盘启动，不打开主界面。关闭主窗口后 Trove 继续在托盘运行，托盘菜单可以重新打开或退出。
- **新建文件**：右键空白处可新建空白文件。
- **可调列宽**：拖动“名称 / 修改日期 / 类型 / 大小”表头右侧边缘调整列宽；双击拖动柄恢复默认宽度，宽度会记住。
- **双栏分屏**：一个窗口内左右两个独立目录窗格，右侧可独立后退、上一级、刷新和浏览。
- **界面质感**：弹窗、右键菜单、快速访问、空间分析和操作进度统一使用半透明毛玻璃浮层；按钮、标签、列表和面板加入短促的过渡动画，保留原有配色并支持减少动态效果。
- **磁盘占用分析**：优先复用启动时的后台索引，打开即显示；支持无限层级下钻，条目右键可直接在 Trove 或资源管理器中打开所在位置。
- **内置终端**：底部是真正的 PowerShell 终端（xterm.js + ConPTY），直接启动 PowerShell 进程；每个标签页有独立终端，切换标签不会关闭或清空；支持 shell 自身的 Tab 补全、Ctrl+C、颜色、历史、右键复制/粘贴和上下拖动高度。
- **窗口置顶（Pin）**：标题栏图钉按钮或 `Ctrl+Shift+P`，置顶状态在标题栏以黄铜色标记。
- **快速访问**：左侧固定显示快速访问、最近使用和驱动器；标签栏右侧还有一个快速访问面板，可一键在当前标签打开，或点行尾 `+` 在新标签页打开。常用文件夹也可以添加到快速访问。
- **拖动固定**：文件夹和文件都可以从列表直接拖到左侧“快速访问”区域；快速访问项目可以上下拖动调整顺序。点击项目时，文件夹会导航，文件会用系统默认程序打开。
- **更多菜单**：文件和文件夹都打开完整的 Windows 原生 Shell 菜单（7-Zip、Code、打开方式、发送到、属性等）；多选时把全部选中项交给原生菜单。Beyond Compare 是 MSIX 打包扩展，已单独接入：单个文件夹显示“选择左边文件夹进行比较”，多选显示“用 Beyond Compare 比较”。
- **文件夹快捷打开**：文件夹行右侧有一个快捷按钮（默认 VS Code，未安装时自动回退到 PowerShell/资源管理器），单击直接打开；右键该按钮可在 PowerShell、命令提示符、资源管理器和 VS Code 之间选择。
- **显示隐藏文件**：工具栏眼睛按钮或 `Ctrl+H`，显示带隐藏/系统属性的文件和文件夹，并在状态栏提示隐藏数量。
- **文件与文件夹大小**：文件夹大小自动递归统计，边扫描边显示进度；完成后显示精确值、文件/文件夹数量。文件总大小、选中项大小和当前文件夹已统计大小显示在状态栏。
- **两种视图**：高密度详细信息列表，以及带系统原生图标和图片/视频缩略图的大图标视图。
- **详细信息面板**：所选项目的类型、大小、包含数量、修改/创建时间、完整路径和快捷操作；未选择时显示当前文件夹概览。
- **搜索、排序与多选**：当前文件夹内即时搜索，支持模糊匹配和 `ext:md`、`type:image`、`size:>10mb`、`modified:today`、`-排除词` 等高级条件；按名称、修改日期、类型、大小排序；`Ctrl`/`Shift` 多选。
- **快速访问项目**：右键文件或文件夹，或使用详细信息面板，把它添加到左侧快速访问。
- **常用文件操作**：新建文件夹、重命名、移至回收站；回收站不可用时，在明确警告后提供永久删除。
- **浅色 / 深色 / 跟随系统**，主题与窗口按钮颜色同步。
- **键盘友好**：标签页切换、方向键、`Enter`、`F2`、`Delete`、`F5`、`Alt+←/→`、`Ctrl+L`、`Ctrl+F` 等。
- **本地优先**：不联网、不上传路径或文件名；设置保存在 `%APPDATA%\Trove\settings.json`。

![带多个标签页的界面](docs/screenshots/tabs.png)

![可拖动列宽](docs/screenshots/columns.png)

![双栏分屏](docs/screenshots/split-pane.png)

![磁盘占用分析](docs/screenshots/disk-usage.png)

![内置终端](docs/screenshots/terminal-panel.png)

![快速访问面板](docs/screenshots/quick-access.png)

![已固定项目上下排序](docs/screenshots/pinned-reorder.png)

![固定文件](docs/screenshots/pinned-file.png)

![原生“更多”菜单](docs/screenshots/native-menu.png)

![文件夹完整原生“更多”菜单](docs/screenshots/folder-more.png)

![多选原生菜单](docs/screenshots/multi-menu.png)

![显示隐藏文件](docs/screenshots/hidden-files.png)

![文件夹快捷打开方式](docs/screenshots/open-with.png)

## 右键菜单说明

Trove 的“更多”使用 Windows 的 `IContextMenu`，也就是资源管理器“显示更多选项”里的经典菜单。文件和文件夹、多选都走这套系统菜单。

Windows 11 的紧凑新右键菜单没有向第三方窗口提供嵌入 API，所以无法在 Trove 内逐像素复制。Beyond Compare 是 MSIX 打包扩展，经典菜单不会自动加载它，Trove 在相同位置补接了它的入口；完整 Beyond Compare 二级菜单需要在资源管理器中打开。

如果必须看到与资源管理器完全一致的菜单，请使用右键菜单里的 **“在资源管理器中显示”**，在 Explorer 中右键。

## 安装程序（推荐）

已生成 **`dist/Trove-Setup-1.8.4-x64.exe`**（Windows x64，当前用户安装，无需管理员）。安装包只保存在项目的 `dist` 目录，桌面上只保留 Trove 快捷方式。

1. 双击安装程序。
2. 安装完成后桌面和开始菜单会出现 Trove。
3. 以后更新时，在项目目录运行：

```powershell
npm run ship
```

也可以直接双击项目根目录的 **`更新并安装.cmd`**。`ship` 会自动完成：构建新版本 → 生成安装包 → 关闭旧版 → 静默安装覆盖 → 启动新版。安装和运行都使用项目外的普通临时目录，避免工作区低完整性权限影响 NSIS。

卸载：Windows 设置 → 应用 → Trove，或运行安装目录里的 `Uninstall Trove.exe`。

## 便携版

已生成 **`dist/Trove-1.8.4-win64.zip`**（Windows x64，无需安装）。

## 自动更新

更新源为 GitHub Releases：

```text
https://github.com/nthsoul/Trove
```

发布新版本时设置 `GH_TOKEN`（需要仓库 Contents 写权限），然后：

```powershell
npm run release
```

或者推送 `v1.8.4` 这样的 tag，由 `.github/workflows/release.yml` 自动构建并发布。

1. 将 zip 解压到任意普通文件夹（桌面、下载目录等）。
2. 双击解压后的 `Trove.exe`。
3. 程序未做代码签名，Windows 可能显示 SmartScreen 提示；选择“仍要运行”即可。

> 请先解压再运行，不要在压缩包预览窗口中直接启动。

## 从源码运行

要求：Windows 10/11 x64、Node.js 20+、npm。

```powershell
npm install
npm run dev
```

常用命令：

```powershell
npm run typecheck   # 主进程 + 渲染进程类型检查
npm run build       # 构建 out/
npm run dist        # 构建并生成安装包 + dist/win-unpacked/
npm run installer   # 只生成安装包
npm run ship        # 构建、静默安装并启动最新版
npm run e2e         # Playwright 端到端验证（需要先运行 scripts/make-demo.py）
npm run tabs        # 多标签页与快速访问专项验证（需要先运行 scripts/make-demo.py）
npm run features    # 隐藏文件、拖动固定、快捷打开、原生菜单专项验证
npm run columns     # 列宽拖动、对齐和持久化验证
npm run features3   # 双栏、磁盘占用、终端验证
npm run terminal # 真实 PowerShell 终端、Tab 补全、右键复制粘贴、高度拖动
npm run search   # 模糊搜索和高级筛选
npm run operations # 复制粘贴、撤销、新建文件、递归搜索
npm run shell-menu  # 重新编译原生右键菜单助手
npm run shots       # 重新生成 UI 截图（需要 demo 目录）
```

打包使用固定版本 Electron `38.4.0`，并直接复用 `node_modules/electron/dist`，避免打包时再次下载运行时。Electron 安装缓存和 npm 缓存都放在项目内的 `.cache/`（见 `.npmrc`）。

## 快捷键

| 操作 | 快捷键 |
| --- | --- |
| 新建标签页 | `Ctrl+N` / `Ctrl+T` |
| 关闭标签页（最后一个关闭窗口） | `Ctrl+W` |
| 下一个 / 上一个标签页 | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| 切换到第 1–8 个标签页 | `Ctrl+1` … `Ctrl+8` |
| 切换到最后一个标签页 | `Ctrl+9` |
| 编辑路径 | `Ctrl+L` |
| 搜索当前文件夹 | `Ctrl+F` |
| 显示 / 隐藏隐藏文件 | `Ctrl+H` |
| 刷新 | `F5` |
| 后退 / 前进 | `Alt+←` / `Alt+→` |
| 上一级 | `Backspace` |
| 新建文件夹 | `Ctrl+Shift+N` |
| 重命名 | `F2` |
| 移至回收站 | `Delete` |
| 窗口置顶 | `Ctrl+Shift+P` |
| 全选 | `Ctrl+A` |
| 复制选中路径 | `Ctrl+Shift+C` |

## 设计与视觉

界面设计参考从 GitHub 拉取的 **Anthropic `frontend-design` skill**：

- 仓库：<https://github.com/anthropics/skills>
- skill：`skills/frontend-design/SKILL.md`
- 本项目通过 sparse checkout 拉取到 `.skills/anthropics-skills/`

设计方向和取舍记录在 [docs/design-notes.md](docs/design-notes.md)。核心 token：

- **纸面 / 墨色**：`#F7F6F2` / `#1D1E1A`；深色 `#191B17` / `#EEEDE5`
- **苔绿主色**：`#3F5D46`（深色 `#9FBBA0`）
- **黄铜强调**：`#A97727`（只用于固定、窗口置顶和文件夹）
- **字体**：Segoe UI Variable 负责界面，Bahnschrift 负责大小/日期等数据
- **单一记忆点**：详细信息面板里放大的尺寸读数，而不是每组卡片都加装饰

![深色主题](docs/screenshots/dark.png)

## 目录结构

```
src/
  main/          Electron 主进程：窗口、IPC、文件系统、文件夹大小统计、设置
  preload/       contextBridge 暴露给渲染进程的 API
  renderer/      React 界面
    src/components/  含 TabBar（标签栏 + 快速访问面板）
    src/hooks/
    src/lib/
  shared/        主进程与渲染进程共享类型
build/           应用图标
docs/            设计与截图
scripts/         图标生成、demo 数据、截图和 e2e 脚本
dist/            打包产物
```

技术栈：Electron 38、React 19、TypeScript 5.9、Vite 8、electron-vite、lucide-react。渲染进程开启 `contextIsolation`，不启用 Node 集成，并使用 CSP 限制资源来源。

## 实现说明与边界

- 原生右键菜单由 `build/ShellContextMenu.exe` 提供。这是一个很小的 .NET WinForms 助手，通过 Windows Shell 的 `IContextMenu` 接口显示系统菜单，因此能看到 7-Zip、VS Code、打开方式、发送到等全部已安装扩展项。源码在 `build/ShellContextMenu.cs`，可用 `npm run shell-menu` 重新编译。
- 隐藏/系统属性通过 `koffi` 调用 Windows `GetFileAttributesW` 获取，而不是按文件名猜测；`Ctrl+H` 可显示或隐藏。
- 文件夹快捷打开会自动检测 VS Code 和 Windows Terminal；如果不可用，则提供 PowerShell、命令提示符和资源管理器。单击行右侧按钮使用首选方式，右键该按钮选择其他方式。
- 文件夹大小由主进程异步扫描，最多同时统计 2 个文件夹；结果缓存 5 分钟，`F5` 可强制刷新。权限不足的项目会标记为部分统计或不显示数值。
- 为避免目录环路，统计时不跟随符号链接 / junction。
- 大文件夹（如 `AppData`、`node_modules`）首次统计可能需要数秒；界面会持续显示进度，不会阻塞导航。
- 回收站操作使用 Electron `shell.trashItem`。如果当前系统无法访问回收站，删除对话框会明确提示并提供“永久删除”，不会静默永久删除。
- 文件图标来自 Windows 系统图标；图片/视频在网格视图和详细信息面板中使用系统缩略图。
- 当前版本未实现复制/粘贴、拖拽移动和标签页拖拽排序；只保留一个主窗口，通过标签页并行浏览。

## License

MIT，见 [LICENSE](LICENSE)。界面设计参考的 skill 遵循其仓库内许可证。
