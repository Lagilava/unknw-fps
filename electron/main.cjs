// UNKNW desktop shell. Loads the Vite build (dist/) through a privileged app:// scheme
// instead of file://, because file:// blocks fetch() of the FBX/GLB/WASM the game streams.
// Runtime strings like "../assets/x" resolve against app://game/index.html -> app://game/assets/x.
// ELECTRON_DEV=1 loads the Vite dev server (npm run dev) instead.
const { app, BrowserWindow, protocol, net, session } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs");

const DEV = process.env.ELECTRON_DEV === "1";
const DIST = path.join(__dirname, "..", "dist");

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

// Keep the GPU on the fast path the game was tuned for (see CLAUDE.md "Renderer Backend").
app.commandLine.appendSwitch("ignore-gpu-blocklist");
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
// Nobody has clicked yet when the loading screen comes up: let the score play anyway.
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

function registerAppProtocol() {
  protocol.handle("app", (request) => {
    const { pathname } = new URL(request.url);
    let rel = decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html";
    const file = path.normalize(path.join(DIST, rel));
    // Path-traversal guard: never serve outside dist/.
    if (!file.startsWith(DIST + path.sep) && file !== DIST) return new Response("Forbidden", { status: 403 });
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    backgroundColor: "#000000",
    title: "UNKNW",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.once("ready-to-show", () => win.show());
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") { win.setFullScreen(!win.isFullScreen()); event.preventDefault(); }
    if (DEV && input.type === "keyDown" && input.key === "F12") win.webContents.toggleDevTools();
  });
  // Links out of the game never navigate the app window.
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.loadURL(DEV ? "http://localhost:3000/" : "app://game/index.html");
  return win;
}

function canCaptureMouse(permission, requestingUrl) {
  if (permission !== "pointerLock") return false;
  try {
    const url = new URL(requestingUrl);
    return DEV ? url.origin === "http://localhost:3000" : url.protocol === "app:" && url.host === "game";
  } catch {
    return false;
  }
}

app.whenReady().then(() => {
  // Electron requires pointerLock permission for mouse look, including raw input.
  session.defaultSession.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) =>
    canCaptureMouse(permission, details.requestingUrl || requestingOrigin));
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb, details) =>
    cb(canCaptureMouse(permission, details.requestingUrl || wc.getURL())));
  if (!DEV) registerAppProtocol();
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
