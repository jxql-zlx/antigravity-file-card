import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import { z } from "zod/v4";

type ActionType = "open_file" | "side_pane" | "open_folder";

interface FileItemData {
  path: string;
  fileUri: string;
  name: string;
  extLabel: string;
  category:
    | "word"
    | "excel"
    | "ppt"
    | "pdf"
    | "image"
    | "archive"
    | "code"
    | "text"
    | "other";
  sizeText?: string;
  description?: string;
  exists: boolean;
  imageDataUrl?: string;
}

interface StructuredPayload {
  files?: FileItemData[];
  defaultAction?: ActionType;
  path?: string;
  fileUri?: string;
  name?: string;
  extLabel?: string;
  category?: FileItemData["category"];
  sizeText?: string;
  description?: string;
  exists?: boolean;
  imageDataUrl?: string;
}

const ACTION_LABELS: Record<ActionType, string> = {
  open_file: "打开文件",
  side_pane: "在侧边栏打开",
  open_folder: "在文件夹中显示",
};

const ToggleAuxPaneResultSchema = z
  .object({
    isError: z.boolean().optional(),
  })
  .passthrough();

const app = new App({ name: "file-card", version: "1.4.0" }, {});

let currentFiles: FileItemData[] = [];
let activeAction: ActionType = "open_file";
let openMenuIndex: number | null = null;
let toastTimer: number | null = null;

const stageEl = document.getElementById("stage") as HTMLDivElement;
const cardListEl = document.getElementById("card-list") as HTMLDivElement;
const toastEl = document.getElementById("toast") as HTMLDivElement;

const CATEGORY_COLORS: Record<FileItemData["category"], string> = {
  word: "#2B579A",
  excel: "#217346",
  ppt: "#D24726",
  pdf: "#D93025",
  image: "#7C3AED",
  archive: "#D97706",
  code: "#475569",
  text: "#8C8C8C",
  other: "#8C8C8C",
};

function getIconSvg(category: FileItemData["category"]): string {
  switch (category) {
    case "image":
      return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>`;
    case "excel":
      return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>`;
    case "code":
      return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/></svg>`;
    case "archive":
      return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/></svg>`;
    default:
      return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h6"/></svg>`;
  }
}

function showToast(message: string, isError = false) {
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }
  toastEl.textContent = message;
  toastEl.classList.toggle("is-error", isError);
  toastEl.classList.add("is-visible");
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove("is-visible");
    toastTimer = null;
  }, 3200);
}

function closeAllMenus() {
  openMenuIndex = null;
  stageEl.style.paddingBottom = "";
  cardListEl.querySelectorAll<HTMLElement>(".row").forEach((row) => {
    row.classList.remove("menu-open");
    const dd = row.querySelector<HTMLElement>(".dropdown");
    const btn = row.querySelector<HTMLButtonElement>(".btn-chevron");
    if (dd) dd.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
  });
}

function toggleRowMenu(index: number) {
  const wasOpen = openMenuIndex === index;
  closeAllMenus();
  if (wasOpen) return;

  const row = cardListEl.querySelector<HTMLElement>(
    `.row[data-index="${index}"]`,
  );
  if (!row) return;
  const dd = row.querySelector<HTMLElement>(".dropdown");
  const btn = row.querySelector<HTMLButtonElement>(".btn-chevron");
  if (!dd || !btn) return;

  openMenuIndex = index;
  row.classList.add("menu-open");
  dd.hidden = false;
  btn.setAttribute("aria-expanded", "true");

  // Only add bottom space if dropdown extends past the card bottom
  const rowsBelow = currentFiles.length - 1 - index;
  const neededExtra = Math.max(0, 128 - rowsBelow * 64);
  if (neededExtra > 0) {
    stageEl.style.paddingBottom = `${neededExtra + 8}px`;
  }
}

function syncActiveActionUI() {
  cardListEl.querySelectorAll<HTMLElement>(".row").forEach((row) => {
    const idx = Number(row.dataset.index);
    const file = currentFiles[idx];
    const primaryBtn = row.querySelector<HTMLButtonElement>(".btn-primary");
    if (primaryBtn) {
      primaryBtn.textContent = ACTION_LABELS[activeAction];
      if (file) {
        primaryBtn.disabled =
          activeAction === "open_folder" ? !file.path : !file.exists;
      }
    }
    row.querySelectorAll<HTMLButtonElement>(".menu-item").forEach((item) => {
      item.classList.toggle("is-selected", item.dataset.action === activeAction);
    });
  });
}

function setActiveAction(action: ActionType, persist = false) {
  activeAction = action;
  syncActiveActionUI();
  if (persist) {
    app
      .callServerTool({
        name: "set_default_action",
        arguments: { action },
      })
      .catch(() => {});
  }
}

async function runAction(file: FileItemData, action: ActionType) {
  closeAllMenus();

  if (action === "open_file") {
    try {
      const res = await app.callServerTool({
        name: "open_file",
        arguments: { path: file.path },
      });
      if (res.isError) {
        const msg =
          res.content?.find((c) => c.type === "text")?.text || "打开文件失败";
        showToast(msg, true);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "打开文件失败", true);
    }
    return;
  }

  if (action === "open_folder") {
    try {
      const res = await app.callServerTool({
        name: "open_folder",
        arguments: { path: file.path },
      });
      if (res.isError) {
        const msg =
          res.content?.find((c) => c.type === "text")?.text || "打开文件夹失败";
        showToast(msg, true);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "打开文件夹失败", true);
    }
    return;
  }

  if (action === "side_pane") {
    try {
      const result = await app.request(
        {
          method: "com.google.antigravity/toggle-aux-pane",
          params: {
            tabType: "fileView",
            uri: file.fileUri,
          },
        },
        ToggleAuxPaneResultSchema,
      );
      if (result?.isError) {
        showToast("该文件暂不支持在侧边栏打开，请切换「打开文件」", true);
      }
    } catch {
      showToast("当前视图不支持侧边栏打开，请切换「打开文件」", true);
    }
  }
}

function createRowElement(file: FileItemData, index: number): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "row";
  row.dataset.index = String(index);

  const iconBox = document.createElement("div");
  iconBox.className = "icon-box";
  iconBox.setAttribute("aria-hidden", "true");
  if (file.imageDataUrl) {
    iconBox.style.backgroundColor = "transparent";
    iconBox.classList.add("has-thumb");
    const img = document.createElement("img");
    img.src = file.imageDataUrl;
    img.alt = file.name;
    iconBox.appendChild(img);
  } else {
    iconBox.style.backgroundColor =
      CATEGORY_COLORS[file.category] || CATEGORY_COLORS.other;
    iconBox.innerHTML = getIconSvg(file.category);
  }

  const meta = document.createElement("div");
  meta.className = "meta";

  const titleEl = document.createElement("div");
  titleEl.className = "title";
  titleEl.textContent = file.name;
  titleEl.title = file.path;

  const subtitleEl = document.createElement("div");
  subtitleEl.className = "subtitle";
  const metaParts: string[] = [];
  if (file.extLabel) metaParts.push(file.extLabel);
  if (file.description) {
    metaParts.push(file.description);
  } else if (file.sizeText) {
    metaParts.push(file.sizeText);
  }
  if (!file.exists) {
    metaParts.push("文件不存在");
  }
  subtitleEl.textContent = metaParts.join(" · ") || "FILE";

  meta.appendChild(titleEl);
  meta.appendChild(subtitleEl);

  const actions = document.createElement("div");
  actions.className = "actions";
  actions.innerHTML = `
    <div class="split-btn">
      <button class="btn-primary" type="button">${ACTION_LABELS[activeAction]}</button>
      <span class="split-divider" aria-hidden="true"></span>
      <button class="btn-chevron" type="button" aria-label="更多打开方式" aria-haspopup="menu" aria-expanded="false">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
      </button>
    </div>
    <div class="dropdown" role="menu" hidden>
      <button class="menu-item" data-action="side_pane" type="button" role="menuitem">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M15 3v18"/></svg>
        <span>在侧边栏打开</span>
        <span class="check" aria-hidden="true">✓</span>
      </button>
      <button class="menu-item" data-action="open_file" type="button" role="menuitem">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
        <span>打开文件</span>
        <span class="check" aria-hidden="true">✓</span>
      </button>
      <button class="menu-item" data-action="open_folder" type="button" role="menuitem">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
        <span>在文件夹中显示</span>
        <span class="check" aria-hidden="true">✓</span>
      </button>
    </div>
  `;

  const primaryBtn = actions.querySelector<HTMLButtonElement>(".btn-primary")!;
  const chevronBtn = actions.querySelector<HTMLButtonElement>(".btn-chevron")!;
  const menuItems = actions.querySelectorAll<HTMLButtonElement>(".menu-item");

  primaryBtn.disabled =
    activeAction === "open_folder" ? !file.path : !file.exists;

  primaryBtn.addEventListener("click", () => {
    void runAction(file, activeAction);
  });

  chevronBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleRowMenu(index);
  });

  menuItems.forEach((btn) => {
    const action = btn.dataset.action as ActionType;
    btn.classList.toggle("is-selected", action === activeAction);
    btn.disabled = action === "open_folder" ? !file.path : !file.exists;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      setActiveAction(action, true);
      closeAllMenus();
    });
  });

  row.appendChild(iconBox);
  row.appendChild(meta);
  row.appendChild(actions);
  return row;
}

function renderFiles(files: FileItemData[], defaultAction?: ActionType) {
  closeAllMenus();
  currentFiles = files;
  if (defaultAction && ACTION_LABELS[defaultAction]) {
    activeAction = defaultAction;
  }

  cardListEl.innerHTML = "";
  files.forEach((file, idx) => {
    cardListEl.appendChild(createRowElement(file, idx));
  });
}

document.addEventListener("click", (e) => {
  if (openMenuIndex === null) return;
  const target = e.target as HTMLElement;
  if (!target.closest(".actions")) {
    closeAllMenus();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && openMenuIndex !== null) {
    closeAllMenus();
  }
});

app.ontoolinput = ({ arguments: args }) => {
  const previewList: FileItemData[] = [];
  if (Array.isArray(args?.files)) {
    for (const f of args.files as Array<{ path?: string; title?: string }>) {
      if (typeof f?.path === "string") {
        const name = f.title || f.path.split(/[/\\]/).filter(Boolean).pop() || "";
        const ext = name.includes(".") ? name.split(".").pop()!.toUpperCase() : "FILE";
        previewList.push({
          path: f.path,
          fileUri: "",
          name,
          extLabel: ext,
          category: "other",
          exists: true,
        });
      }
    }
  } else if (Array.isArray(args?.paths)) {
    for (const p of args.paths as string[]) {
      if (typeof p === "string") {
        const name = p.split(/[/\\]/).filter(Boolean).pop() || "";
        const ext = name.includes(".") ? name.split(".").pop()!.toUpperCase() : "FILE";
        previewList.push({
          path: p,
          fileUri: "",
          name,
          extLabel: ext,
          category: "other",
          exists: true,
        });
      }
    }
  } else if (typeof args?.path === "string") {
    const name =
      (typeof args.title === "string" && args.title) ||
      args.path.split(/[/\\]/).filter(Boolean).pop() ||
      "";
    const ext = name.includes(".") ? name.split(".").pop()!.toUpperCase() : "FILE";
    previewList.push({
      path: args.path,
      fileUri: "",
      name,
      extLabel: ext,
      category: "other",
      exists: true,
    });
  }

  if (previewList.length > 0 && currentFiles.length === 0) {
    renderFiles(previewList);
  }
};

app.ontoolresult = (result) => {
  const sc = result.structuredContent as StructuredPayload | undefined;
  if (!sc) return;

  if (Array.isArray(sc.files) && sc.files.length > 0) {
    renderFiles(sc.files, sc.defaultAction);
    return;
  }

  if (typeof sc.path === "string") {
    renderFiles(
      [
        {
          path: sc.path,
          fileUri: sc.fileUri || "",
          name: sc.name || sc.path.split(/[/\\]/).pop() || sc.path,
          extLabel: sc.extLabel || "FILE",
          category: sc.category || "other",
          sizeText: sc.sizeText,
          description: sc.description,
          exists: sc.exists ?? true,
          imageDataUrl: sc.imageDataUrl,
        },
      ],
      sc.defaultAction,
    );
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function init() {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

init().catch(() => {});
