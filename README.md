# Antigravity File Card

A **zero-dependency Go MCP App** plugin for [Google Antigravity](https://antigravity.google) that renders local deliverables (Word, Excel, PowerPoint, PDF, TXT, Markdown, images, archives, etc.) as clean interactive file cards directly inside the conversation.

一个基于 **Go 零依赖单文件** 实现的 **Google Antigravity MCP App** 文件交付卡片插件，免 Node.js、免 `npm install`，下载解压即用。

## Features / 功能特性

- **Zero-Dependency Single Binary / 零依赖单文件**：后端用 Go 标准库重写并通过 `//go:embed` 内嵌前端页面，体积仅 ~2.8 MB、常驻内存 ~8 MB、冷启动毫秒级。
- **Unified Single & Multi-File Cards / 单文件与多文件合并卡片**：支持单文件展示，也支持通过 `paths` / `files` 将多个交付文件合并在同一张圆角卡片内集中交付。
- **Three Open Modes / 三种打开方式**：
  - **在侧边栏打开 (Open in Side Pane)**：通过 `com.google.antigravity/toggle-aux-pane` 在 Antigravity 右侧边栏打开预览。
  - **打开文件 (Open File)**：调用系统默认程序直接打开（如 Word、WPS、Excel、图片查看器等）。
  - **在文件夹中显示 (Reveal in Folder)**：在 Windows 资源管理器 / macOS Finder 中直接定位并选中该文件。
- **Split-Button Mode Switcher / 分割按钮记忆偏好**：下拉菜单用于切换默认打开方式（不误触发打开），点击左侧主按钮执行对应操作，并自动持久化你的默认选择。
- **File Type Icons & Image Thumbnails / 类型配色与图片缩略图**：按文件类型自动配色（Word 蓝、Excel 绿、PPT 橙、PDF 红等），轻量图片自动显示缩略图。
- **Auto-Delivery Rule / 自动交付规则**：内置 `rules/AGENTS.md`，开启插件后 Agent 在交付最终文件时会自动完成说明并在末尾调用 `present_file` 输出卡片。

## Quick Install / 快速安装（无需 Node.js / Go）

从 [GitHub Releases](https://github.com/jxql-zlx/antigravity-file-card/releases/latest) 下载对应系统的压缩包，解压到 `~/.gemini/config/plugins/`（确保目录路径为 `~/.gemini/config/plugins/file-card/`）即可。

### Windows (PowerShell 一键安装)

```powershell
$dst = "$env:USERPROFILE\.gemini\config\plugins"
New-Item -ItemType Directory -Force -Path $dst | Out-Null
$zip = "$env:TEMP\antigravity-file-card.zip"
Invoke-WebRequest -Uri "https://github.com/jxql-zlx/antigravity-file-card/releases/latest/download/antigravity-file-card-windows-amd64.zip" -OutFile $zip
Expand-Archive -Path $zip -DestinationPath $dst -Force
Remove-Item $zip
```

### macOS (Apple Silicon)

```bash
mkdir -p ~/.gemini/config/plugins
curl -fsSL https://github.com/jxql-zlx/antigravity-file-card/releases/latest/download/antigravity-file-card-darwin-arm64.tar.gz \
  | tar -xz -C ~/.gemini/config/plugins
```

### Linux (x86_64)

```bash
mkdir -p ~/.gemini/config/plugins
curl -fsSL https://github.com/jxql-zlx/antigravity-file-card/releases/latest/download/antigravity-file-card-linux-amd64.tar.gz \
  | tar -xz -C ~/.gemini/config/plugins
```

Antigravity automatically discovers plugins in `~/.gemini/config/plugins/`. Refresh the Plugins UI or restart Antigravity if it does not show up immediately.

## Build from Source / 从源码编译

Requires **Go 1.22+** (Node.js is only needed if you modify the frontend UI in `ui/`):

```bash
git clone https://github.com/jxql-zlx/antigravity-file-card.git ~/.gemini/config/plugins/file-card
cd ~/.gemini/config/plugins/file-card
go build -trimpath -ldflags="-s -w" -o bin/file-card ./cmd/file-card      # macOS / Linux
# Windows: go build -trimpath -ldflags="-s -w" -o bin/file-card.exe ./cmd/file-card
```

If you edit `ui/src/card.ts` or `ui/build.mjs`:

```bash
cd ui
npm install
npm run build   # outputs directly to ../cmd/file-card/card.html
cd ..
go build -trimpath -ldflags="-s -w" -o bin/file-card.exe ./cmd/file-card
```

## Project Structure / 目录结构

```text
file-card/
├── plugin.json                # Antigravity plugin manifest
├── mcp_config.json            # MCP server launch config
├── assets/logo.svg            # Plugin icon
├── rules/AGENTS.md            # Auto-delivery rule for agents
├── go.mod                     # Zero external Go dependencies
├── cmd/file-card/
│   ├── main.go                # MCP JSON-RPC 2.0 stdio server + //go:embed card.html
│   ├── card.html              # Prebuilt self-contained MCP App UI
│   ├── opener_windows.go      # Windows native open / explorer /select
│   ├── opener_darwin.go       # macOS open / open -R
│   └── opener_linux.go        # Linux xdg-open
├── ui/                        # Frontend source (only needed for UI development)
│   ├── package.json
│   ├── build.mjs
│   └── src/card.ts
└── .github/workflows/
    └── release.yml            # Multi-platform GitHub Releases workflow
```

## License

[MIT](./LICENSE)
