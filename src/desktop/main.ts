// Oohki in its own window. What runs in a terminal runs here too, in a process of its own; the window is one more page that
// looks at it and may do nothing a page may not.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { app, BrowserWindow, dialog, Menu, nativeTheme, powerMonitor, session, shell, utilityProcess, type MenuItemConstructorOptions, type UtilityProcess } from "electron";
import type { Word } from "../app/main.ts";
import { t } from "../web/texts.ts";

const home = process.env["OOHKI_HOME"] ?? path.join(os.homedir(), ".oohki"), own = path.join(home, "window"), sizeFile = path.join(own, "size.json");
/** For tests: all of it happens, and nobody sees it. */
const unseen = process.env["OOHKI_UNSEEN"] === "1";

let beside: UtilityProcess | null = null, window: BrowserWindow | null = null, address = "", ending = false;

function show(): void {
	if (!address) return;
	if (window) { if (!unseen) { if (window.isMinimized()) window.restore(); window.show(); } return; }
	const size = fs.existsSync(sizeFile) ? JSON.parse(fs.readFileSync(sizeFile, "utf8")) as { width: number; height: number } : { width: 1320, height: 840 };
	const w = window = new BrowserWindow({
		...size, minWidth: 380, minHeight: 480, show: false, title: "Oohki", titleBarStyle: "hidden", trafficLightPosition: { x: 19, y: 23 },
		backgroundColor: nativeTheme.shouldUseDarkColors ? "#0e0e0e" : "#ffffff", webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
	});
	w.once("ready-to-show", () => { if (!unseen) w.show(); });
	w.on("close", () => { const { width, height } = w.getNormalBounds(); fs.writeFileSync(sizeFile, JSON.stringify({ width, height })); });
	w.on("closed", () => { window = null; });
	void w.loadURL(address);
}

/** The window stays with Oohki's own page. A link in an answer opens where the person opens links. */
app.on("web-contents-created", (_, contents) => {
	contents.on("will-navigate", (e) => { if (new URL(e.url).origin !== new URL(address).origin) e.preventDefault(); });
	contents.on("will-attach-webview", (e) => { e.preventDefault(); });
	contents.setWindowOpenHandler(({ url }) => {
		if (/^(https?|mailto):/i.test(url)) { if (unseen) console.log(`outside: ${url}`); else void shell.openExternal(url); }
		return { action: "deny" };
	});
	contents.on("context-menu", (_e, at) => {
		const items: MenuItemConstructorOptions[] = at.isEditable ? [{ role: "cut" }, { role: "copy" }, { role: "paste" }] : at.selectionText.trim() ? [{ role: "copy" }] : [];
		if (items.length) Menu.buildFromTemplate(items).popup();
	});
});

function menu(): Menu {
	return Menu.buildFromTemplate([
		...(process.platform === "darwin" ? [{ role: "appMenu" } as const] : []),
		{ role: "editMenu" },
		{ label: t.desktop.view, submenu: [{ role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }, ...(app.isPackaged ? [] : [{ role: "toggleDevTools" } as const])] },
		{ role: "windowMenu" },
	]);
}

function start(): void {
	Menu.setApplicationMenu(menu());
	session.defaultSession.setPermissionRequestHandler((_c, _what, answer) => answer(false));
	session.defaultSession.setPermissionCheckHandler(() => false);
	let wrong = "";
	const child = beside = utilityProcess.fork(path.join(import.meta.dirname, "../app/main.ts"), [], { serviceName: "Oohki", stdio: "inherit", execArgv: ["--disable-warning=ExperimentalWarning"] });
	child.on("message", (word: Word) => { if ("at" in word) { address = word.at; show(); } else wrong = word.wrong; });
	child.once("exit", () => {
		beside = null;
		if (!ending) { if (unseen) console.log(`ended: ${wrong}`); else dialog.showErrorBox(t.desktop.ended, wrong || t.desktop.endedMore); }
		ending = true;
		app.quit();
	});
	// The Mac waits for us when it shuts down, so that what is under way can be put down in order.
	powerMonitor.on("shutdown", ((e?: { preventDefault(): void }) => { e?.preventDefault(); app.quit(); }) as () => void);
}

app.setName("Oohki");
fs.mkdirSync(own, { recursive: true, mode: 0o700 });
app.setPath("userData", own);
if (unseen) app.setActivationPolicy?.("accessory");
app.on("activate", show);
app.on("second-instance", show);
// Closing the window ends nothing: Oohki goes on, and the Dock brings it back.
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("before-quit", (e) => {
	if (!beside) return;
	e.preventDefault();
	if (ending) return;
	ending = true;
	beside.kill();
	// The second time it is told, it does not wait for anything any more.
	setTimeout(() => beside?.kill(), 8000);
});
if (app.requestSingleInstanceLock()) void app.whenReady().then(start); else app.quit();
