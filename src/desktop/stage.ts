// Where a Bot's own page is tried: a window that nobody sees, with no dialog and no sound. It has a clock of its own, which
// only goes while something is done: a game does not go on while the Bot thinks.
import fs from "node:fs";
import { BrowserWindow, type Debugger, type NativeImage } from "electron";
import { holdOf, inTime, lookAt, MOST, type Act, type Trial, type Tried } from "../app/stage.ts";
import { addressOf, hold, HOME, keep } from "./held.ts";

/** So many pages are open at once, and tried at once; the one that was not used the longest gives way. */
const PAGES = 4;
/** Closed when it was not used for so long. */
const IDLE = 600_000;
/** A page that still loads something after so many seconds is taken as it is. */
const LOADS = 15;
/** Its time passes in parts of so many milliseconds, by the clock on the wall. */
const PART = 4_000;
/** A finger that touches so soon after it moved over the page only stops what it set going. That is no tap, on a real phone neither. */
const SETTLES = 700;
const SIZES = { phone: [390, 844], computer: [1000, 700] } as const;

/** In every page before anything of its own. `go` lets its time pass, as fast as it does for a person. */
const CLOCK = `(() => {
	const later = window.setTimeout.bind(window), frame = window.requestAnimationFrame.bind(window), RealDate = Date, began = RealDate.now(); let now = 0, last = 0; const timers = new Map(), frames = new Map();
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
		go: async (ms) => { const end = now + ms, from = RealDate.now(), start = now; while (now < end && RealDate.now() - from < ${PART}) { step(Math.min(end, now + 1000 / 60)); await new Promise((r) => later(r, Math.max(0, now - start - (RealDate.now() - from)))); } return [now, now - start]; },
		value: async (source) => {
			const v = await Promise.race([(0, eval)(source), new Promise((r) => later(r, 2000, "It waits for something that needs time. Let time pass with wait, and look then."))]);
			try { return JSON.stringify(v) ?? "nothing"; } catch { return String(v); }
		},
		// By the browser's own frames, not by a time: without a graphics card what is drawn is seen a third of a second later.
		drawn: () => Promise.race([new Promise((r) => frame(() => frame(() => frame(r)))), new Promise((r) => later(r, 2000))]).then(() => 0),
	}) });
})();`;

const KEYS: Readonly<Record<string, readonly [key: string, code: string, number: number]>> = {
	Space: [" ", "Space", 32], Enter: ["Enter", "Enter", 13], Escape: ["Escape", "Escape", 27], Tab: ["Tab", "Tab", 9], Backspace: ["Backspace", "Backspace", 8], Shift: ["Shift", "ShiftLeft", 16], Control: ["Control", "ControlLeft", 17],
	Alt: ["Alt", "AltLeft", 18], Meta: ["Meta", "MetaLeft", 91],
	ArrowLeft: ["ArrowLeft", "ArrowLeft", 37], ArrowUp: ["ArrowUp", "ArrowUp", 38], ArrowRight: ["ArrowRight", "ArrowRight", 39], ArrowDown: ["ArrowDown", "ArrowDown", 40],
};
function keyOf(given: string): readonly [string, string, number] {
	// As the page calls them: KeyP, Digit1, ShiftLeft.
	const name = given.replace(/^Key([A-Z])$/, (_, c: string) => c.toLowerCase()).replace(/^Digit(?=\d$)/, "").replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, "$1");
	const known = KEYS[name] ?? (/^[a-z0-9]$/i.test(name) ? [name, `${/\d/.test(name) ? "Digit" : "Key"}${name.toUpperCase()}`, name.toUpperCase().charCodeAt(0)] as const : undefined);
	if (!known) throw new Error(`There is no key "${given}". There are letters, digits, ${Object.keys(KEYS).join(", ")}.`);
	return known;
}
/** As the page is told which of them are held. */
const HELD: Readonly<Record<string, number>> = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
const heldOf = (keys: readonly (readonly [string, string, number])[]): number => keys.reduce((all, [key]) => all + (HELD[key] ?? 0), 0);
const keysOf = (press: string): (readonly [string, string, number])[] => press.split("+").map((k) => keyOf(k.trim()));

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
	/** So much of its two minutes is left, and so much of what is being done had no place in them. */
	#left = MOST.ms;
	#short = 0;
	/** When a finger last moved over it. */
	#moved = 0;

	constructor(file: string, phone: boolean, at?: string) {
		this.file = file;
		this.phone = phone;
		this.changed = at ? 0 : fs.statSync(file).mtimeMs;
		this.#at = at ?? addressOf(file);
		this.#home = at ? `${new URL(at).origin}/` : HOME;
		const its = hold(at ? { server: new URL(at).host } : { file }, { lacks: (what) => this.#note(`Not found: ${what}`), refused: (url) => { if (this.#missing.size < 10) this.#missing.add(url.slice(0, 200)); } });
		if (at) its.webRequest.onCompleted(({ url, statusCode }) => { if (statusCode >= 400) this.#note(`${statusCode} for ${url.slice(this.#home.length - 1, 200)}`); });
		const [width, height] = this.size, w = this.#window = new BrowserWindow({
			show: false, width, height, useContentSize: true, frame: false, skipTaskbar: true, fullscreenable: false,
			// Not offscreen: that breaks down, and all of Oohki with it, when a finger leaves in the middle of a move.
			webPreferences: { session: its, sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true, backgroundThrottling: false, spellcheck: false },
		}), c = w.webContents;
		c.setAudioMuted(true);
		keep(c, this.#home, (to, url) => this.#note(`It wanted to ${to} ${url.slice(0, 200)}`));
		c.on("render-process-gone", (_, { reason }) => { this.#note(`The page broke down: ${reason}`); });
		this.#to = c.debugger;
	}
	get size(): readonly [number, number] { return SIZES[this.phone ? "phone" : "computer"]; }
	get gone(): boolean { return this.#window.isDestroyed() || this.#window.webContents.isCrashed(); }
	close(): void { if (!this.#window.isDestroyed()) this.#window.destroy(); }
	/** What it is in the middle of ends here, as if its time were over. */
	leave(): void { this.#left = 0; }
	#note(text: string): void { if (this.#wrong.length < 20 && !this.#wrong.includes(text)) this.#wrong.push(text); }

	#send(what: string, more: object = {}): Promise<any> { return inTime(this.#to.sendCommand(what, more), MOST.still, () => new Hangs()); }
	/** Of the window, not by the page's own command: that one takes seconds for a window that nobody sees, or never answers. */
	#picture(): Promise<NativeImage> { return inTime(this.#window.webContents.capturePage(undefined, { stayHidden: true }), MOST.still, () => new Hangs()); }
	/** The value of an expression in the page, when it has one. */
	async #run(expression: string): Promise<{ readonly value?: unknown; readonly wrong?: string }> {
		let got: any;
		// It went on to another page meanwhile.
		try { got = await this.#send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true }); } catch (e) { if (!/navigated|context/i.test(String(e))) throw e; await this.#there(); return {}; }
		const { result, exceptionDetails: e } = got;
		return e ? { wrong: String(e.exception?.description ?? e.text).split("\n")[0]! } : { value: result.value };
	}
	/** When the page that it goes to is there. */
	async #there(): Promise<void> { for (let n = 0; !this.gone && this.#window.webContents.isLoadingMainFrame() && n < LOADS * 50; n++) await new Promise((r) => setTimeout(r, 20)); }
	/** Its time passes. In parts, so that one that is long or slow is not taken for one that hangs. */
	async #go(ms: number): Promise<void> {
		for (let rest = ms; rest > .01;) {
			if (this.#left <= 0) { this.#short += rest; return; }
			const from = Date.now(), { value } = await this.#run(`__oohki.go(${rest})`), took = Date.now() - from;
			// What the computer slept is not counted.
			this.#left -= Math.min(took, 2 * PART);
			// A page that went on to another one meanwhile did not say how much had passed.
			if (Array.isArray(value)) { this.#ms = Number(value[0]); rest -= Number(value[1]); } else rest -= Math.max(took, 1);
		}
	}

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
		this.#at = at; this.#left = MOST.ms;
		await inTime(this.#window.loadURL(at).catch((e: unknown) => { this.#note(String(e)); }), LOADS, () => new Hangs()).catch(() => {});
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
			const keys = keysOf(a.press), key = (type: string, i: number, held: number, text?: string): Promise<unknown> => { const [key, code, number] = keys[i]!; return this.#send("Input.dispatchKeyEvent", { type, key: held & 8 && key.length === 1 ? key.toUpperCase() : key, code, windowsVirtualKeyCode: number, modifiers: held, ...(text ? { text } : {}) }); };
			for (const [i, [name]] of keys.entries()) {
				// What a key writes makes it more than a key: without it, Enter sends no form. Held with Control or Meta it writes nothing.
				const held = heldOf(keys.slice(0, i + 1)), text = held & 6 ? undefined : name === "Enter" ? "\r" : name.length === 1 ? held & 8 ? name.toUpperCase() : name : undefined;
				await key(text ? "keyDown" : "rawKeyDown", i, held, text);
			}
			await this.#go(holdOf(a));
			for (const i of [...keys.keys()].toReversed()) await key("keyUp", i, heldOf(keys.slice(0, i)));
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
		const looks: string[] = [], js: string[] = [], look = async (): Promise<void> => { const f = next(); await this.#look(f); looks.push(f); }; let until: Tried["until"], seen = false;
		// Said before anything is done: otherwise all of it would be for nothing.
		for (const a of acts) if (a.press) keysOf(a.press);
		this.#left = MOST.ms; this.#short = 0;
		for (const [i, a] of acts.entries()) {
			if (a.js) { const { value, wrong } = await this.#run(`__oohki.value(${JSON.stringify(a.js)})`); js.push((wrong ?? String(value)).slice(0, 1_000)); } else await this.#do(a);
			await this.#there();
			if (seen = !!a.look && looks.length < MOST.looks) await look();
			if (this.#left <= 0 && (this.#short || i < acts.length - 1)) { until = { act: i + 1, left: Math.round(this.#short) }; break; }
		}
		if (!seen) await look();
		const { value } = await this.#run("[document.title, document.body ? document.body.innerText : \"\"]"), [title = "", text = ""] = (value ?? []) as string[];
		const tried: Tried = { title, ...(this.#home === HOME ? {} : { at: this.#window.webContents.getURL().slice(this.#home.length - 1) }), size: this.size, ms: this.#ms, ...(until ? { until } : {}), text: text.replace(/\s*\n\s*/g, "\n").trim().slice(0, MOST.text), looks, js, wrong: this.#wrong, missing: [...this.#missing] };
		this.#wrong = []; this.#missing.clear();
		return tried;
	}
}
class Hangs extends Error { constructor() { super("The page hangs: something in it never ends. It was closed."); } }

const pages = new Map<string, Page>(), queues = new Map<string, Promise<unknown>>();
/** How many each Bot has had made: their names go round, and none of one call may take the place of another. */
const pictures = new Map<string, number>();
/** Closes those that nobody has used for a while, or all of them. */
export function clear(idle = 0): void { for (const [bot, p] of pages) if (!idle || !p.busy && Date.now() - p.used >= idle || p.gone) { p.close(); pages.delete(bot); } }
/** The Bot was stopped: whoever comes next does not wait for what nobody wants any more. */
export function leave(bot: string): void { pages.get(bot)?.leave(); }
/** Oohki ends. Who still waits for a turn opens nothing any more: a window that comes now would keep the program from ending. */
let ends = false;
export function shut(): void { ends = true; clear(); }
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
	if (ends) throw new Error("Oohki ends.");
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
		return await page.play(acts, () => { const n = pictures.get(bot) ?? 0; pictures.set(bot, n + 1); return lookAt(looks, n); });
	} catch (e) {
		// What hangs would hang the next time as well.
		if (e instanceof Hangs || page?.gone) { page?.close(); pages.delete(bot); }
		throw page?.gone && !(e instanceof Hangs) ? new Error("The page broke down. It was closed.") : e;
	} finally { if (page) { page.busy = false; page.used = Date.now(); } }
}
