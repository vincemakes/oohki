// The person opens what a Bot has made, with the real Electron: from the list to a game that can be played. Nobody sees it here.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { _electron, type ElectronApplication, type Page } from "playwright-core";
import { buildPage } from "../../scripts/build.ts";
import { newHome, until } from "../bot/scripted.ts";

const root = path.resolve(import.meta.dirname, "../.."), program = path.join(root, "node_modules/electron/dist", process.platform === "darwin" ? "Electron.app/Contents/MacOS/Electron" : "electron");
const left = new Set<ElectronApplication>(), page = (title: string, rest = ""): string => `<!doctype html><title>${title}</title>${rest}`;
before(() => buildPage(path.join(root, "dist/web")));
after(async () => { await Promise.all([...left].map((app) => app.close())); });

type Set = { app: ElectronApplication; oohki: Page; put: (name: string, text: string | Buffer) => void; own: string; open: (title: string) => Promise<Page>; ask: (what: string, body: object) => Promise<{ ok: boolean }> };
async function set(files: Readonly<Record<string, string | Buffer>>): Promise<Set> {
	const home = newHome(), own = path.join(home, "bots/oohki/files"), put: Set["put"] = (name, text) => { fs.mkdirSync(path.dirname(path.join(own, name)), { recursive: true }); fs.writeFileSync(path.join(own, name), text); }; for (const [name, text] of Object.entries(files)) put(name, text);
	const app = await _electron.launch({ executablePath: program, args: [root, ...(process.env["CI"] ? ["--no-sandbox"] : [])], env: { ...process.env as Record<string, string>, OOHKI_HOME: home, OOHKI_UNSEEN: "1", OOHKI_PORT: "0" }, timeout: 20_000 }); left.add(app); app.on("close", () => left.delete(app));
	const oohki = await app.firstWindow(); oohki.setDefaultTimeout(20_000); await oohki.getByRole("textbox", { name: "Message Oohki" }).waitFor(); await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.setSize(1320, 840); });
	const at = new URL(oohki.url()).origin, token = fs.readFileSync(path.join(home, "page-token"), "utf8").trim();
	return { app, oohki, put, own, ask: async (what, body) => await (await fetch(`${at}/api/${what}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) })).json() as { ok: boolean }, open: async (title) => { const opened = app.waitForEvent("window"); await oohki.getByRole("region", { name: "What was made" }).getByRole("button", { name: title }).click(); const game = await opened; game.setDefaultTimeout(20_000); await game.waitForLoadState(); return game; } };
}
/** Half a second of sound, as a file. */
function beep(): Buffer { const n = 4_000, b = Buffer.alloc(44 + n); b.write("RIFF"); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8_000, 24); b.writeUInt32LE(8_000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(60 * Math.sin(i / 3)); return b; }

test("a click on a game opens it in a window of its own, and it is played with keys, mouse and sound, by the real clock", async () => {
	const { app, oohki, open, put, ask } = await set({ "games/night/index.html": page("Night Kitchen", `<canvas id=c width=600 height=300></canvas><audio src=beep.wav></audio><a href=more>more</a><script type=module src=./js/game.js></script>`), "games/night/js/game.js": `import { step } from "./step.js"; const g = globalThis.g = { x: 0, clicks: [], frames: 0, moves: 0 }; addEventListener("keydown", (e) => { if (e.code === "ArrowRight") g.x += step; }); addEventListener("click", (e) => g.clicks.push([e.clientX, e.clientY])); addEventListener("mousemove", () => { g.moves++; }); requestAnimationFrame(function f() { g.frames++; requestAnimationFrame(f); });`, "games/night/js/step.js": "export const step = 5;", "games/night/beep.wav": beep(), "games/night/more/index.html": page("More", `<script src=more.js></script>`), "games/night/more/more.js": "globalThis.more = 1;" }), game = await open("Night Kitchen");
	const g = (): Promise<{ x: number; clicks: number[][]; frames: number; moves: number }> => game.evaluate(() => (globalThis as unknown as { g: never }).g); await until(async () => (await g())?.frames > 0, 10_000); assert.equal(await game.title(), "Night Kitchen"); assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.getTitle() === "Night Kitchen")), true);
	await game.keyboard.press("ArrowRight"); await game.keyboard.press("ArrowRight"); await game.mouse.click(120, 80); const now = await g(); assert.deepEqual([now.x, now.clicks], [10, [[120, 80]]]); assert.ok(now.moves > 0);
	const [real, its] = await game.evaluate(async () => { const a = [Date.now(), performance.now()] as const; await new Promise((r) => setTimeout(r, 500)); return [Date.now() - a[0], performance.now() - a[1]]; }); assert.ok(real! >= 490 && Math.abs(real! - its!) < 60, `${real} ${its}`);
	assert.ok(await game.evaluate(async () => { const a = document.querySelector("audio")!; await a.play(); await new Promise((r) => { a.onended = r; }); return a.currentTime; }) > 0.4); assert.equal(await app.evaluate(({ webContents }) => webContents.getAllWebContents().some((c) => c.isAudioMuted())), false);
	await game.getByText("more").click(); await until(async () => await game.title() === "More", 10_000); assert.equal(await game.evaluate(() => (globalThis as unknown as { more: number }).more), 1, "a page further in finds what is beside it");
	await game.evaluate(() => { localStorage.setItem("level", "7"); }); put("games/night/index.html", page("Night Kitchen 2")); await ask("open", { path: "games/night" }); await until(async () => await game.title() === "Night Kitchen 2", 10_000); assert.equal(app.windows().length, 2, "asked for again, it is the same window with what is there now");
	await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w.getTitle().startsWith("Night"))!.close(); }); await until(() => app.windows().length === 1, 10_000); const again = app.waitForEvent("window"); await ask("open", { path: "games/night" }); const back = await again; await back.waitForLoadState(); assert.equal(await back.evaluate(() => localStorage.getItem("level")), "7", "a closed game keeps what it has saved");
	assert.equal(await oohki.evaluate(() => localStorage.getItem("level")), null); await app.close();
});

test("a page of a Bot's reaches nothing but the files beside it: not the internet, not this computer, not Oohki, not a link that leads out", async (t) => {
	let asked = 0; const other = http.createServer((_, res) => { asked++; res.end("x"); }); await new Promise<void>((r) => other.listen(0, "127.0.0.1", r)); t.after(() => other.close()); const at = `127.0.0.1:${(other.address() as { port: number }).port}`, out = newHome(); fs.writeFileSync(path.join(out, "secret.txt"), "secret");
	const { app, oohki, open, own } = await set({ "sly/data.json": `{"ok":true}`, "beside.txt": "beside", "sly/index.html": page("Sly", `<img src="http://${at}/img"><iframe src="http://${at}/frame"></iframe>`) }); fs.symlinkSync(path.join(out, "secret.txt"), path.join(own, "sly/link.txt")); const game = await open("Sly"), before = game.url();
	const got = await game.evaluate(async ([at, oohki]) => {
		const get = (u: string): Promise<string> => fetch(u).then((r) => r.ok ? r.text() : `refused ${r.status}`, () => "refused"), all: Record<string, string> = {}; for (const [n, u] of [["own", "data.json"], ["web", `http://${at}/fetch`], ["oohki", oohki], ["link", "link.txt"], ["up", "../beside.txt"], ["enc", "..%2fbeside.txt"], ["file", "file:///etc/hosts"]] as const) all[n] = await get(u!);
		try { new WebSocket(`ws://${at}/`); } catch { /* not even that */ } navigator.sendBeacon(`http://${at}/beacon`); window.open(`http://${at}/open`); window.open("data.json"); all["node"] = `${typeof (globalThis as { require?: unknown }).require} ${typeof (globalThis as { process?: unknown }).process} ${typeof (globalThis as { atLogin?: unknown }).atLogin}`;
		all["place"] = await new Promise((r) => navigator.geolocation.getCurrentPosition(() => r("given"), () => r("refused"))); all["camera"] = await navigator.mediaDevices.getUserMedia({ video: true }).then(() => "given", () => "refused"); all["notes"] = await Notification.requestPermission(); const a = document.createElement("a"); a.href = "data.json"; a.download = "x.json"; a.click(); setTimeout(() => { location.href = `http://${at}/go`; }, 0); return all;
	}, [at, `${new URL(oohki.url()).origin}/`]); assert.equal(got["own"], `{"ok":true}`); for (const k of ["web", "oohki", "link", "up", "enc", "file", "place", "camera"]) assert.match(got[k]!, /^refused/, k); assert.equal(got["node"], "undefined undefined undefined"); assert.equal(got["notes"], "denied");
	await new Promise((r) => setTimeout(r, 500)); assert.equal(asked, 0); assert.equal(game.url(), before); assert.equal(app.windows().length, 2); await app.close();
});

test("a page that does not want to be left, or hangs, is closed all the same, and does not hold Oohki when it quits", async () => {
	const { app, oohki, open } = await set({ "bare.html": "<p>No title</p>", "stay.html": page("Stay", `<script>addEventListener("beforeunload", (e) => { e.preventDefault(); e.returnValue = "no"; });</script>`), "stuck.html": page("Stuck", `<script>setTimeout(() => { for (;;); }, 300);</script>`) }), close = (title: string): Promise<void> => app.evaluate(({ BrowserWindow }, title) => { BrowserWindow.getAllWindows().find((w) => w.getTitle() === title)!.close(); }, title);
	await open("bare.html"); assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.getTitle() === "bare.html")), true, "it is called something"); await close("bare.html"); await until(() => app.windows().length === 1, 5_000);
	assert.equal(await app.evaluate(({ BrowserWindow }, at) => { const { play } = process.getBuiltinModule("node:module").createRequire(at)(at) as typeof import("../../src/desktop/play.ts"); play("/nowhere/index.html", true); return BrowserWindow.getAllWindows().length; }, path.join(root, "src/desktop/play.ts")), 1, "one that has gone in this moment opens nothing, and nothing breaks");
	const stay = await open("Stay"); await stay.mouse.click(50, 50); await close("Stay"); await until(() => app.windows().length === 1, 5_000); await open("Stuck"); await new Promise((r) => setTimeout(r, 500)); await close("Stuck"); await until(() => app.windows().length === 1, 5_000);
	await (await open("Stay")).mouse.click(50, 50); await open("Stuck"); assert.equal(await oohki.getByRole("textbox", { name: "Message Oohki" }).isEnabled(), true); const pid = app.process().pid!; await app.evaluate(({ app: a }) => { setImmediate(() => a.quit()); }); await until(() => { try { process.kill(pid, 0); return false; } catch { return true; } }, 15_000);
});
