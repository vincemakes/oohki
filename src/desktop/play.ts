// Where the person opens a page, a game or a site that a Bot has made: a window of its own, with sound, keys and mouse, in real time.
import path from "node:path";
import { BrowserWindow, type Session } from "electron";
import { addressOf, hold, HOME, keep } from "./held.ts";

/** By the file, or by the address of its server. `kept`: what a game has saved, or who is signed in, stays for as long as Oohki runs, also when its window was closed. */
const windows = new Map<string, BrowserWindow>(), kept = new Map<string, Session>();
/** `file`: by its real path. `at`: where a site begins. Asked for again, it is loaded as it is now. `over`: when it is closed. */
export function play(what: { readonly file: string } | { readonly at: string; readonly name: string }, unseen: boolean, over: () => void = () => {}): void {
	const site = "at" in what ? new URL(what.at) : undefined, key = "at" in what ? site!.origin : what.file;
	let its = kept.get(key);
	// A game may take the mouse and the whole screen. The Escape key gives both back. A file can go in the moment since it was found.
	if (!its) try { its = hold("at" in what ? { server: site!.host } : what, { may: ["pointerLock", "fullscreen"] }); } catch { return over(); }
	const name = "at" in what ? what.name : path.basename(what.file), there = windows.get(key), w = there ?? new BrowserWindow({
		show: false, width: 1100, height: 760, minWidth: 320, minHeight: 320, useContentSize: true, title: "file" in what && name === "index.html" ? path.basename(path.dirname(what.file)) : name, backgroundColor: "#ffffff",
		webPreferences: { session: its, sandbox: true, contextIsolation: true, nodeIntegration: false, safeDialogs: true, spellcheck: false },
	});
	kept.set(key, its);
	if (!there) {
		windows.set(key, w);
		keep(w.webContents, site ? `${site.origin}/` : HOME);
		w.once("closed", () => windows.delete(key));
		// A page can say that it does not want to be left, or hang. It is not asked.
		w.on("close", () => setImmediate(() => { if (!w.isDestroyed()) w.destroy(); }));
	}
	w.once("closed", over);
	void w.loadURL("at" in what ? what.at : addressOf(what.file)).catch(() => {});
	if (unseen) return;
	if (w.isMinimized()) w.restore();
	w.show();
}
/** With Oohki they end too. */
export const endAll = (): void => { for (const w of windows.values()) w.destroy(); };
