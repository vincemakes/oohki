// Bots try the pages they make: one is played with, looked at, and goes on where it was.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { until } from "../bot/scripted.ts";
import { app, ask, file, isRed, js, looks, own, results, sizeOf, tried } from "./trial.ts";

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

test("many Bots try theirs at once: each gets its turn, and nobody's page is taken away while it is at it", async () => {
	const n = results.length, ids: string[] = []; for (const name of ["Ann", "Ben", "Cid", "Dot", "Eve", "Fay"]) ids.push((await ask("hire", { name, does: "", colour: "green" }) as { id: string }).id); for (const id of ids) { fs.mkdirSync(path.join(own, "../..", id, "files"), { recursive: true }); fs.writeFileSync(path.join(own, "../..", id, "files/a.html"), `<title>${id}</title>`); }
	await Promise.all(ids.map((bot) => ask("say", { bot, text: JSON.stringify({ path: "a.html", do: [{ wait: 1500 }] }) }))); await until(() => results.length === n + ids.length, 40_000); assert.deepEqual(results.slice(n).map((r) => /^"(.*?)"/.exec(r)?.[1]).sort(), [...ids].sort());
	assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 5, "four of them, and the person's window");
});
