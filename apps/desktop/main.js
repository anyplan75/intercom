/**
 * Copyright (c) 2026 Anyplan. All Rights Reserved.
 * 스마트인터컴 데스크톱 — 웹 클라이언트(Electron) 셸.
 * 기본: Funnel(시그널링+웹 같은 출처). --local: 번들 out + 고급설정 시그널링.
 */
const { app, BrowserWindow, Menu, session, shell, dialog, ipcMain, clipboard } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

// productName은 ASCII(Intercom) — 한글은 CFBundleDisplayName (Helper 경로 NFD 이슈 회피)
app.setName("Intercom");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch(
  "disable-features",
  "WebRtcHideLocalIpsWithMdns,CalculateNativeWinOcclusion",
);

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {http.Server | null} */
let localServer = null;
let localPort = 0;

function loadDefaultConfig() {
  const candidates = [
    path.join(__dirname, "default-config.json"),
    path.join(process.resourcesPath || "", "default-config.json"),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        return JSON.parse(fs.readFileSync(p, "utf8"));
      }
    } catch {
      /* ignore */
    }
  }
  return {
    startUrl: "https://juns-macmini.tail894959.ts.net",
    window: { width: 1280, height: 860, minWidth: 960, minHeight: 640 },
  };
}

function userConfigPath() {
  return path.join(app.getPath("userData"), "desktop-config.json");
}

function readUserConfig() {
  try {
    const p = userConfigPath();
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, "utf8"));
    }
  } catch {
    /* ignore */
  }
  return {};
}

function resolveStartUrl(cfg) {
  const fromEnv = (process.env.INTERCOM_DESKTOP_URL || "").trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  const user = readUserConfig();
  if (typeof user.startUrl === "string" && user.startUrl.trim()) {
    return user.startUrl.trim().replace(/\/$/, "");
  }
  return String(cfg.startUrl || "").replace(/\/$/, "");
}

function wantsLocal() {
  return (
    process.argv.includes("--local") ||
    process.env.INTERCOM_DESKTOP_LOCAL === "1"
  );
}

function resolveWebOutDir() {
  const candidates = [
    path.join(process.resourcesPath || "", "web-out"),
    path.join(__dirname, "..", "web", "out"),
    path.join(__dirname, "web-out"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "index.html"))) return dir;
  }
  return null;
}

function contentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".txt": "text/plain; charset=utf-8",
  };
  return map[ext] || "application/octet-stream";
}

function startLocalStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
        let rel = urlPath === "/" ? "/index.html" : urlPath;
        if (rel.includes("..")) {
          res.writeHead(400);
          res.end("bad path");
          return;
        }
        let filePath = path.join(rootDir, rel);
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(rootDir, "index.html");
        }
        const data = fs.readFileSync(filePath);
        res.writeHead(200, {
          "Content-Type": contentType(filePath),
          "Cache-Control": "no-cache",
        });
        res.end(data);
      } catch (err) {
        res.writeHead(500);
        res.end(String(err && err.message ? err.message : err));
      }
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("local server bind failed"));
        return;
      }
      localServer = server;
      localPort = addr.port;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
    server.on("error", reject);
  });
}

function installPermissionHandlers() {
  const sess = session.defaultSession;
  sess.setPermissionRequestHandler((_wc, permission, callback) => {
    const allow =
      permission === "media" ||
      permission === "microphone" ||
      permission === "audioCapture" ||
      permission === "mediaKeySystem";
    callback(allow);
  });
  sess.setPermissionCheckHandler((_wc, permission) => {
    return (
      permission === "media" ||
      permission === "microphone" ||
      permission === "audioCapture" ||
      permission === "mediaKeySystem"
    );
  });
}

function buildMenu(cfg) {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
        ]
      : []),
    {
      label: "파일",
      submenu: [
        {
          label: "시작 URL로 다시 열기",
          accelerator: "CmdOrCtrl+R",
          click: () => {
            if (mainWindow) mainWindow.loadURL(resolveStartUrl(cfg));
          },
        },
        {
          label: "로컬 UI 열기 (번들)",
          click: async () => {
            try {
              const url = await ensureLocalUrl();
              if (mainWindow) await mainWindow.loadURL(url);
            } catch (err) {
              dialog.showErrorBox(
                "로컬 UI",
                err && err.message ? err.message : String(err),
              );
            }
          },
        },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },
    {
      label: "편집",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "보기",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "창",
      submenu: [{ role: "minimize" }, { role: "zoom" }, ...(isMac ? [{ type: "separator" }, { role: "front" }] : [])],
    },
    {
      label: "도움말",
      submenu: [
        {
          label: "시그널링은 웹과 동일 — 기본 숨김, 「고급 설정」에서 URL",
          enabled: false,
        },
        {
          label: "시작 URL 복사",
          click: async () => {
            const { clipboard } = require("electron");
            clipboard.writeText(resolveStartUrl(cfg));
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function ensureLocalUrl() {
  if (localServer && localPort) {
    return `http://127.0.0.1:${localPort}`;
  }
  const root = resolveWebOutDir();
  if (!root) {
    throw new Error(
      "번들 웹(out)이 없습니다. 먼저 npm run build:web 후 데스크톱을 다시 빌드하세요.",
    );
  }
  return startLocalStaticServer(root);
}

async function createWindow() {
  const cfg = loadDefaultConfig();
  const winCfg = cfg.window || {};
  installPermissionHandlers();
  buildMenu(cfg);

  mainWindow = new BrowserWindow({
    width: winCfg.width || 1280,
    height: winCfg.height || 860,
    minWidth: winCfg.minWidth || 960,
    minHeight: winCfg.minHeight || 640,
    title: "스마트인터컴",
    backgroundColor: "#0b1220",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  let startUrl;
  if (wantsLocal()) {
    startUrl = await ensureLocalUrl();
  } else {
    startUrl = resolveStartUrl(cfg);
  }

  try {
    await mainWindow.loadURL(startUrl);
  } catch (err) {
    // Funnel 실패 시 번들 UI로 폴백 (고급 설정에서 시그널링 입력)
    try {
      const local = await ensureLocalUrl();
      await mainWindow.loadURL(local);
      dialog.showMessageBox(mainWindow, {
        type: "warning",
        title: "시작 URL 연결 실패",
        message:
          "원격 시작 URL을 열지 못해 로컬 UI로 전환했습니다. 「고급 설정」에서 시그널링 URL을 넣으세요.",
        detail: err && err.message ? err.message : String(err),
      });
    } catch (localErr) {
      dialog.showErrorBox(
        "스마트인터컴",
        `시작 실패\n${err && err.message ? err.message : err}\n${localErr && localErr.message ? localErr.message : localErr}`,
      );
    }
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.handle("intercom-share-invite", async (_event, text) => {
  const body = String(text || "").trim();
  if (!body) return false;
  const encoded = encodeURIComponent(body);
  const smsUrl =
    process.platform === "darwin" ? `sms:&body=${encoded}` : `sms:?body=${encoded}`;
  try {
    await shell.openExternal(smsUrl);
    return true;
  } catch {
    clipboard.writeText(body);
    return true;
  }
});

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (localServer) {
    try {
      localServer.close();
    } catch {
      /* ignore */
    }
    localServer = null;
  }
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// file:// 참조 방지용 (미사용이지만 로드 경로 디버그 도움)
void pathToFileURL;
