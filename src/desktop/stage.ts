// Where a Bot's own page is tried: a window that nobody sees. What a Bot has written is not to be trusted, so the page has no
// internet, no files but those beside it or its own server instead, no dialog, no sound, and nothing of Oohki's. It has a clock of its own, which
// only goes while something is done: a game does not go on while the Bot thinks.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { BrowserWindow, net, protocol, session, type Debugger, type NativeImage, type WebContents } from "electron";
import { holdOf, lookAt, MOST, type Act, type Trial, type Tried } from "../app/stage.ts";

const SCHEME = "oohki-try", HOME = `${SCHEME}://page/`;
/** So many pages are open at once, and tried at once; the one that was not used the longest gives way. */
const PAGES = 4;
/** Closed when it was not used for so long. */
const IDLE = 600_000;
/** What does not answer for so long hangs. */
const PATIENCE = 15_000;
/** A finger that touches so soon after it moved over the page only stops what it set going. That is no tap, on a real phone neither. */
const SETTLES = 700;
const SIZES = { phone: [390, 844], computer: [1000, 700] } as const;

/** Before the app is ready. */
export const prepare = (): void => { protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]); };

/** In every page before anything of its own. `go` lets its time pass, as fast as it does for a person. */
const CLOCK = `(() => {
	const later = window.setTimeout.bind(window), RealDate = Date, began = RealDate.now(); let now = 0, last = 0; const timers = new Map(), frames = new Map();
	const call = (f, ...a) => { try { typeof f === "function" ? f.apply(window, a) : (0, eval)(String(f)); } catch (e) { reportError(e); } };
	const set = (every) => (f, ms, ...a) => { const wait = Math.max(every ? 1 : 0, Number(ms) || 0); timers.set(++last, { at: now + wait, f, a, every: every ? wait : 0 }); return last; }, clear = (id) => { timers.delete(id); };
	window.setTimeout = set(false); window.setInterval = set(true); window.clearTimeout = window.clearInterval = clear;
	window.requestAnimationFrame = (f) => { frames.set(++last, f); return last; }; window.cancelAnimationFrame = (id) => { frames.delete(id); };
	window.requestIdleCallback = (f) => window.setTimeout(() => f({ didTimeout: false, timeRemaining: () => 10 }), 1); window.cancelIdleCallback = clear;
	performance.now = () => now;
	window.Date = class Date extends RealDate { constructor(...a) { if (a.length) super(...a); else super(began + now); } static now() { return Math.round(began + now); } };
	const step = (to) => {
		for (let n = 0; n < 10000; n++) {
			let id, next; for (const [i, t] of timers) if (t.at <= to && (!next || t.at < next.at)) { id = i; next = t; }
			if (!next) break;
			now = Math.max(now, next.at); if (next.every) next.at = now + next.every; else timers.delete(id); call(next.f, ...next.a);
		}
		now = to; const due = [...frames.values()]; frames.clear(); for (const f of due) call(f, now);
	};
	Object.defineProperty(window, "__oohki", { value: Object.freeze({
		go: async (ms) => { const end = now + ms, from = RealDate.now(), start = now; while (now < end) { step(Math.min(end, now + 1000 / 60)); await new Promise((r) => later(r, Math.max(0, now - start - (RealDate.now() - from)))); } return now; },
		value: async (source) => {
			const v = await Promise.race([(0, eval)(source), new Promise((r) => later(r, 2000, "It waits for something that needs time. Let time pass with wait, and look then."))]);
			try { return JSON.stringify(v) ?? "nothing"; } catch { return String(v); }
		},
		drawn: () => new Promise((r) => later(r, 80)),
	}) });
})();`;

const KEYS: Readonly<Record<string, readonly [key: string, code: string, number: number]>> = {
	Space: [" ", "Space", 32], Enter: ["Enter", "Enter", 13], Escape: ["Escape", "Escape", 27], Tab: ["Tab", "Tab", 9], Backspace: ["Backspace", "Backspace", 8], Shift: ["Shift", "ShiftLeft", 16], Control: ["Control", "ControlLeft", 17],
	ArrowLeft: ["ArrowLeft", "ArrowLeft", 37], ArrowUp: ["ArrowUp", "ArrowUp", 38], ArrowRight: ["ArrowRight", "ArrowRight", 39], ArrowDown: ["ArrowDown", "ArrowDown", 40],
};
function keyOf(name: string): readonly [string, string, number] {
	const known = KEYS[name] ?? (/^[a-z0-9]$/i.test(name) ? [name, `${/\d/.test(name) ? "Digit" : "Key"}${name.toUpperCase()}`, name.toUpperCase().charCodeAt(0)] as const : undefined);
	if (!known) throw new Error(`There is no key "${name}". There are letters, digits, ${Object.keys(KEYS).join(", ")}.`);
	return known;
}

let opened = 0;
class Page {
	readonly file: string;
	readonly phone: boolean;
	readonly changed: number;
	/** The address last asked for, and what all of its own begin with. */
	#at: string;
	readonly #home: string;
	used = Date.now();
	/** Somebody is at it. */
	busy = true;
	readonly #window: BrowserWindow;
	readonly #to: Debugger;
	#wrong: string[] = [];
	#missing = new Set<string>();
	#ms = 0;
	/** When a finger last moved over it. */
	#moved = 0;

	constructor(file: string, phone: boolean, at?: string) {
		this.file = file;
		this.phone = phone;
		this.changed = at ? 0 : fs.statSync(file).mtimeMs;
		this.#at = at ?? HOME + encodeURIComponent(path.basename(file));
		this.#home = at ? `${new URL(at).origin}/` : HOME;
		const root = at ? "" : fs.realpathSync(path.dirname(file)), its = session.fromPartition(`try-${process.pid}-${++opened}`, { cache: false }), server = at ? new URL(at).host : undefined;
		if (!server) its.protocol.handle(SCHEME, async (ask) => {
			const wanted = path.join(root, decodeURIComponent(new URL(ask.url).pathname));
			try {
				const real = fs.realpathSync(fs.statSync(wanted).isDirectory() ? path.join(wanted, "index.html") : wanted);
				// A link in the folder may lead out of it.
				if (real.startsWith(root + path.sep)) return await net.fetch(pathToFileURL(real).href, { headers: ask.headers });
			} catch { /* there is none */ }
			this.#note(`Not found: ${path.relative(root, wanted)}`);
			return new Response("", { status: 404 });
		});
		its.webRequest.onBeforeRequest(({ url }, answer) => {
			const inside = /^(oohki-try|data|blob|devtools):/.test(url) || /^(http|ws):/.test(url) && new URL(url).host === server;
			if (!inside && this.#missing.size < 10) this.#missing.add(url.slice(0, 200));
			answer({ cancel: !inside });
		});
		if (server) its.webRequest.onCompleted(({ url, statusCode }) => { if (statusCode >= 400) this.#note(`${statusCode} for ${url.slice(this.#home.length - 1, 200)}`); });
		// What does not go through there finds nobody either.
		void its.setProxy({ proxyRules: "127.0.0.1:9", proxyBypassRules: `<-loopback>${server ? `;${server}` : ""}` });
		its.setPermissionRequestHandler((_c, _what, answer) => answer(false));
		its.setPermissionCheckHandler(() => false);
		its.on("will-download", (e) => e.preventDefault());
		const [width, height] = this.size, w = this.#window = new BrowserWindow({
			show: false, width, height, useContentSize: true, frame: false, skipTaskbar: true, fullscreenable: false,
			// Not offscreen: that breaks down, and all of Oohki with it, when a finger leaves in the middle of a move.
			webPreferences: { session: its, sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true, backgroundThrottling: false, spellcheck: false },
		}), c = w.webContents;
		c.setAudioMuted(true);
		c.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
		c.setWindowOpenHandler(({ url }) => { this.#note(`It wanted to open ${url.slice(0, 200)}`); return { action: "deny" }; });
		c.on("will-navigate", (e) => { if (!e.url.startsWith(this.#home)) { e.preventDefault(); this.#note(`It wanted to go to ${e.url.slice(0, 200)}`); } });
		c.on("render-process-gone", (_, { reason }) => { this.#note(`The page broke down: ${reason}`); });
		this.#to = c.debugger;
	}
	get size(): readonly [number, number] { return SIZES[this.phone ? "phone" : "computer"]; }
	get gone(): boolean { return this.#window.isDestroyed() || this.#window.webContents.isCrashed(); }
	close(): void { if (!this.#window.isDestroyed()) this.#window.destroy(); }
	#note(text: string): void { if (this.#wrong.length < 20 && !this.#wrong.includes(text)) this.#wrong.push(text); }

	#send(what: string, more: object = {}): Promise<any> { return inTime(this.#to.sendCommand(what, more)); }
	/** Of the window, not by the page's own command: that one takes seconds for a window that nobody sees, or never answers. */
	#picture(): Promise<NativeImage> { return inTime(this.#window.webContents.capturePage(undefined, { stayHidden: true })); }
	/** The value of an expression in the page, when it has one. */
	async #run(expression: string): Promise<{ readonly value?: unknown; readonly wrong?: string }> {
		let got: any;
		// It went on to another page meanwhile.
		try { got = await this.#send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }); } catch (e) { if (!/navigated|context/i.test(String(e))) throw e; await this.#there(); return {}; }
		const { result, exceptionDetails: e } = got;
		return e ? { wrong: String(e.exception?.description ?? e.text).split("\n")[0]! } : { value: result.value };
	}
	/** When the page that it goes to is there. */
	async #there(): Promise<void> { for (const until = Date.now() + PATIENCE; !this.gone && this.#window.webContents.isLoadingMainFrame() && Date.now() < until;) await new Promise((r) => setTimeout(r, 20)); }
	/** Its time passes. In parts, so that a long game is not taken for one that hangs. */
	async #go(ms: number): Promise<void> { for (let left = ms; left > 0; left -= 5_000) this.#ms = Number((await this.#run(`__oohki.go(${Math.min(left, 5_000)})`)).value ?? this.#ms); }

	async open(): Promise<void> {
		const [width, height] = this.size;
		// Before there is any page, nobody answers.
		await this.#window.loadURL("about:blank");
		this.#to.attach("1.3");
		this.#to.on("message", (_, what, m) => {
			if (what === "Runtime.exceptionThrown") this.#note(String(m.exceptionDetails.exception?.description ?? m.exceptionDetails.text).split("\n").slice(0, 3).join(" ").replaceAll(HOME, "").slice(0, 400));
			if (what === "Runtime.consoleAPICalled" && (m.type === "error" || m.type === "assert")) this.#note((m.args as { value?: unknown; description?: string }[]).map((a) => String(a.value ?? a.description ?? "")).join(" ").split("\n")[0]!.replaceAll(HOME, "").slice(0, 400));
		});
		await this.#send("Page.enable"); await this.#send("Runtime.enable");
		await this.#send("Page.addScriptToEvaluateOnNewDocument", { source: CLOCK });
		await this.#send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: this.phone });
		if (this.phone) await this.#send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
		await this.to(this.#at);
		// Until it has drawn something, its first touch can take seconds.
		await this.#picture();
	}

	/** To another address of the same server, as the same person. */
	async to(at: string): Promise<void> {
		this.#at = at;
		let late: NodeJS.Timeout | undefined;
		await Promise.race([this.#window.loadURL(at).catch((e: unknown) => { this.#note(String(e)); }), new Promise((r) => { late = setTimeout(r, PATIENCE); })]);
		clearTimeout(late);
		await this.#go(500);
	}
	/** Asked for the last time, or come to by itself. */
	isAt(at: string): boolean { return at === this.#at || at === this.#window.webContents.getURL(); }

	async #do(a: Act): Promise<void> {
		const mouse = (type: string, [x, y]: readonly number[], buttons = 1): Promise<unknown> => this.#send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: type === "mouseMoved" ? 0 : 1 });
		const touch = (type: string, at?: readonly number[]): Promise<unknown> => this.#send("Input.dispatchTouchEvent", { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] });
		const down = async (at: readonly number[]): Promise<void> => { if (this.phone) { await new Promise((r) => setTimeout(r, Math.max(0, this.#moved + SETTLES - Date.now()))); await touch("touchStart", at); } else { await mouse("mouseMoved", at, 0); await mouse("mousePressed", at); } };
		const move = (at: readonly number[]): Promise<unknown> => this.phone ? touch("touchMove", at) : mouse("mouseMoved", at);
		const up = (at: readonly number[]): Promise<unknown> => this.phone ? touch("touchEnd") : mouse("mouseReleased", at, 0);
		if (a.press) {
			const keys = a.press.split("+").map((k) => keyOf(k.trim()));
			// What a key writes makes it more than a key: without it, Enter sends no form.
			for (const [key, code, number] of keys) { const text = key === "Enter" ? "\r" : key.length === 1 ? key : undefined; await this.#send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: number, ...(text ? { text } : {}) }); }
			await this.#go(holdOf(a));
			for (const [key, code, number] of keys.toReversed()) await this.#send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: number });
			await this.#go(20);
		} else if (a.click) { await down(a.click); await this.#go(holdOf(a)); await up(a.click); await this.#go(20); }
		else if (a.drag) {
			const [x, y, toX, toY] = a.drag as [number, number, number, number], steps = Math.max(4, Math.round(holdOf(a) / 16));
			await down([x, y]);
			for (let i = 1; i <= steps; i++) { await move([x + (toX - x) * i / steps, y + (toY - y) * i / steps]); await this.#go(holdOf(a) / steps); }
			await up([toX, toY]); this.#moved = Date.now(); await this.#go(20);
		} else if (a.type) { await this.#send("Input.insertText", { text: a.type }); await this.#go(20); }
		else if (a.wait) await this.#go(a.wait);
	}
	async #look(file: string): Promise<void> {
		await this.#run("__oohki.drawn()");
		const [width, height] = this.size, seen = await this.#picture();
		// A fine screen has more points than the page has.
		fs.writeFileSync(file, seen.resize({ width, height }).toJPEG(80));
	}

	async play(acts: readonly Act[], next: () => string): Promise<Tried> {
		const looks: string[] = [], js: string[] = [];
		for (const a of acts) {
			if (a.js) { const { value, wrong } = await this.#run(`__oohki.value(${JSON.stringify(a.js)})`); js.push((wrong ?? String(value)).slice(0, 1_000)); } else await this.#do(a);
			await this.#there();
			if (a.look) { const f = next(); await this.#look(f); looks.push(f); }
		}
		if (!acts.at(-1)?.look) { const f = next(); await this.#look(f); looks.push(f); }
		const { value } = await this.#run("[document.title, document.body ? document.body.innerText : \"\"]"), [title = "", text = ""] = (value ?? []) as string[];
		const tried: Tried = { title, ...(this.#home === HOME ? {} : { at: this.#window.webContents.getURL().slice(this.#home.length - 1) }), size: this.size, ms: this.#ms, text: text.replace(/\s*\n\s*/g, "\n").trim().slice(0, MOST.text), looks, js, wrong: this.#wrong, missing: [...this.#missing] };
		this.#wrong = []; this.#missing.clear();
		return tried;
	}
}
async function inTime<T>(work: Promise<T>): Promise<T> {
	let late: NodeJS.Timeout | undefined;
	try { return await Promise.race([work, new Promise<never>((_, no) => { late = setTimeout(() => no(new Hangs()), PATIENCE); })]); } finally { clearTimeout(late); }
}
class Hangs extends Error { constructor() { super("The page hangs: something in it never ends. It was closed."); } }

/** Whether this belongs to a page that is tried. */
export const isTried = (c: WebContents): boolean => c.session !== session.defaultSession;

const pages = new Map<string, Page>(), queues = new Map<string, Promise<unknown>>();
let pictures = 0;
/** Closes those that nobody has used for a while, or all of them. */
export function clear(idle = 0): void { for (const [bot, p] of pages) if (!idle || !p.busy && Date.now() - p.used >= idle || p.gone) { p.close(); pages.delete(bot); } }
setInterval(() => clear(IDLE), 60_000).unref();

/** Those whose turn has not come. */
const next: (() => void)[] = [];
let going = 0;
/** One after another for each Bot, and no more at once than pages are open: then none is taken away from whoever is at it. */
export function stage(trial: Trial): Promise<Tried> {
	const mine = (queues.get(trial.bot) ?? Promise.resolve()).catch(() => {}).then(async () => {
		if (going >= PAGES) await new Promise<void>((r) => next.push(r)); else going++;
		try { return await tried(trial); } finally { const n = next.shift(); if (n) n(); else going--; }
	});
	queues.set(trial.bot, mine);
	return mine;
}
async function tried({ bot, file, at, phone, anew, acts, looks }: Trial): Promise<Tried> {
	if (!at && !fs.existsSync(file)) throw new Error("There is no such file.");
	clear(IDLE);
	let page = pages.get(bot);
	try {
		if (!page || anew || page.file !== file || page.phone !== phone || !at && page.changed !== fs.statSync(file).mtimeMs) {
			page?.close();
			pages.delete(bot);
			if (pages.size >= PAGES) { const [oldest, p] = [...pages].filter(([, x]) => !x.busy).sort(([, a], [, b]) => a.used - b.used)[0]!; p.close(); pages.delete(oldest); }
			pages.set(bot, page = new Page(file, phone, at));
			await page.open();
		} else if (at && !page.isAt(at)) await page.to(at);
		page.used = Date.now();
		page.busy = true;
		fs.mkdirSync(looks, { recursive: true });
		return await page.play(acts, () => lookAt(looks, pictures++));
	} catch (e) {
		// What hangs would hang the next time as well.
		if (e instanceof Hangs || page?.gone) { page?.close(); pages.delete(bot); }
		throw page?.gone && !(e instanceof Hangs) ? new Error("The page broke down. It was closed.") : e;
	} finally { if (page) { page.busy = false; page.used = Date.now(); } }
}
