// From the window to the phone: what comes to wait, and whether somebody is at the computer. The relay and Apple are stand-ins.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { lastIsResult, lastSaid, service } from "../app/page.ts";
import { newHome, until } from "../bot/scripted.ts";
import { opened, relay, tokenOf } from "../relay.ts";
import { asker, open } from "./open.ts";

test("a goal that comes to rest calls once, in its chief's words, and calls the phone when the screen is locked", async (t) => {
	const r = await relay(), home = newHome(), key = Buffer.alloc(32, 7).toString("base64url"), s = await service(null, (m) => lastIsResult(m) ? "Red or blue?" : /game/.test(lastSaid(m)) ? { tool: "begin_goal", input: { title: "Games", what: "A game.", done_when: ["There is one"], team: [{ name: "Builder", does: "builds" }] } } : "Blue it is."); t.after(() => { r.close(); s.close(); });
	fs.writeFileSync(path.join(home, "phones.json"), JSON.stringify({ on: true, phones: [{ id: "one", name: "iPhone", at: 0, seen: 0, digest: "x", bell: { token: tokenOf(1), sandbox: true, key, secret: "s".repeat(43), told: [] } }] }));
	process.env["OOHKI_PUSH_RELAY"] = r.at; const a = await open(home), ask = asker(a), heard = (text: string, times = 1) => until(() => a.said().split(text).length > times, 20_000), came = async (n: number) => { await until(() => r.pushed.length >= n, 20_000); return r.pushed.map((p) => opened(p, key)); };
	await a.app.evaluate(({ powerMonitor }) => { powerMonitor.getSystemIdleTime = () => 0; }); const screen = (is: "lock-screen" | "unlock-screen"): Promise<void> => a.app.evaluate(({ powerMonitor }, is) => { powerMonitor.emit(is); }, is);
	await ask("connect", { source: "other", address: s.at, model: "small" }); await ask("say", { text: "Make a game" }); await heard("waits: 1"); await new Promise((d) => setTimeout(d, 300)); assert.equal(r.pushed.length, 0, "they are there");
	await screen("lock-screen"); const [card] = await came(1); assert.deepEqual([card!.kind, card!.title, card!.count], ["waits", "Oohki", 1]);
	await ask("answer", { card: card!.id, yes: true }); const [, over, rests] = await came(3); assert.deepEqual([over!.kind, over!.id], ["over", card!.id]); assert.deepEqual([rests!.kind, rests!.id, rests!.body, rests!.count], ["waits", "rests 1", "Red or blue?", 1]);
	assert.equal(a.said().split("call: Oohki: Red or blue?").length, 2, "its word and its rest are one call");
	await screen("unlock-screen"); await ask("callOff", { goal: 1 }); await heard("waits: 0"); const last = (await came(4)).at(-1)!; assert.deepEqual([last.kind, last.id, last.count], ["over", "rests 1", 0]); await a.app.close(); assert.equal(r.pushed.length, 4);
});
