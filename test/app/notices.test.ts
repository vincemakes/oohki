// When a phone is called, and that nobody in between can read what for.
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { Called, Stands } from "../../src/app/notices.ts";
import { until } from "../bot/scripted.ts";
import { opened, relay, tokenOf } from "../relay.ts";
import { app } from "./page.ts";
import { codeIn, paired, reachable } from "./phone.ts";

const LOCKED = Infinity, MINUTE = 60_000, card = (n: number, bot = "ledger"): Called => ({ id: `card-${n}`, bot, line: n, title: "Ledger", body: `Wants to run a command: ${n}` }), end = (n: number): Called => ({ id: `end ${n}`, bot: "nest", line: n, title: "Nest", body: "It is there." });
/** A paired phone that has said how it can be called, its app closed. */
async function set(t: TestContext) {
	const r = await relay(), clock = { now: Date.UTC(2027, 0, 1) }, a = await reachable({ relay: r.at, now: () => clock.now }); let on = true; const close = async (): Promise<void> => { if (on) { on = false; await a.served.close(); await a.oohki.close(); } }; t.after(async () => { a.door.close(); await close(); r.close(); });
	await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), key = randomBytes(32).toString("base64url"), bell = { token: tokenOf(1), sandbox: true, key };
	const { notices } = a.oohki, know = (waits: readonly Called[], idle: number, ends: readonly Called[] = []): void => notices.know({ waits, ends, idle } satisfies Stands);
	/** All that has come, in the phone's eyes. What goes on is waited for by something that is looked at afterwards. */
	const came = (k = key) => r.pushed.map((p) => ({ ...opened(p, k), name: p.headers["apns-collapse-id"], loud: !!p.aps.sound })), settled = async (n: number) => { await until(() => r.pushed.length >= n); await new Promise((d) => setTimeout(d, 30)); assert.equal(r.pushed.length, n); return came(); };
	return { ...a, close, r, clock, phone, key, bell, notices, know, settled, kept: () => fs.readFileSync(path.join(a.home, "oohki/phones.json"), "utf8"), wants: async () => { const { status } = await phone.ask("notices", bell); assert.equal(status, 200); } };
}

test("what waits is told to the phone once nobody is at the computer, once, and sealed on its way", async (t) => {
	const s = await set(t); await s.wants();
	s.know([card(1)], 500); s.know([card(1)], 2 * MINUTE - 1); await s.settled(0); s.know([card(1)], 2 * MINUTE); const [one] = await s.settled(1);
	assert.deepEqual([one!.kind, one!.bot, one!.line, one!.title, one!.body, one!.count, one!.loud], ["waits", "ledger", 1, "Ledger", "Wants to run a command: 1", 1, true]);
	assert.doesNotMatch(JSON.stringify(s.r.pushed), /Ledger|ledger|card-1|command/); assert.doesNotMatch(JSON.stringify(s.r.pushed), new RegExp(Buffer.from("Ledger").toString("base64url")));
	for (const idle of [3 * MINUTE, 500, LOCKED]) s.know([card(1)], idle); await s.settled(1);
	// Another one beside it, with the screen locked: at once, and the first stays where it is.
	s.know([card(1), card(2)], LOCKED); const [, two] = await s.settled(2); assert.equal(two!.count, 2); assert.notEqual(two!.name, one!.name); assert.ok(two!.n > one!.n);
});

test("what they answered on the computer does not wait on the phone any more: the same notice, silent, and the right number", async (t) => {
	const s = await set(t); await s.wants(); s.know([card(1), card(2)], LOCKED); const both = await s.settled(2); assert.deepEqual(both.map((x) => x.count), [2, 2]);
	s.know([card(2)], 100); const over = (await s.settled(3)).at(-1)!; assert.deepEqual([over.kind, over.id, over.count, over.loud, over.title, over.body], ["over", "card-1", 1, false, "Ledger", "No longer waits for you."]); assert.equal(over.name, both[0]!.name); assert.ok(over.n > both[1]!.n);
	// Answered before it was told: nothing is sent.
	s.know([card(2), card(3)], 100); s.know([card(2)], LOCKED); await s.settled(3);
});

test("an end is told without a sound, if nobody has touched the computer since", async (t) => {
	const s = await set(t); await s.wants();
	s.know([], 300, [end(7)]); s.clock.now += 10_000; s.know([], 400); s.clock.now += 5 * MINUTE; s.know([], 5 * MINUTE); await s.settled(0);
	s.know([], 300, [end(8)]); s.clock.now += 2 * MINUTE; s.know([], 2 * MINUTE + 300); const [one] = await s.settled(1); assert.deepEqual([one!.kind, one!.line, one!.body, one!.count, one!.loud], ["news", 8, "It is there.", 0, false]);
	s.know([], LOCKED, [end(9)]); s.know([], LOCKED); assert.deepEqual((await s.settled(2)).map((x) => x.line), [8, 9]);
});

test("a phone whose app is open hears by itself, and is not told of it once more", async (t) => {
	const s = await set(t); await s.wants(); s.know([card(1)], 100); const live = await s.phone.hears(), state = live.events[0]!; assert.ok(state.type === "state" && typeof state.notices === "number"); await until(() => s.kept().includes("card-1"));
	s.know([card(1)], LOCKED); await s.settled(0); s.know([card(1), card(2)], LOCKED); const [two] = await s.settled(1); assert.equal(two!.id, "card-2", "this one is new there"); assert.ok(two!.n > state.notices);
	s.know([card(2)], LOCKED); await s.settled(1); live.close(); await until(() => !s.kept().includes("card-1")); s.know([card(2)], LOCKED); await s.settled(1);
	s.know([], LOCKED); assert.equal((await s.settled(2)).at(-1)!.kind, "over", "its app is closed again");
});

test("a phone that was paired before only says how it can be called; what it says is seen nowhere, and it can take it back", async (t) => {
	const s = await set(t), page = await s.page(); s.know([card(1)], LOCKED); await s.settled(0);
	for (const bad of [{ token: "nope" }, { token: tokenOf(1), sandbox: true }, { ...s.bell, key: "short" }, { ...s.bell, sandbox: "no" }]) assert.equal((await s.phone.ask("notices", bad)).status, 400);
	assert.equal((await s.ask("notices" as "find", s.bell as never)).status, 404, "the page is no phone"); await s.wants(); await s.wants(); assert.equal(s.r.objects.get("address 203.0.113.7")!.kept.size, 1); s.know([card(1)], LOCKED); await s.settled(0);
	s.know([card(1), card(2)], LOCKED); await s.settled(1); const all = JSON.stringify([s.oohki.phones.page, page.events]); for (const no of [s.key, tokenOf(1), "secret", "bell"]) assert.ok(!all.includes(no), no); page.close();
	const row = [...s.r.objects].find(([name]) => name.startsWith("phone "))![1]; assert.equal((await s.phone.ask("notices", {})).status, 200); await until(() => !row.kept.size); s.know([card(3)], LOCKED); await s.settled(1); assert.ok(!s.kept().includes("bell"));
	// Another token is another phone to the relay; a phone that is removed is none.
	await s.wants(); assert.equal((await s.phone.ask("notices", { ...s.bell, token: tokenOf(2) })).status, 200); await until(() => !row.kept.size); s.know([card(3), card(4)], LOCKED); await s.settled(2); assert.equal(s.r.pushed.at(-1)!.token, tokenOf(2));
	const other = [...s.r.objects].findLast(([name]) => name.startsWith("phone "))![1]; await s.ask("removePhone", { id: s.oohki.phones.page.phones[0]!.id }); await until(() => !other.kept.size); s.know([card(3), card(5)], LOCKED); await s.settled(2);
});

test("a relay that is away loses nothing: a minute later it is tried again, as it stands then", async (t) => {
	const s = await set(t); s.r.of.off = true; await s.wants(); s.know([card(1)], LOCKED); s.know([card(1), card(2)], LOCKED); await s.settled(0); s.r.of.off = false; s.know([card(1), card(2)], LOCKED); await s.settled(0);
	s.clock.now += MINUTE; s.know([card(2), card(3)], LOCKED); const came = await s.settled(2); assert.deepEqual(came.map((x) => x.id).sort(), ["card-2", "card-3"]);
	s.r.of.apple = { status: 500, reason: "x" }; s.know([card(2), card(3), card(4)], LOCKED); await s.settled(3); s.r.of.apple = { status: 200, reason: "" }; s.clock.now += MINUTE; s.know([card(2), card(3), card(4)], LOCKED); assert.equal((await s.settled(4)).at(-1)!.id, "card-4");
});

test("a relay that has forgotten the phone is told of it again; one that says it is another's, or gone, is not asked any more", async (t) => {
	const s = await set(t); await s.wants(); const row = [...s.r.objects].find(([name]) => name.startsWith("phone "))![1]; row.kept.clear(); s.know([card(1)], LOCKED); await until(() => !s.kept().includes('"id": "' + [...s.r.objects.keys()].find((x) => x.startsWith("phone "))!.slice(6)));
	s.clock.now += MINUTE; s.know([card(1)], LOCKED); await s.settled(1); s.r.of.apple = { status: 410, reason: "Unregistered" }; s.know([card(1), card(2)], LOCKED); await until(() => !s.kept().includes("bell")); s.r.of.apple = { status: 200, reason: "" }; s.clock.now += MINUTE; s.know([card(3)], LOCKED); await s.settled(2);
	await s.wants(); s.know([card(3), card(4)], LOCKED); await s.settled(3);
	const now = await fetch(`${s.r.at}/v1/phones`, { method: "POST", headers: { authorization: `Bearer ${"o".repeat(43)}` }, body: JSON.stringify({ token: tokenOf(1), sandbox: true }) }); assert.equal(now.status, 200); s.know([card(5)], LOCKED); await until(() => !s.kept().includes("bell")); await s.settled(3);
});

test("it is looked again before each one, and what was told is known after a restart", async (t) => {
	const s = await set(t); await s.wants(); let go = (): void => {}; s.r.of.before = () => new Promise((r) => { go = r; }); s.know([card(1), card(2)], LOCKED); await until(() => go.length === 0 && s.r.objects.size > 1);
	// The first is on its way when they come back and answer the second.
	await new Promise((d) => setTimeout(d, 50)); s.know([card(1)], 100); s.r.of.before = async () => {}; go(); await s.settled(1); await s.close();
	const b = await app({ home: s.home, relay: s.r.at, now: () => s.clock.now, way: async () => ({ address: s.door.at }) }); t.after(b.close); b.oohki.notices.know({ waits: [card(1)], ends: [], idle: LOCKED }); await s.settled(1); b.oohki.notices.know({ waits: [card(1), card(6)], ends: [], idle: LOCKED }); await s.settled(2);
});

test("without a relay nothing of this is there, and one that is not reached over https is none", async (t) => {
	for (const at of [undefined, "http://relay.example", "https://relay.example/a/path", "file:///x"]) {
		const a = await reachable({ relay: at }); t.after(a.close); await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), live = await phone.hears(); assert.ok(!("notices" in live.events[0]!), at); live.close();
		assert.equal((await phone.ask("notices", { token: tokenOf(1), sandbox: true, key: "k".repeat(43) })).status, 200); a.oohki.notices.know({ waits: [card(1)], ends: [], idle: LOCKED }); assert.equal(a.oohki.phones.bells.length, 0);
	}
});
