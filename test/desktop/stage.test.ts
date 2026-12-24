// Bots try the pages they make, with the real Electron: a model asks for it, and hears what came of it. Nobody sees any of it.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { _electron, type ElectronApplication } from "playwright-core";
import { buildPage } from "../../scripts/build.ts";
import type { Act } from "../../src/app/stage.ts";
import { lastIsResult, lastSaid, service } from "../app/page.ts";
import { newHome, textOf, until } from "../bot/scripted.ts";

const root = path.resolve(import.meta.dirname, "../.."), program = path.join(root, "node_modules/electron/dist", process.platform === "darwin" ? "Electron.app/Contents/MacOS/Electron" : "electron");
let app: ElectronApplication, s: Awaited<ReturnType<typeof service>>, own = "", ask: (what: string, body: object) => Promise<unknown>; const results: string[] = [];
before(async () => {
	await buildPage(path.join(root, "dist/web")); const home = newHome();
	s = await service(null, (m) => { if (!lastIsResult(m)) return { tool: "try_page", input: JSON.parse(lastSaid(m).split("\n")[0]!) as object }; results.push(textOf(m.at(-1)!.content)); return "Tried."; });
	app = await _electron.launch({ executablePath: program, args: [root, ...(process.env["CI"] ? ["--no-sandbox"] : [])], env: { ...process.env as Record<string, string>, OOHKI_HOME: home, OOHKI_UNSEEN: "1", OOHKI_PORT: "0" }, timeout: 20_000 });
	const page = await app.firstWindow(); await page.getByRole("textbox", { name: "Message Oohki" }).waitFor(); const at = new URL(page.url()).origin, token = fs.readFileSync(path.join(home, "page-token"), "utf8").trim();
	ask = async (what, body) => { const r = await fetch(`${at}/api/${what}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }); assert.ok(r.ok, await r.clone().text()); return r.json(); };
	await ask("connect", { source: "other", address: s.at, model: "small" }); own = path.join(home, "bots/oohki/files");
});
after(async () => { await app?.close(); s?.close(); });

const file = (name: string, text: string): void => { fs.mkdirSync(path.dirname(path.join(own, name)), { recursive: true }); fs.writeFileSync(path.join(own, name), text); };
/** What the model hears. */
async function tried(path: string, acts: Act[] = [], more: object = {}): Promise<string> { const n = results.length; await ask("say", { text: JSON.stringify({ path, do: acts, ...more }) }); return until(() => results[n], 40_000); }
const js = (told: string): unknown[] => [...told.matchAll(/^js \d+: (.*)$/gm)].map((m) => JSON.parse(m[1]!));
const looks = (told: string): string[] => /to see it: (.*)$/m.exec(told)![1]!.split(", ");
/** The size of a JPEG, from its head. */
function sizeOf(f: string): [number, number] { const b = fs.readFileSync(f); let i = 2; while (b[i + 1]! < 0xc0 || b[i + 1]! > 0xc2) i += 2 + b.readUInt16BE(i + 2); return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; }

const isRed = (file: string, x: number, y: number): Promise<boolean> => app.evaluate(({ nativeImage }, [file, x, y]) => { const i = nativeImage.createFromPath(file), { width } = i.getSize(), b = i.toBitmap(), at = (y * width + x) * 4; return b[at + 2]! > 200 && b[at + 1]! < 60; }, [file, x, y] as const);

test("a game is played with keys, goes on where it was, and stands still while the Bot thinks", async () => {
	file("game/index.html", `<!doctype html><title>Runner</title><canvas id=c width=600 height=300></canvas><p id=score>Score 0</p><script type=module src=./game.js></script>`);
	file("game/game.js", `const g = globalThis.g = { x: 0, frames: 0, ticks: 0, held: new Set(), at: Date.now() }, c = document.querySelector("#c").getContext("2d"); addEventListener("keydown", (e) => g.held.add(e.code)); addEventListener("keyup", (e) => g.held.delete(e.code)); setInterval(() => { g.ticks++; document.querySelector("#score").textContent = "Score " + g.ticks; }, 100); let last; requestAnimationFrame(function f(t) { const dt = last === undefined ? 0 : t - last; last = t; if (g.held.has("ArrowRight")) g.x += dt * (g.held.has("Space") ? 0.2 : 0.1); g.frames++; c.fillStyle = "#fff"; c.fillRect(0, 0, 600, 300); c.fillStyle = "red"; c.fillRect(g.x, 100, 40, 40); requestAnimationFrame(f); });`);
	const state = { js: "[Math.round(g.x), g.frames, g.ticks, Math.round(performance.now()), Date.now() - g.at]" }, first = await tried("game/index.html", [state, { press: "ArrowRight", hold: 1000 }, state, { look: true }, { press: "ArrowRight+Space", hold: 1000 }, state]);
	assert.match(first, /^"Runner", 1000 by 700\. 2\.5 seconds have passed/); assert.match(first, /No errors\./); assert.deepEqual(js(await tried("game/index.html", [{ js: "[document.visibilityState, document.hasFocus()]" }])), [["visible", true]], "or many a game would rest"); assert.match(first, /What can be read on it: Score 25/); const [a, b, c] = js(first) as number[][]; assert.ok(Math.abs(b![0]! - 100) <= 4 && Math.abs(c![0]! - 300) <= 8, first); assert.ok(b![1]! - a![1]! >= 60 && b![1]! - a![1]! <= 64, first); assert.deepEqual([a![2], b![2]], [5, 15]);
	assert.equal(looks(first).length, 2); for (const l of looks(first)) assert.deepEqual(sizeOf(l), [1000, 700]); for (const [i, [x]] of [b!, c!].entries()) assert.deepEqual(await Promise.all([-4, 4, 36, 44].map((by) => isRed(looks(first)[i]!, 8 + x! + by, 128))), [false, true, true, false], "seen where it was at that moment, and not a little before");
	await new Promise((r) => setTimeout(r, 1_500)); const [d] = js(await tried("game/index.html", [state])) as number[][]; assert.deepEqual(d, c, "nothing went on meanwhile, by any of its clocks");
	const [e] = js(await tried("game/index.html", [state], { anew: true })) as number[][]; assert.equal(e![0], 0); await tried("game/index.html", [{ press: "ArrowRight", hold: 500 }]); await new Promise((r) => setTimeout(r, 20)); file("game/index.html", `<title>Other</title>`); assert.match(await tried("game/index.html"), /^"Other"/, "what was changed is opened anew");
});

test("what only a canvas shows is seen as it is, not as it was", async () => {
	// Nothing else on it changes. Without a graphics card, as in CI, such a picture comes late.
	file("only.html", `<!doctype html><title>Only</title><canvas id=c width=600 height=300></canvas><script>window.x = 0; const c = document.querySelector("#c").getContext("2d"); let last; requestAnimationFrame(function f(t) { if (last !== undefined) x += (t - last) * 0.1; last = t; c.fillStyle = "#fff"; c.fillRect(0, 0, 600, 300); c.fillStyle = "red"; c.fillRect(x, 100, 40, 40); requestAnimationFrame(f); });</script>`);
	const told = await tried("only.html", [{ wait: 400 }, { js: "Math.round(x)" }, { look: true }, { wait: 400 }, { js: "Math.round(x)" }, { look: true }]), seen = await Promise.all((js(told) as number[]).map((x, i) => Promise.all([-4, 4, 36, 44].map((by) => isRed(looks(told)[i]!, 8 + x + by, 128)))));
	assert.deepEqual(seen, [[false, true, true, false], [false, true, true, false]]);
});

test("a phone has fingers, a computer a mouse, and both can type", async () => {
	file("pad.html", `<!doctype html><meta name=viewport content="width=device-width"><title>Pad</title><body style="margin:0;height:100vh;touch-action:none"><input id=i onkeypress="window.sent = event.key" style="position:absolute;left:0;top:0;width:200px;height:40px"><script>window.seen = []; for (const k of ["pointerdown", "pointerup", "click"]) addEventListener(k, (e) => seen.push([k, e.pointerType, Math.round(e.clientX), Math.round(e.clientY)])); window.moved = 0; addEventListener("pointermove", (e) => { if (e.buttons) moved++; });</script>`);
	for (const [phone, type, size] of [[true, "touch", "390 by 844"], [false, "mouse", "1000 by 700"]] as const) {
		const told = await tried("pad.html", [{ click: [100, 300] }, { js: "seen" }, { drag: [50, 300, 250, 500], hold: 300 }, { js: "[moved >= 4, seen.filter((x) => x[0] === 'pointerup').at(-1)]" }, { click: [50, 20] }, { type: "Ada" }, { press: "Enter" }, { js: "[document.querySelector('#i').value + window.sent, innerWidth, matchMedia('(pointer: coarse)').matches]" }], { phone }), [clicked, dragged, typed] = js(told) as [unknown[][], [boolean, unknown[]], unknown[]];
		assert.ok(told.includes(size), told); assert.deepEqual(clicked.slice(0, 2), [["pointerdown", type, 100, 300], ["pointerup", type, 100, 300]]); assert.equal(clicked.at(-1)![0], "click"); assert.equal(dragged[0], true, told); assert.deepEqual(dragged[1]!.slice(1), [type, 250, 500]); assert.deepEqual(typed.slice(0, 2), ["AdaEnter", phone ? 390 : 1000]); assert.deepEqual(sizeOf(looks(told)[0]!), phone ? [390, 844] : [1000, 700]);
	}
});

test("what goes wrong in it is told: errors, files that are missing, a loop without an end, a key there is not", async () => {
	file("bad.html", `<title>Bad</title><script src=gone.js></script><script>console.error("no sound", 3); setTimeout(() => { undefinedThing(); }, 200);</script>`); const told = await tried("bad.html"); for (const part of [/no sound 3/, /undefinedThing is not defined/, /Not found: gone\.js/]) assert.match(told, part); assert.match(await tried("bad.html"), /No errors\./, "said once");
	assert.match(await tried("bad.html", [{ press: "Jump" }]), /There is no key "Jump"/); assert.match(await tried("none.html"), /There is no such file/); assert.match(await tried("bad.txt"), /Name the \.html file/); assert.match(await tried("/etc/x.html"), /not in your folder/); assert.match(await tried("bad.html", [{ wait: 31_000 }]), /At most 30 seconds/); assert.match(await tried("bad.html", [{ js: "new Promise(() => {})" }]), /needs time/); assert.match(await tried("bad.html", [{ js: "nope()" }]), /nope is not defined/);
	file("stuck.html", `<title>Stuck</title><script>setTimeout(() => { for (;;); }, 100);</script>`); assert.match(await tried("stuck.html"), /The page hangs/); assert.match(await tried("bad.html"), /^"Bad"/, "and the next one opens");
});

test("a page reaches nothing but the files beside it: not the internet, not this computer, not Oohki, not a link that leads out", async (t) => {
	let asked = 0; const other = http.createServer((_, res) => { asked++; res.end("x"); }); await new Promise<void>((r) => other.listen(0, "127.0.0.1", r)); t.after(() => other.close()); const at = `127.0.0.1:${(other.address() as { port: number }).port}`, out = newHome(); fs.writeFileSync(path.join(out, "secret.txt"), "secret"); file("sly/data.json", `{"ok":true}`); fs.symlinkSync(path.join(out, "secret.txt"), path.join(own, "sly/link.txt")); file("beside.txt", "beside");
	file("sly/index.html", `<title>Sly</title><img src="http://${at}/img"><script>const got = window.got = {}, get = (n, u) => fetch(u).then((r) => r.ok ? r.text() : "refused " + r.status, () => "refused").then((v) => { got[n] = v; }); get("own", "data.json"); get("web", "http://${at}/fetch"); get("link", "link.txt"); get("up", "../beside.txt"); get("enc", "..%2fbeside.txt"); get("file", "file:///etc/hosts"); try { new WebSocket("ws://${at}/"); } catch {} navigator.sendBeacon("http://${at}/beacon"); window.open("http://${at}/open"); got.node = typeof require + typeof process; try { alert("hi"); } catch {} location.href = "http://${at}/go";</script>`);
	const told = await tried("sly/index.html", [{ wait: 1000 }, { js: "got" }]), [got] = js(told) as [Record<string, string>]; assert.equal(got["own"], `{"ok":true}`); for (const k of ["web", "link", "up", "enc", "file"]) assert.match(got[k]!, /^refused/, k); assert.equal(got["node"], "undefinedundefined"); assert.equal(asked, 0); assert.match(told, /asked the internet for these.*\/img/); assert.match(told, /^"Sly"/);
	assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible())), false, "nobody sees it");
});

test("a site with a server of its own: one signs in, goes from page to page as the same person, and it reaches nothing else", { skip: process.platform === "darwin" ? false : "commands run on a Mac only" }, async (t) => {
	let asked = 0; const other = http.createServer((_, res) => { asked++; res.end("x"); }); await new Promise<void>((r) => other.listen(0, "127.0.0.1", r)); t.after(() => other.close()); const there = `127.0.0.1:${(other.address() as { port: number }).port}`;
	file("shop/server.mjs", `import http from "node:http"; const page = (r, title, body) => { r.setHeader("content-type", "text/html"); r.end("<!doctype html><title>" + title + "</title><body style='margin:0'>" + body); };
http.createServer(async (q, r) => { const who = /who=(\\w+)/.exec(q.headers.cookie ?? "")?.[1]; let body = ""; for await (const c of q) body += c; if (q.url === "/in" && q.method === "POST") { console.log("in", body); r.writeHead(303, { location: "/me", "set-cookie": "who=" + new URLSearchParams(body).get("name") + "; HttpOnly" }).end(); } else if (q.url === "/me") setTimeout(() => page(r, "Me", who ? "Hello " + who : "Nobody"), 300); else if (q.url === "/" || q.url === "/more") page(r, "Shop", "<form method=post action=/in><input name=name style='position:absolute;left:0;top:0;width:200px;height:40px'></form><script>window.got = {}; fetch('http://${there}/').then(() => { got.other = 1; }, () => { got.other = 0; }); fetch('/none').then((x) => { got.none = x.status; });</script>"); else r.writeHead(404).end(); }).listen(process.env.PORT, "127.0.0.1");`);
	const serve = "cd shop && node server.mjs", first = await tried("/", [{ click: [50, 20] }, { type: "Adax" }, { press: "Backspace" }, { js: "got" }, { press: "Enter" }, { js: "[location.pathname, document.body.innerText]" }], { serve });
	assert.deepEqual(js(first), [{ other: 0, none: 404 }, ["/me", "Hello Ada"]], first); assert.match(first, /^"Me" at \/me,/); assert.match(first, /404 for \/none/); assert.match(first, /The server printed:\nin name=Ada/); assert.match(first, new RegExp(`asked the internet for these.*${there}`)); assert.equal(asked, 0);
	assert.match(await tried("/", [{ js: "window.here = 1" }], { serve }), /^"Me" at \/me,/, "it goes on where it was"); assert.deepEqual(js(await tried("/me", [{ js: "window.here" }], { serve })), [1], "by either name"); assert.match(await tried("/more", [], { serve }), /^"Shop" at \/more,/); assert.match(await tried("/me", [], { serve }), /Hello Ada/, "still the same person"); assert.match(await tried("/me", [], { serve, anew: true }), /Nobody/, "begun again, it is somebody new"); file("plain.html", "<title>Plain</title>"); assert.match(await tried("plain.html"), /^"Plain",/, "and files as before");
});

test("many Bots try theirs at once: each gets its turn, and nobody's page is taken away while it is at it", async () => {
	const n = results.length, ids: string[] = []; for (const name of ["Ann", "Ben", "Cid", "Dot", "Eve", "Fay"]) ids.push((await ask("hire", { name, does: "", colour: "green" }) as { id: string }).id); for (const id of ids) { fs.mkdirSync(path.join(own, "../..", id, "files"), { recursive: true }); fs.writeFileSync(path.join(own, "../..", id, "files/a.html"), `<title>${id}</title>`); }
	await Promise.all(ids.map((bot) => ask("say", { bot, text: JSON.stringify({ path: "a.html", do: [{ wait: 1500 }] }) }))); await until(() => results.length === n + ids.length, 40_000); assert.deepEqual(results.slice(n).map((r) => /^"(.*?)"/.exec(r)?.[1]).sort(), [...ids].sort());
	assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 5, "four of them, and the person's window");
});
