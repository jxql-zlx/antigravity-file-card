import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, "..", "cmd", "file-card", "card.html");
fs.mkdirSync(path.dirname(outPath), { recursive: true });

const built = await esbuild.build({
  entryPoints: [path.join(__dirname, "src", "card.ts")],
  bundle: true,
  minify: true,
  format: "esm",
  target: ["es2022"],
  write: false,
});

const jsCode = built.outputFiles[0].text.replace(/<\/script>/gi, "<\\/script>");

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>File Card</title>
  <style>
    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: transparent;
      color: var(--color-text-primary, #1f1f1f);
      font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif);
      -webkit-font-smoothing: antialiased;
    }

    .stage {
      position: relative;
      padding: 4px 2px 6px 2px;
      transition: padding-bottom 120ms ease;
    }

    .card-list {
      min-height: 64px;
      border-radius: 14px;
      background: var(--color-background-secondary, #f7f7f8);
      border: 1px solid var(--color-border-primary, #e7e7ea);
      transition: border-color 140ms ease, background-color 140ms ease;
    }

    .card-list:hover {
      border-color: var(--color-border-secondary, #dcdce0);
    }

    .row {
      position: relative;
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 11px 14px;
      min-height: 64px;
    }

    .row + .row {
      border-top: 1px solid var(--color-border-primary, #eaecef);
    }

    .row.menu-open {
      z-index: 30;
    }

    .icon-box {
      flex: 0 0 40px;
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: #8c8c8c;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      user-select: none;
    }

    .icon-box.has-thumb {
      border: 1px solid var(--color-border-primary, rgba(0, 0, 0, 0.08));
    }

    .icon-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .meta {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .title {
      font-size: 14px;
      font-weight: 500;
      line-height: 1.35;
      color: var(--color-text-primary, #1f1f1f);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .subtitle {
      font-size: 12px;
      line-height: 1.3;
      color: var(--color-text-tertiary, #94949c);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      letter-spacing: 0.01em;
    }

    .actions {
      position: relative;
      flex: 0 0 auto;
    }

    .split-btn {
      display: inline-flex;
      align-items: stretch;
      height: 36px;
      border-radius: 9px;
      background: var(--color-background-primary, #ffffff);
      border: 1px solid var(--color-border-primary, #e4e4e7);
      overflow: hidden;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
    }

    .split-btn button {
      appearance: none;
      border: none;
      background: transparent;
      color: var(--color-text-primary, #1f1f1f);
      font: inherit;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background-color 120ms ease, color 120ms ease;
    }

    .split-btn button:hover:not(:disabled) {
      background: var(--color-background-secondary, #f3f3f5);
    }

    .split-btn button:active:not(:disabled) {
      background: var(--color-background-tertiary, #eaeaef);
    }

    .split-btn button:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .btn-primary {
      padding: 0 13px;
      font-size: 13.5px;
      font-weight: 450;
      white-space: nowrap;
    }

    .split-divider {
      width: 1px;
      background: var(--color-border-primary, #e8e8ec);
      align-self: stretch;
    }

    .btn-chevron {
      width: 32px;
      padding: 0;
      color: var(--color-text-secondary, #52525b);
    }

    .btn-chevron svg {
      transition: transform 160ms ease;
    }

    .row.menu-open .btn-chevron svg {
      transform: rotate(180deg);
    }

    .dropdown {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      min-width: 176px;
      padding: 6px;
      border-radius: 12px;
      background: var(--color-background-primary, #ffffff);
      border: 1px solid var(--color-border-primary, #e8e8ec);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1), 0 2px 6px rgba(0, 0, 0, 0.04);
      z-index: 40;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .dropdown[hidden] {
      display: none;
    }

    .menu-item {
      appearance: none;
      border: none;
      background: transparent;
      color: var(--color-text-primary, #1f1f1f);
      font: inherit;
      font-size: 13.5px;
      line-height: 1.3;
      padding: 8px 11px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      text-align: left;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 110ms ease;
    }

    .menu-item:hover:not(:disabled) {
      background: var(--color-background-secondary, #f3f3f6);
    }

    .menu-item:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .menu-item svg {
      flex: 0 0 auto;
      color: var(--color-text-secondary, #4b5563);
    }

    .menu-item .check {
      margin-left: auto;
      opacity: 0;
      color: var(--color-text-primary, #1f1f1f);
      font-size: 12px;
      font-weight: 600;
    }

    .menu-item.is-selected {
      font-weight: 500;
    }

    .menu-item.is-selected .check {
      opacity: 1;
    }

    .toast {
      margin-top: 6px;
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 12px;
      color: var(--color-text-secondary, #52525b);
      background: var(--color-background-secondary, #f4f4f5);
      border: 1px solid var(--color-border-primary, #e4e4e7);
      display: none;
    }

    .toast.is-visible {
      display: block;
    }

    .toast.is-error {
      color: var(--color-text-danger, #b91c1c);
      background: var(--color-background-danger, #fef2f2);
      border-color: var(--color-border-danger, #fecaca);
    }
  </style>
</head>
<body>
  <div id="stage" class="stage">
    <div id="card-list" class="card-list"></div>
    <div id="toast" class="toast" role="status" aria-live="polite"></div>
  </div>
  <script type="module">${jsCode}</script>
</body>
</html>
`;

fs.writeFileSync(outPath, html, "utf8");
console.log("Built cmd/file-card/card.html (" + Buffer.byteLength(html, "utf8") + " bytes)");

