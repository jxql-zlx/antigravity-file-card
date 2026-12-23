# Antigravity File Card

An **MCP App** plugin for [Google Antigravity](https://antigravity.google) that renders local deliverables (Word, Excel, PowerPoint, PDF, TXT, Markdown, images, archives, etc.) as clean interactive file cards directly inside the conversation.

一个适用于 **Google Antigravity** 的原生 **MCP App** 文件交付卡片插件，在对话中直接渲染美观的文件卡片，支持一键在侧边栏打开、调用系统默认程序打开或在文件夹中显示。

## Features / 功能特性

- **Unified Single & Multi-File Cards / 单文件与多文件合并卡片**：支持单文件展示，也支持通过 `paths` / `files` 将多个交付文件合并在同一张圆角卡片内集中交付。
- **Three Open Modes / 三种打开方式**：
  - **在侧边栏打开 (Open in Side Pane)**：通过 `com.google.antigravity/toggle-aux-pane` 在 Antigravity 右侧边栏打开预览。
  - **打开文件 (Open File)**：调用系统默认程序直接打开（如 Word、WPS、Excel、图片查看器等）。
  - **在文件夹中显示 (Reveal in Folder)**：在 Windows 资源管理器 / macOS Finder 中直接定位并选中该文件。
- **Split-Button Mode Switcher / 分割按钮记忆偏好**：下拉菜单用于切换默认打开方式（不误触发打开），点击左侧主按钮执行对应操作，并自动持久化你的默认选择。
- **File Type Icons & Image Thumbnails / 类型配色与图片缩略图**：按文件类型自动配色（Word 蓝、Excel 绿、PPT 橙、PDF 红等），轻量图片自动显示缩略图。
- **Auto-Delivery Rule / 自动交付规则**：内置 `rules/AGENTS.md`，开启插件后 Agent 在交付最终文件时会自动完成说明并在末尾调用 `present_file` 输出卡片。
- **Theme-Aware & Local-Only / 主题自适应与纯本地运行**：自动适配 Antigravity 明暗主题，不联网、不上传任何本地文件。

## Installation / 安装方式

Requires **Node.js 18+**.

### Windows (PowerShell)

```powershell
git clone https://github.com/jxql-airobot/antigravity-file-card.git "$env:USERPROFILE\.gemini\config\plugins\file-card"
Set-Location "$env:USERPROFILE\.gemini\config\plugins\file-card\server"
npm install --omit=dev
```

### macOS / Linux

```bash
git clone https://github.com/jxql-airobot/antigravity-file-card.git ~/.gemini/config/plugins/file-card
cd ~/.gemini/config/plugins/file-card/server
npm install --omit=dev
```

Antigravity automatically discovers plugins in `~/.gemini/config/plugins/`. If the plugin does not appear immediately in the Plugins UI, refresh the UI or restart Antigravity.

## Development / 开发与构建

If you modify the frontend UI in `server/src/card.ts` or `server/build.mjs`:

```bash
cd server
npm install
npm run build
```

This bundles `src/card.ts` and styles into a single self-contained HTML document at `server/dist/card.html`, served via `ui://file-card/card.html`.

## Project Structure / 目录结构

```text
file-card/
├── plugin.json           # Antigravity plugin manifest
├── mcp_config.json       # MCP server definition
├── assets/logo.svg       # Plugin icon
├── rules/AGENTS.md       # Auto-delivery rule for agents
└── server/
    ├── server.mjs        # Local MCP server (present_file, open_file, open_folder, set_default_action)
    ├── src/card.ts       # MCP App frontend logic (@modelcontextprotocol/ext-apps)
    ├── build.mjs         # Single-file HTML bundler (esbuild)
    └── dist/card.html    # Prebuilt self-contained UI bundle
```

## License

[MIT](./LICENSE)
