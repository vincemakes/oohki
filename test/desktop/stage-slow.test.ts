// Bots try pages that have much to do, on a computer that has much to do: slow is not stuck.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { until } from "../bot/scripted.ts";
import { app, ask, file, js, looks, own, results, root, tried } from "./trial.ts";

/** Busy for so long by the real clock: the page's own stands still meanwhile. */
const BUSY = "<script>const busy = (ms) => { const at = () => new Event('x').timeStamp, from = at(); while (at() - from < ms); return 'done'; };</script>";
/** The limits, in the program that has the window. */
const limit = (most: { readonly ms?: number; readonly still?: number }): Promise<void> => app.evaluate((_, [at, most]) => { const { MOST } = process.getBuiltinModule("node:module").createRequire(at)(at) as typeof import("../../src/app/stage.ts"); Object.assign(MOST, most); }, [path.join(root, "src/app/stage.ts"), most] as const);

test("a page that is slow, or says nothing for a while, is not taken for one that hangs", async () => {
	const n = results.length, { id } = await ask("hire", { name: "Ann", does: "", colour: "green" }) as { id: string }, hers = path.join(own, "../..", id, "files"); fs.mkdirSync(hers, { recursive: true });
	file("slow.html", `<title>Slow</title>${BUSY}<script>let frames = 0; requestAnimationFrame(function f() { frames++; busy(60); requestAnimationFrame(f); });</script>`); fs.writeFileSync(path.join(hers, "still.html"), `<title>Still</title>${BUSY}`);
	await ask("say", { text: JSON.stringify({ path: "slow.html", do: [{ wait: 5000 }, { js: "frames" }] }) }); await ask("say", { bot: id, text: JSON.stringify({ path: "still.html", do: [{ js: "busy(17000)" }] }) }); await until(() => results.length === n + 2, 45_000);
	const slow = results.find((r) => r.startsWith('"Slow"')), still = results.find((r) => r.startsWith('"Still"')); assert.ok(slow && still, results.slice(n).join("\n")); assert.match(slow, /5\.5 seconds have passed/); assert.ok(Number(js(slow)[0]) >= 290, slow); assert.deepEqual(js(still), ["done"]);
});

test("when its time is over it stops and says how far it came; more pictures than are made are left out", async () => {
	file("long.html", `<title>Long</title><script>let n = 0; setInterval(() => { n++; }, 100);</script>`); await limit({ ms: 2_000 });
	const told = await tried("long.html", [{ js: "1" }, { wait: 9_000 }, { js: "2" }]), [, left] = /in number 2 of 3, with (\d+) ms of it left/.exec(told) ?? []; assert.ok(Number(left) > 4_500 && Number(left) < 5_500, told); assert.deepEqual(js(told), [1]); assert.equal(looks(told).length, 1);
	await limit({ ms: 120_000 }); assert.doesNotMatch(await tried("long.html", [{ wait: 100 }]), /Two minutes/); const many = await tried("long.html", Array.from({ length: 14 }, () => ({ look: true }))), names = looks(many.replace(/\. There are no more than.*/, "")); assert.match(many, /no more than 12/); assert.equal(new Set(names).size, 13); for (const l of names) assert.ok(fs.existsSync(l));
});

test("stopped, it ends there: what the Bot tries next does not wait for it", async () => {
	file("long.html", "<title>Long</title>"); const { id } = await ask("say", { text: JSON.stringify({ path: "long.html", do: [{ wait: 100_000 }] }) }) as { id: number }; await new Promise((r) => setTimeout(r, 2_500)); await ask("stop", { bot: "oohki", line: id });
	file("next.html", "<title>Next</title>"); const from = Date.now(); assert.match(await tried("next.html"), /^"Next"/); assert.ok(Date.now() - from < 12_000);
});

test("one that really never ends is closed, and the next one opens", async () => {
	await limit({ still: 3 }); file("stuck.html", `<title>Stuck</title><script>setTimeout(() => { for (;;); }, 100);</script>`); file("next.html", "<title>Next</title>"); assert.match(await tried("stuck.html"), /The page hangs/); assert.match(await tried("next.html"), /^"Next"/);
});
