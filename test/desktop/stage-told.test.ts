// Bots try the pages they make: how they use them, what they are told of them, and what a page cannot reach.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { newHome } from "../bot/scripted.ts";
import { app, file, js, looks, own, sizeOf, tried } from "./trial.ts";

test("a phone has fingers, a computer a mouse, and both can type", async () => {
	file("pad.html", `<!doctype html><meta name=viewport content="width=device-width"><title>Pad</title><body style="margin:0;height:100vh;touch-action:none"><input id=i onkeypress="window.sent = event.key" style="position:absolute;left:0;top:0;width:200px;height:40px"><script>window.seen = []; for (const k of ["pointerdown", "pointerup", "click"]) addEventListener(k, (e) => seen.push([k, e.pointerType, Math.round(e.clientX), Math.round(e.clientY)])); window.moved = 0; addEventListener("pointermove", (e) => { if (e.buttons) moved++; });</script>`);
	for (const [phone, type, size] of [[true, "touch", "390 by 844"], [false, "mouse", "1000 by 700"]] as const) {
		const told = await tried("pad.html", [{ click: [100, 300] }, { js: "seen" }, { drag: [50, 300, 250, 500], hold: 300 }, { js: "[moved >= 4, seen.filter((x) => x[0] === 'pointerup').at(-1)]" }, { click: [50, 20] }, { type: "Ada" }, { press: "Enter" }, { js: "[document.querySelector('#i').value + window.sent, innerWidth, matchMedia('(pointer: coarse)').matches]" }], { phone }), [clicked, dragged, typed] = js(told) as [unknown[][], [boolean, unknown[]], unknown[]];
		assert.ok(told.includes(size), told); assert.deepEqual(clicked.slice(0, 2), [["pointerdown", type, 100, 300], ["pointerup", type, 100, 300]]); assert.equal(clicked.at(-1)![0], "click"); assert.equal(dragged[0], true, told); assert.deepEqual(dragged[1]!.slice(1), [type, 250, 500]); assert.deepEqual(typed.slice(0, 2), ["AdaEnter", phone ? 390 : 1000]); assert.deepEqual(sizeOf(looks(told)[0]!), phone ? [390, 844] : [1000, 700]);
	}
});

test("what goes wrong in it is told: errors, files that are missing, a key there is not", async () => {
	file("bad.html", `<title>Bad</title><script src=gone.js></script><script>console.error("no sound", 3); setTimeout(() => { undefinedThing(); }, 200);</script>`); const told = await tried("bad.html"); for (const part of [/no sound 3/, /undefinedThing is not defined/, /Not found: gone\.js/]) assert.match(told, part); assert.match(await tried("bad.html"), /No errors\./, "said once");
	assert.match(await tried("bad.html", [{ press: "Jump" }]), /There is no key "Jump"/); assert.match(await tried("none.html"), /There is no such file/); assert.match(await tried("bad.txt"), /Name the \.html file/); assert.match(await tried("/etc/x.html"), /not in your folder/); assert.match(await tried("bad.html", [{ js: "new Promise(() => {})" }]), /needs time/); assert.match(await tried("bad.html", [{ js: "nope()" }]), /nope is not defined/);
	assert.match(await tried("bad.html", [{ js: "window.was = 1" }, { press: "Jump" }]), /There is no key "Jump"/); assert.deepEqual(js(await tried("bad.html", [{ js: "typeof was" }])), ["undefined"], "said before anything is done");
});

test("a key is called as the Bot or the page calls it, and the page knows which others are held", async () => {
	file("keys.html", `<title>Keys</title><script>window.seen = []; for (const k of ["keydown", "keyup"]) addEventListener(k, (e) => seen.push([k.slice(3), e.key, e.code, (e.shiftKey ? "S" : "") + (e.ctrlKey ? "C" : "") + (e.metaKey ? "M" : "") + (e.altKey ? "A" : "")].join(" ")));</script><input autofocus id=i>`);
	const of = async (press: string): Promise<unknown> => js(await tried("keys.html", [{ js: "seen.length = 0; i.focus(); 0" }, { press }, { js: "seen" }]))[1];
	for (const name of ["p", "KeyP"]) assert.deepEqual(await of(name), ["down p KeyP ", "up p KeyP "]); assert.deepEqual(await of("Digit1"), ["down 1 Digit1 ", "up 1 Digit1 "]); for (const name of ["Shift", "ShiftLeft"]) assert.deepEqual(await of(name), ["down Shift ShiftLeft S", "up Shift ShiftLeft "]);
	assert.deepEqual(await of("Shift+a"), ["down Shift ShiftLeft S", "down A KeyA S", "up A KeyA S", "up Shift ShiftLeft "]); assert.deepEqual(await of("Meta+KeyW"), ["down Meta MetaLeft M", "down w KeyW M", "up w KeyW M", "up Meta MetaLeft "], "and nothing is closed");
	assert.deepEqual(js(await tried("keys.html", [{ js: "i.value" }])), ["pp1A"], "what was held with Meta writes nothing");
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
