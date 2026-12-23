import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = "ui://file-card/card.html";
const DEV_HTML_PATH = process.env.FILE_CARD_HTML_PATH;
const DEFAULT_HTML_PATH = path.join(__dirname, "dist", "card.html");

const CACHED_HTML = DEV_HTML_PATH
  ? null
  : fs.readFileSync(DEFAULT_HTML_PATH, "utf8");

const PREFS_DIR = process.env.PLUGIN_DATA || path.join(__dirname, "dist");
const PREFS_PATH = path.join(PREFS_DIR, "prefs.json");
const VALID_ACTIONS = new Set(["open_file", "side_pane", "open_folder"]);

function loadDefaultAction() {
  try {
    const raw = JSON.parse(fs.readFileSync(PREFS_PATH, "utf8"));
    if (VALID_ACTIONS.has(raw?.defaultAction)) return raw.defaultAction;
  } catch {
    // ignore missing or malformed prefs
  }
  return "open_file";
}

let currentDefaultAction = loadDefaultAction();

function saveDefaultAction(action) {
  if (!VALID_ACTIONS.has(action)) return;
  currentDefaultAction = action;
  try {
    fs.mkdirSync(PREFS_DIR, { recursive: true });
    fs.writeFileSync(
      PREFS_PATH,
      JSON.stringify({ defaultAction: action }),
      "utf8",
    );
  } catch {
    // non-fatal
  }
}

const IMAGE_MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
};

const MAX_INLINE_THUMB_BYTES = 180 * 1024;
const MAX_TOTAL_THUMB_BYTES = 500 * 1024;

function getCategory(ext) {
  switch (ext) {
    case ".doc":
    case ".docx":
    case ".rtf":
    case ".odt":
      return "word";
    case ".xls":
    case ".xlsx":
    case ".csv":
    case ".ods":
      return "excel";
    case ".ppt":
    case ".pptx":
    case ".odp":
      return "ppt";
    case ".pdf":
      return "pdf";
    case ".png":
    case ".jpg":
    case ".jpeg":
    case ".gif":
    case ".webp":
    case ".svg":
    case ".bmp":
      return "image";
    case ".zip":
    case ".rar":
    case ".7z":
    case ".tar":
    case ".gz":
      return "archive";
    case ".js":
    case ".mjs":
    case ".cjs":
    case ".ts":
    case ".tsx":
    case ".jsx":
    case ".py":
    case ".java":
    case ".go":
    case ".rs":
    case ".c":
    case ".cpp":
    case ".h":
    case ".html":
    case ".css":
    case ".json":
    case ".yaml":
    case ".yml":
    case ".xml":
    case ".sql":
    case ".sh":
    case ".ps1":
      return "code";
    case ".txt":
    case ".md":
    case ".markdown":
    case ".log":
      return "text";
    default:
      return "other";
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return undefined;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace(/\.0$/, "")} KB`;
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function normalizeFilePath(inputPath) {
  if (inputPath.startsWith("file://")) {
    return fileURLToPath(inputPath);
  }
  return path.resolve(inputPath);
}

function getWindowsExplorerExe() {
  return path.join(process.env.WINDIR || "C:\\Windows", "explorer.exe");
}

function spawnFireAndForget(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      detached: true,
      stdio: "ignore",
      ...options,
    });
    let settled = false;
    child.once("error", (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
    child.once("spawn", () => {
      if (!settled) {
        settled = true;
        child.unref();
        resolve();
      }
    });
  });
}

async function openFileWithOS(filePath) {
  if (process.platform === "win32") {
    await spawnFireAndForget(getWindowsExplorerExe(), [filePath]);
  } else if (process.platform === "darwin") {
    await spawnFireAndForget("open", [filePath]);
  } else {
    await spawnFireAndForget("xdg-open", [filePath]);
  }
}

async function revealInFolderWithOS(filePath) {
  if (process.platform === "win32") {
    const explorerExe = getWindowsExplorerExe();
    if (fs.existsSync(filePath)) {
      await spawnFireAndForget(explorerExe, [`/select,"${filePath}"`], {
        windowsVerbatimArguments: true,
      });
    } else {
      await spawnFireAndForget(explorerExe, [path.dirname(filePath)]);
    }
  } else if (process.platform === "darwin") {
    await spawnFireAndForget("open", ["-R", filePath]);
  } else {
    await spawnFireAndForget("xdg-open", [path.dirname(filePath)]);
  }
}

function buildFileEntry(item, thumbBudget) {
  const resolvedPath = normalizeFilePath(item.path);
  const name = item.title?.trim() || path.basename(resolvedPath);
  const ext = path.extname(resolvedPath).toLowerCase();
  const extLabel = ext ? ext.slice(1).toUpperCase() : "FILE";
  const category = getCategory(ext);
  const fileUri = pathToFileURL(resolvedPath).href;

  let exists = false;
  let sizeText;
  let imageDataUrl;

  try {
    const stat = fs.statSync(resolvedPath);
    exists = stat.isFile() || stat.isDirectory();
    if (stat.isFile()) {
      sizeText = formatBytes(stat.size);
      const mime = IMAGE_MIME[ext];
      if (
        mime &&
        stat.size <= MAX_INLINE_THUMB_BYTES &&
        thumbBudget.used + stat.size <= MAX_TOTAL_THUMB_BYTES
      ) {
        const buf = fs.readFileSync(resolvedPath);
        imageDataUrl = `data:${mime};base64,${buf.toString("base64")}`;
        thumbBudget.used += stat.size;
      }
    }
  } catch {
    exists = false;
  }

  return {
    path: resolvedPath,
    fileUri,
    name,
    extLabel,
    category,
    sizeText,
    description: item.description?.trim() || undefined,
    exists,
    imageDataUrl,
  };
}

const server = new McpServer({
  name: "file-card",
  version: "1.4.0",
});

server.registerResource(
  "file-card-app",
  APP_URI,
  {
    title: "File Card UI",
    description: "Interactive file attachment card with open/reveal actions",
    mimeType: "text/html;profile=mcp-app",
    _meta: {
      ui: { prefersBorder: false },
      "com.google.antigravity/ui": { scrollable: false },
    },
  },
  async () => {
    const html = CACHED_HTML ?? fs.readFileSync(DEV_HTML_PATH, "utf8");
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: "text/html;profile=mcp-app",
          text: html,
        },
      ],
    };
  },
);

server.registerTool(
  "present_file",
  {
    title: "Present File Card",
    description:
      "Render one or multiple local files inside a single interactive file card in the conversation, with options to open in the Antigravity side pane, open directly with the system default app, or reveal in the folder. Prefer passing `files` or `paths` to merge multiple deliverables into one card.",
    inputSchema: {
      path: z
        .string()
        .min(1)
        .optional()
        .describe("Absolute path (or file:// URI) to a single local file"),
      title: z
        .string()
        .optional()
        .describe("Optional display filename override (single-file mode)"),
      description: z
        .string()
        .optional()
        .describe("Optional short subtitle note (single-file mode)"),
      paths: z
        .array(z.string().min(1))
        .optional()
        .describe("List of absolute paths to merge into one unified file card"),
      files: z
        .array(
          z.object({
            path: z.string().min(1),
            title: z.string().optional(),
            description: z.string().optional(),
          }),
        )
        .optional()
        .describe(
          "List of file objects ({ path, title?, description? }) to merge into one unified file card",
        ),
    },
    _meta: {
      ui: { resourceUri: APP_URI },
    },
  },
  async ({ path: singlePath, title, description, paths, files }) => {
    const rawItems = [];
    if (Array.isArray(files) && files.length > 0) {
      rawItems.push(...files);
    }
    if (Array.isArray(paths) && paths.length > 0) {
      for (const p of paths) {
        rawItems.push({ path: p });
      }
    }
    if (singlePath) {
      rawItems.push({ path: singlePath, title, description });
    }

    if (rawItems.length === 0) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "present_file requires at least one file via `path`, `paths`, or `files`.",
          },
        ],
      };
    }

    // Deduplicate by resolved path while preserving order
    const seen = new Set();
    const thumbBudget = { used: 0 };
    const entries = [];
    for (const item of rawItems) {
      const normalized = normalizeFilePath(item.path);
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      entries.push(buildFileEntry(item, thumbBudget));
    }

    const summaryList = entries.map((e) => e.name).join(", ");
    const structuredContent = {
      files: entries,
      defaultAction: currentDefaultAction,
      // Keep single-file fields for backward compatibility if only 1 file
      ...(entries.length === 1 ? entries[0] : {}),
    };

    return {
      content: [
        {
          type: "text",
          text: `Presented file card for ${entries.length} file(s): ${summaryList}`,
        },
      ],
      structuredContent,
    };
  },
);

server.registerTool(
  "open_file",
  {
    title: "Open File",
    description:
      "Open a local file with the operating system's default application.",
    inputSchema: {
      path: z.string().min(1),
    },
    _meta: {
      ui: { visibility: ["app"] },
    },
  },
  async ({ path: inputPath }) => {
    const resolvedPath = normalizeFilePath(inputPath);
    if (!fs.existsSync(resolvedPath)) {
      return {
        isError: true,
        content: [{ type: "text", text: `文件不存在：${resolvedPath}` }],
      };
    }
    try {
      await openFileWithOS(resolvedPath);
      return {
        content: [{ type: "text", text: `Opened ${resolvedPath}` }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `打开文件失败：${err instanceof Error ? err.message : String(err)}`,
          },
        ],
      };
    }
  },
);

server.registerTool(
  "open_folder",
  {
    title: "Reveal File in Folder",
    description:
      "Open the file's parent folder in the OS file manager and highlight the file.",
    inputSchema: {
      path: z.string().min(1),
    },
    _meta: {
      ui: { visibility: ["app"] },
    },
  },
  async ({ path: inputPath }) => {
    const resolvedPath = normalizeFilePath(inputPath);
    const parentDir = path.dirname(resolvedPath);
    if (!fs.existsSync(resolvedPath) && !fs.existsSync(parentDir)) {
      return {
        isError: true,
        content: [{ type: "text", text: `目录不存在：${parentDir}` }],
      };
    }
    try {
      await revealInFolderWithOS(resolvedPath);
      return {
        content: [{ type: "text", text: `Revealed ${resolvedPath}` }],
      };
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `打开文件夹失败：${err instanceof Error ? err.message : String(err)}`,
          },
        ],
      };
    }
  },
);

server.registerTool(
  "set_default_action",
  {
    title: "Set Default Card Action",
    description: "Persist the user's preferred primary action on the file card.",
    inputSchema: {
      action: z.enum(["open_file", "side_pane", "open_folder"]),
    },
    _meta: {
      ui: { visibility: ["app"] },
    },
  },
  async ({ action }) => {
    saveDefaultAction(action);
    return {
      content: [{ type: "text", text: `Default action set to ${action}` }],
    };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
