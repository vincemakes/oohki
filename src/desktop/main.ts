// Oohki in its own window. What runs in a terminal runs here too, in a process of its own; the window is one more page that
// looks at it and may do nothing a page may not, but for what is in page.cjs.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, Notification, powerMonitor, powerSaveBlocker, session, shell, utilityProcess, type MenuItemConstructorOptions, type UtilityProcess } from "electron";
import type { PageBot, PageGoal } from "../app/api.ts";
import type { Reply, Told, Word } from "../app/main.ts";
import { eventsOf, heard } from "../web/heard.ts";
import type { AtLogin } from "../web/login.ts";
import { t } from "../web/texts.ts";
import { calls, waiting, type Call } from "./calls.ts";
import { isHeld, prepare } from "./held.ts";
import { endAll, play } from "./play.ts";
import { leave, shut, stage } from "./stage.ts";

const home = process.env["OOHKI_HOME"] ?? path.join(os.homedir(), ".oohki"), own = path.join(home, "window"), sizeFile = path.join(own, "size.json");
/** For tests: all of it happens, and nobody sees it. "login": as if the Mac had opened it. */
const unseen = !!process.env["OOHKI_UNSEEN"];

let beside: UtilityProcess | null = null, window: BrowserWindow | null = null, address = "", ending = false;
/** Opened by the Mac when they logged in, and not asked for yet: it is there, and out of their way. */
let quiet = false;

/** `to`: the conversation, and the line in it. */
function show(to?: Pick<Call, "bot" | "line">): void {
	quiet = false;
	if (!address) return;
	const place = to ? `/${to.bot}${to.line === undefined ? "" : `/${to.line}`}` : "";
	if (window) {
		// The page is there and has the token: only the end of its address is another.
		if (to) void window.loadURL(address.replace(/#.*/, `#${place}`)).catch(() => {});
		if (!unseen) { if (window.isMinimized()) window.restore(); window.show(); }
		return;
	}
	const size = fs.existsSync(sizeFile) ? JSON.parse(fs.readFileSync(sizeFile, "utf8")) as { width: number; height: number } : { width: 1320, height: 840 };
	const w = window = new BrowserWindow({
		...size, minWidth: 380, minHeight: 480, show: false, title: "Oohki", titleBarStyle: "hidden", trafficLightPosition: { x: 19, y: 23 },
		backgroundColor: nativeTheme.shouldUseDarkColors ? "#0e0e0e" : "#ffffff", webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, ...(canOpenAtLogin ? { preload: path.join(import.meta.dirname, "page.cjs") } : {}) },
	});
	w.once("ready-to-show", () => { if (!unseen) w.show(); });
	// From here on it is of no use to anybody: wanted while it still closes, there is a new one.
	w.on("close", () => { const { width, height } = w.getNormalBounds(); fs.writeFileSync(sizeFile, JSON.stringify({ width, height })); window = null; });
	w.on("focus", seen);
	w.webContents.on("did-navigate-in-page", seen);
	void w.loadURL(address + place).catch(() => {});
}

let bots: readonly PageBot[] = [], goals: readonly PageGoal[] = [], count = 0, locked = false;
/** As they were when it was last judged whether the person is called. */
let judged: { readonly bots: readonly PageBot[]; readonly goals: readonly PageGoal[] } | undefined, soon: NodeJS.Timeout | undefined;
/** What is heard within this time is judged together: that a goal rests is heard after its chief's last word on it, and is one call with it. */
const TOGETHER_MS = 250, LOOK_MS = 10_000;
/** What they were called for and have not looked at. */
const open = new Map<string, { readonly call: Call; readonly note: Notification }>();
/** Whose conversation they have before them. The chief's address is the plain one; a window whose page is still to come has none. */
function inView(): string | undefined {
	const at = window?.isFocused() && window.webContents.getURL();
	return at ? /^#\/([\w-]+)/.exec(new URL(at).hash)?.[1] ?? bots[0]?.id : undefined;
}

function away(is: (call: Call) => boolean): void { for (const [id, { call, note }] of open) if (is(call)) { open.delete(id); note.close(); } }
function seen(): void { const bot = inView(); if (bot) away((c) => c.bot === bot); }

function call(c: Call): void {
	if (c.bot === inView()) return;
	const note = new Notification({ title: c.title, body: c.body });
	note.on("click", () => { open.delete(c.id); show(c); });
	open.set(c.id, { call: c, note });
	if (unseen) console.log(`call: ${c.title}: ${c.body}`); else note.show();
}

/** While they go on for a goal with a time, the computer does not fall asleep by itself. Its screen may. */
let awake: number | undefined;
function stay(): void {
	const wanted = goals.some((g) => g.state === "open" && g.until !== null && !g.rests);
	if (wanted) awake ??= powerSaveBlocker.start("prevent-app-suspension");
	else if (awake !== undefined) { powerSaveBlocker.stop(awake); awake = undefined; }
}

/** The phones are called from the process beside this one. Here it is known whether anybody is at the computer. */
function tell(ends: readonly Call[] = []): void {
	beside?.postMessage({ stands: { waits: waiting(bots, goals), ends, idle: locked ? Infinity : powerMonitor.getSystemIdleTime() * 1000 } } satisfies Told);
}

/** Whether what has come since calls for the person. */
function judge(): void {
	soon = undefined;
	const wait = waiting(bots, goals), ids = new Set(wait.map((c) => c.id)), fresh = judged ? calls(judged.bots, bots, judged.goals, goals) : [];
	// What was there before the first look is in the window that opens now, if one does.
	for (const c of judged ? fresh : quiet ? wait : []) call(c);
	judged = { bots, goals };
	stay();
	away((c) => c.waits && !ids.has(c.id));
	tell(fresh.filter((c) => !c.waits));
	if (count === wait.length) return;
	count = wait.length;
	if (unseen) console.log(`waits: ${count}`); else app.setBadgeCount(count);
}

/** Listens as the page does, also while there is none. */
async function follow(): Promise<void> {
	const { origin, hash } = new URL(address);
	while (beside && !ending) {
		try {
			for await (const e of eventsOf(await fetch(`${origin}/api/live`, { headers: { authorization: `Bearer ${hash.slice(1)}` } }))) {
				bots = heard(bots, e);
				if ("goals" in e) goals = e.goals;
				soon ??= setTimeout(judge, TOGETHER_MS);
			}
		} catch { /* asked again below */ }
		await new Promise((r) => setTimeout(r, 1000));
	}
}

/** Run from its sources, it would be Electron that the Mac opens. */
const canOpenAtLogin = unseen || process.platform === "darwin" && app.isPackaged;
/** The answer is what the Mac says afterwards, not what it was asked for. */
ipcMain.handle("at-login", (e, yes?: boolean): AtLogin => {
	if (e.senderFrame?.origin !== new URL(address).origin) throw new Error("This is not Oohki's page.");
	if (yes !== undefined) app.setLoginItemSettings({ openAtLogin: yes });
	const { status } = app.getLoginItemSettings();
	return status === "enabled" ? "on" : status === "requires-approval" ? "asks" : "off";
});

/** The window stays with Oohki's own page. A link in an answer opens where the person opens links. */
app.on("web-contents-created", (_, contents) => {
	// What a Bot has made has rules of its own, and they are narrower.
	if (isHeld(contents)) return;
	contents.on("will-navigate", (e) => { if (new URL(e.url).origin !== new URL(address).origin) e.preventDefault(); });
	contents.on("will-attach-webview", (e) => { e.preventDefault(); });
	contents.setWindowOpenHandler(({ url }) => {
		if (/^(https?|mailto):/i.test(url)) { if (unseen) console.log(`outside: ${url}`); else void shell.openExternal(url); }
		return { action: "deny" };
	});
	contents.on("context-menu", async (_e, at) => {
		const items: MenuItemConstructorOptions[] = at.isEditable ? [{ role: "cut" }, { role: "copy" }, { role: "paste" }] : at.selectionText.trim() ? [{ role: "copy" }] : [], by = contents.getZoomFactor();
		// Over something said, its own button does it. That is held from now on: what is said may move while the menu is open.
		if (!at.isEditable && await contents.executeJavaScript(`!!(globalThis.over = document.elementFromPoint(${at.x / by}, ${at.y / by})?.closest(".stack > .t, .me")?.querySelector(".copy button"))`)) items.push({ label: t.desktop.copyAll, click: () => { void contents.executeJavaScript("globalThis.over.click()", true); } });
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
	// Run from its sources, it has Electron's own icon in the Dock.
	if (!app.isPackaged) app.dock?.setIcon(path.join(import.meta.dirname, "../../assets/icon.png"));
	Menu.setApplicationMenu(menu());
	// It may put on the clipboard what the person wants copied. It never reads what is there.
	const may = (what: string): boolean => what === "clipboard-sanitized-write";
	session.defaultSession.setPermissionRequestHandler((_c, what, answer) => answer(may(what)));
	session.defaultSession.setPermissionCheckHandler((_c, what) => may(what));
	quiet = unseen ? process.env["OOHKI_UNSEEN"] === "login" : canOpenAtLogin && app.getLoginItemSettings().wasOpenedAtLogin;
	let wrong = "";
	const child = beside = utilityProcess.fork(path.join(import.meta.dirname, "../app/main.ts"), [], { serviceName: "Oohki", stdio: "inherit", execArgv: ["--disable-warning=ExperimentalWarning"] });
	child.on("message", (word: Word) => { if ("at" in word) { address = word.at; if (!quiet) show(); void follow(); } else if ("wrong" in word) wrong = word.wrong; else if ("leave" in word) leave(word.leave); else if ("play" in word) play({ file: word.play }, unseen); else if ("visit" in word) play({ at: word.visit, name: word.name }, unseen, () => { if (beside === child) child.postMessage({ id: word.id, closed: true } satisfies Reply); }); else void stage(word.trial).then((tried): Reply => ({ id: word.id, tried }), (e: unknown): Reply => ({ id: word.id, wrong: e instanceof Error ? e.message : String(e) })).then((r) => { if (beside === child) child.postMessage(r); }); });
	child.once("exit", () => {
		beside = null;
		shut();
		endAll();
		if (!ending) { if (unseen) console.log(`ended: ${wrong}`); else dialog.showErrorBox(t.desktop.ended, wrong || t.desktop.endedMore); }
		ending = true;
		app.quit();
	});
	powerMonitor.on("lock-screen", () => { locked = true; tell(); });
	powerMonitor.on("unlock-screen", () => { locked = false; tell(); });
	// Nothing says when somebody has gone.
	setInterval(() => { if (judged) tell(); }, LOOK_MS);
	// The Mac waits for us when it shuts down, so that what is under way can be put down in order.
	powerMonitor.on("shutdown", ((e?: { preventDefault(): void }) => { e?.preventDefault(); app.quit(); }) as () => void);
}

app.setName("Oohki");
prepare();
fs.mkdirSync(own, { recursive: true, mode: 0o700 });
app.setPath("userData", own);
if (unseen) app.setActivationPolicy?.("accessory");
app.on("activate", () => show());
app.on("second-instance", () => show());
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
