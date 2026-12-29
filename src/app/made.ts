// What the Bots have made, as the person would look for it: a game is one thing and not its forty files. And the way from a name to a
// file: whatever is opened lies in the folder it is said to be in, by its real path, whoever asks.
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { How } from "./api.ts";
import type { Site, SiteOf } from "./sites.ts";

/** What can be done with a file here. A page is only opened where there is a window for it. `site`: at this address; done when its window is closed. */
export type Openers = Partial<Readonly<Record<How, (file: string) => void>>> & { readonly site?: (at: string, name: string) => Promise<void> };

const PAGE = /\.html?$/i, DOCUMENT = /\.(md|txt|pdf|csv|tsv|rtf|docx|xlsx|pptx)$/i, PICTURE = /\.(svg|png|jpe?g|gif|webp|heic|mp3|wav|m4a|aac|mp4|mov)$/i;
/** Everything that is not known to be harmless is shown and not opened. An .svg can hold a script, so it is a page. */
const howOf = (file: string): How => PAGE.test(file) || /\.svg$/i.test(file) ? "window" : DOCUMENT.test(file) || PICTURE.test(file) ? "program" : "folder";

const inside = (dir: string, p: string): boolean => p.startsWith(dir + path.sep);
/** Where the finished page of a project is. Beside its sources there is often one that only its builder can read. */
const BUILT = ["dist", "build", "out", ""];
/** The page that a folder is, if it is one. */
function pageOf(dir: string, folder: string): string | undefined {
	for (const b of BUILT) try {
		const real = fs.realpathSync.native(path.join(folder, b, "index.html"));
		if (inside(dir, real) && fs.statSync(real).isFile()) return real;
	} catch { /* not there */ }
	return undefined;
}

export interface Found { /** What is opened. */ readonly full: string; /** From the folder on, as the disk spells it. */ readonly path: string; readonly how: How; readonly site?: Site }
/** What a name leads to in this folder, which is a real one. Undefined: nothing, or something outside. */
export function find(dir: string, given: string, siteOf: SiteOf = () => undefined): Found | undefined {
	for (const name of new Set([given, decoded(given)])) try {
		const asked = path.resolve(dir, /^file:/i.test(name) ? fileURLToPath(name) : name.replace(/^~(?=\/)/, os.homedir())), at = path.join(fs.realpathSync.native(path.dirname(asked)), path.basename(asked));
		const site = siteOf(at);
		if (site && (at === dir || inside(dir, at)) && fs.statSync(at).isDirectory()) return { full: at, path: path.relative(dir, at) || ".", how: "window", site };
		if (!inside(dir, at)) continue;
		const real = fs.realpathSync.native(at), is = fs.statSync(real);
		// A link that leads out is shown as what it is.
		if (!inside(dir, real)) return { full: at, path: path.relative(dir, at), how: "folder" };
		const page = is.isDirectory() ? pageOf(dir, real) : path.basename(real) === "index.html" ? pageOf(dir, path.dirname(real)) : undefined;
		return { full: page ?? real, path: path.relative(dir, real), how: page ? "window" : is.isFile() ? howOf(real) : "folder" };
	} catch { /* there is none */ }
	return undefined;
}
const decoded = (name: string): string => { try { return decodeURIComponent(name); } catch { return name; } };

const TYPES: Readonly<Record<string, string>> = { html: "text/html", htm: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", map: "application/json", webmanifest: "application/manifest+json", txt: "text/plain", md: "text/plain", csv: "text/csv", xml: "text/xml", svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", mp4: "video/mp4", webm: "video/webm", wasm: "application/wasm", pdf: "application/pdf" };
/** What a file is sent as. */
export const typeOf = (file: string): string => { const type = TYPES[path.extname(file).slice(1).toLowerCase()] ?? "application/octet-stream"; return /^text\/|json$|javascript$/.test(type) ? `${type}; charset=utf-8` : type; };
/** A file of a page, by its path in this folder, which is a real one. "folder": a page is in there. What is hidden is not there, also not by a link to it. */
export function fileIn(dir: string, at: string): string | undefined {
	const hidden = (p: string): boolean => p.split("/").some((x) => x.startsWith("."));
	if (hidden(at)) return undefined;
	try {
		const real = fs.realpathSync.native(path.join(dir, at)), is = inside(dir, real) && !hidden(path.relative(dir, real)) ? fs.statSync(real) : undefined;
		return is?.isFile() ? real : is?.isDirectory() && fs.existsSync(path.join(real, "index.html")) ? "folder" : undefined;
	} catch { return undefined; }
}

/** `at`: when it last changed; of a page with a folder of its own, the newest file in that. */
export interface Thing extends Found { readonly title: string; readonly page: boolean; readonly at: number }
/** So many files and folders are looked at. The nearest come first. */
const LOOKED = 40_000;
/** Everything in a folder that somebody would want to open. What belongs to a page is not named beside it, and a picture deep in a
 *  folder mostly belongs to something. */
export async function thingsIn(dir: string, siteOf: SiteOf = () => undefined): Promise<Thing[]> {
	const all: Thing[] = []; let left = LOOKED;
	const list = async (at: string): Promise<fs.Dirent[]> => { const some = await fs.promises.readdir(path.join(dir, at), { withFileTypes: true }).catch(() => []); left -= some.length; return some.filter((e) => !/^\.|^node_modules$/.test(e.name)); };
	const age = async (at: string): Promise<number> => (await fs.promises.stat(path.join(dir, at)).catch(() => undefined))?.mtimeMs ?? 0;
	const newest = async (from: string): Promise<number> => {
		let last = 0;
		for (const rest = [from]; rest.length && left > 0;) { const at = rest.shift()!, some = await list(at); rest.push(...some.filter((e) => e.isDirectory()).map((e) => path.join(at, e.name))); for (const x of await Promise.all(some.filter((e) => e.isFile()).map((e) => age(path.join(at, e.name))))) last = Math.max(last, x); }
		return last;
	};
	for (const rest = [""]; rest.length && left > 0;) {
		const at = rest.shift()!, some = await list(at), site = siteOf(path.join(dir, at)), page = some.some((e) => BUILT.includes(e.name) || e.name === "index.html") ? pageOf(dir, path.join(dir, at)) : undefined;
		// Its pages may be there as files too, and what they call themselves tells which.
		if (site) all.push({ full: site.folder, path: at || ".", how: "window", title: site.title, page: true, at: await newest(at), site });
		else if (at && page) { all.push({ full: page, path: at, how: "window", title: at, page: true, at: await newest(at) }); continue; }
		for (const e of some) {
			const its = path.join(at, e.name), full = path.join(dir, its), isPage = PAGE.test(e.name);
			if (e.isDirectory()) rest.push(its);
			else if (e.isFile() && (isPage ? e.name !== "index.html" || page === full : DOCUMENT.test(e.name) || !at && PICTURE.test(e.name))) all.push({ full, path: its, how: howOf(e.name), title: its, page: isPage, at: await age(its) });
		}
	}
	const sites = all.filter((x) => x.site);
	return all.filter((x) => x.site || !x.page || !sites.some(({ full, title }) => inside(full, x.full) && title === titleOf(x)));
}

const MEANS: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'" };
/** What a page calls itself. Empty: nothing, or it is a pattern that others are made of. */
function saysIts({ page, full, site }: Thing): string {
	const start = Buffer.alloc(4_096);
	let said = "";
	if (site) said = site.title; else if (page) try { const file = fs.openSync(full, "r"); try { said = /<title[^>]*>([^<]*)/i.exec(start.toString("utf8", 0, fs.readSync(file, start, 0, start.length, 0)))?.[1] ?? ""; } finally { fs.closeSync(file); } } catch { /* it has just gone */ }
	return /\{\{|<%|\$\{/.test(said) ? "" : said.replace(/&(amp|lt|gt|quot|#39);/g, (_, x: string) => MEANS[x]!).replace(/\s+/g, " ").trim().slice(0, 80);
}
/** A page by what it calls itself, everything else by its name. */
export const titleOf = (x: Thing): string => saysIts(x) || path.basename(x.path === "." ? x.full : x.path);

const deep = (x: Thing): number => x.path === "." ? 0 : x.path.split(path.sep).length;
/** What the person would open, and beside it the papers, each the newest first. A page that is alone in its file is one of the papers
 *  when it has no name or lies deep: it mostly helps with something. Where pages have the same name, those that lie deeper than
 *  another are copies of it. `most`: so many are named, and the others counted, for to have its name each is opened. */
export function sorted<T extends { readonly thing: Thing }>(all: readonly T[], most: number): { readonly made: readonly (T & { readonly title: string })[]; readonly papers: readonly T[]; readonly left: number } {
	const made: (T & { readonly title: string })[] = [], papers: T[] = [], first = new Map<string, number>(); let left = 0;
	for (const x of [...all].sort((a, b) => b.thing.at - a.thing.at)) {
		const { thing } = x, whole = !!thing.site || path.basename(thing.full) === "index.html";
		if (!thing.page || !whole && deep(thing) > 2) { papers.push(x); continue; }
		if (made.length === most) { left++; continue; }
		const title = saysIts(thing); if (!title && !whole) { papers.push(x); continue; }
		made.push({ ...x, title: title || titleOf(thing) });
		if (title) first.set(title, Math.min(first.get(title) ?? Infinity, deep(thing)));
	}
	return { made: made.filter(({ title, thing }) => deep(thing) <= (first.get(title) ?? Infinity)), papers, left };
}

const WHICH = `ObjC.import("AppKit"); function run([ending]) { const kind = $.NSClassFromString("UTType").typeWithFilenameExtension(ending), app = kind.isNil() ? kind : $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenContentType(kind); return app.isNil() ? "" : ObjC.unwrap(app.path); }`;
/** The program the Mac has for files of this kind. Asked for the kind and not for the file: a file can carry a mark that says who opens
 *  it, and with that a Bot could have a terminal open what it has written. */
export const programFor = (file: string): Promise<string | undefined> => new Promise((done) => execFile("/usr/bin/osascript", ["-l", "JavaScript", "-e", WHICH, path.extname(file).slice(1)], (_, out) => done(out.trim() || undefined)));

const open = (...what: string[]): void => { spawn("/usr/bin/open", what, { stdio: "ignore" }).on("error", () => {}); }, showIt = (file: string): void => open("-R", file);
/** What this computer can do without a window of Oohki's. */
export const openers: Openers = process.platform === "darwin" ? { folder: showIt, program: (file) => void programFor(file).then((app) => app ? open("-a", app, file) : showIt(file)) } : {};
