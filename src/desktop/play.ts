// Where the person opens a page or a game that a Bot has made: a window of its own, with sound, keys and mouse, in real time.
import path from "node:path";
import { BrowserWindow, type Session } from "electron";
import { addressOf, hold, HOME, keep } from "./held.ts";

/** `kept`: what a game has saved stays for as long as Oohki runs, also when its window was closed. */
const windows = new Map<string, BrowserWindow>(), kept = new Map<string, Session>();
/** `file`: by its real path. Asked for again, it is loaded as it is now. */
export function play(file: string, unseen: boolean): void {
	let its = kept.get(file);
	// A game may take the mouse and the whole screen. The Escape key gives both back. A file can go in the moment since it was found.
	if (!its) try { its = hold({ file }, { may: ["pointerLock", "fullscreen"] }); } catch { return; }
	const name = path.basename(file), there = windows.get(file), w = there ?? new BrowserWindow({
		show: false, width: 1100, height: 760, minWidth: 320, minHeight: 320, useContentSize: true, title: name === "index.html" ? path.basename(path.dirname(file)) : name, backgroundColor: "#ffffff",
		webPreferences: { session: its, sandbox: true, contextIsolation: true, nodeIntegration: false, safeDialogs: true, spellcheck: false },
	});
	kept.set(file, its);
	if (!there) {
		windows.set(file, w);
		keep(w.webContents, HOME);
		w.once("closed", () => windows.delete(file));
		// A page can say that it does not want to be left, or hang. It is not asked.
		w.on("close", () => setImmediate(() => { if (!w.isDestroyed()) w.destroy(); }));
	}
	void w.loadURL(addressOf(file)).catch(() => {});
	if (unseen) return;
	if (w.isMinimized()) w.restore();
	w.show();
}
/** With Oohki they end too. */
export const endAll = (): void => { for (const w of windows.values()) w.destroy(); };
