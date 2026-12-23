// What is spent: counted for each request, and looked at before the next one.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import type { Adapter, AdapterEvent, StreamOptions } from "@vincemakes/kiso-core";
import { costOf, isPriced, type Price } from "../../src/app/prices.ts";
import { Spending } from "../../src/app/spending.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, connected, ended, lastSaid, service, standsFor } from "./page.ts";

const M = 1_000_000, at = (s: string): number => Date.parse(s), near = (a: number, b: number, why?: string): void => assert.ok(Math.abs(a - b) < 1e-9, `${why ?? ""} ${a} is not ${b}`);
const QUIET = at("2026-12-23T12:00:00Z"), one = { read: M, kept: 0, stored: 0, written: 0 };

test("a price is found by the model's name, however a service writes it, and never by a part of it", () => {
	const read = (model: string): number => costOf(model, undefined, { ...one, read: 1000 }, QUIET) * 1000;
	for (const [model, price] of [["claude-opus-5-6", 4], ["anthropic/claude-opus-5.6", 4], ["claude-haiku-4-5-20251001", 1], ["GPT-6.1-Terra", 1], ["openai/gpt-6.1-terra", 1], ["deepseek-flash", 0.15], ["deepseek/deepseek-v4.1-flash", 0.15], ["deepseek/deepseek-v4.1-flash-ultrafast", 1.2]] as const) { near(read(model), price, model); assert.ok(isPriced(model), model); }
	for (const model of ["gpt-6.1-terra-extra", "my-claude-opus-5-6", "small", "", "constructor", "__proto__"]) { assert.equal(isPriced(model), false, model); near(read(model), 5, `${model}: rather too much than too little`); }
});

test("each kind of token has its own price; long requests and busy hours cost more", () => {
	near(costOf("claude-opus-5-6", undefined, { read: M, kept: M, stored: M, written: M }, QUIET), 4 + 0.2 + 5 + 20);
	near(costOf("gpt-6.1-terra", undefined, { read: 72_000, kept: 200_000, stored: 0, written: 1000 }, QUIET), 0.072 + 0.01 + 0.005); near(costOf("gpt-6.1-terra", undefined, { read: 72_001, kept: 200_000, stored: 0, written: 1000 }, QUIET), 0.144002 + 0.02 + 0.0075);
	near(costOf("claude-haiku-5-5", undefined, { ...one, read: 100_000 }, QUIET), 0.01); near(costOf("claude-haiku-5-5", undefined, { ...one, read: 200_000 }, QUIET), 0.1);
	for (const [when, times] of [["2026-12-23T00:59:59Z", 1], ["2026-12-23T01:00:00Z", 2], ["2026-12-23T04:00:00Z", 1], ["2026-12-23T09:59:59Z", 2], ["2026-12-23T10:00:00Z", 1], ["2026-12-26T02:00:00Z", 1]] as const) near(costOf("deepseek-flash", undefined, one, at(when)), 0.15 * times, when);
	const listed: Price = [2, 1, 3]; near(costOf("deepseek-flash", listed, { read: M, kept: M, stored: 0, written: M }, at("2026-12-23T02:00:00Z")), 6, "what the service itself says goes before what Oohki knows");
});

const usage = (read: number, written: number, kept = 0): AdapterEvent => ({ seq: 0, type: "usage", inputTokens: read, outputTokens: written, cacheRead: kept, cacheWrite: null, known: true }) as AdapterEvent;
const words = (text: string): AdapterEvent => ({ seq: 0, type: "text_delta", text }) as unknown as AdapterEvent;
const asks: StreamOptions = { model: "deepseek-flash", messages: [{ role: "user", content: "x".repeat(4000) }] } as unknown as StreamOptions;
const all = async (a: Adapter): Promise<AdapterEvent[]> => { const got: AdapterEvent[] = []; for await (const e of a.stream(asks)) got.push(e); return got; };
function set(events: () => AsyncIterable<AdapterEvent> | Iterable<AdapterEvent>, { file = path.join(newHome(), "spending.sqlite"), day = 1, month = 10 as number | null, now = QUIET } = {}) {
	const clock = { now }, s = new Spending(file, { now: () => clock.now, timeZone: "UTC", limits: { day, month } }); let asked = 0;
	const of = (bot = "nest", model = "deepseek-flash") => s.before({ bot, model, provider: "openai-compat" }, { async *stream() { asked++; yield* events(); } });
	return { s, of, clock, file, asked: () => asked };
}

test("what each answer took is added up, over Bots, and is still known after a restart", async () => {
	const x = set(() => [words("hi"), usage(M, 0, M / 2)]), a = x.of(), b = x.of("tax"), told: number[] = []; x.s.watch(() => { told.push(x.s.sum.today); });
	assert.equal((await all(a.adapter!)).length, 2); near(x.s.sum.today, 0.075 + 0.0015); await all(b.adapter!); near(x.s.sum.today, 0.153); near(x.s.sum.month, 0.153); assert.equal(told.length, 2); x.s.close();
	const later = set(() => [], { file: x.file }); near(later.s.sum.today, 0.153); later.clock.now = at("2026-12-24T00:00:00Z"); assert.equal(later.s.sum.today, 0); near(later.s.sum.month, 0.153); later.clock.now = at("2027-01-01T00:00:00Z"); assert.equal(later.s.sum.month, 0); later.s.close();
});

test("at the limit the next request is not made, whichever Bot wants it, until there is room again", async () => {
	const x = set(() => [usage(4 * M, 0)]), a = x.of(), b = x.of("tax"); await all(a.adapter!); assert.equal(a.trouble!(), undefined); await all(a.adapter!); near(x.s.sum.today, 1.2); assert.equal(x.asked(), 2);
	for (const who of [a, b]) { await assert.rejects(all(who.adapter!), (e: { retryable?: boolean }) => e.retryable === false); assert.equal(who.trouble!()?.code, "spent_day"); assert.match(who.trouble!()!.message, /\$1\.20.*\$1\.00/); } assert.equal(x.asked(), 2);
	x.s.limits = { day: 2, month: 10 }; await all(a.adapter!); assert.equal(a.trouble!(), undefined); assert.equal(x.asked(), 3); x.s.limits = { day: null, month: 1.5 }; await assert.rejects(all(a.adapter!)); assert.equal(a.trouble!()?.code, "spent_month");
	x.clock.now = at("2026-12-24T12:00:00Z"); await assert.rejects(all(a.adapter!)); x.clock.now = at("2027-01-01T12:00:00Z"); await all(a.adapter!); x.s.limits = { day: null, month: null }; for (let n = 0; n < 9; n++) await all(a.adapter!); x.s.close();
});

test("an answer that was cut off, or came without its use, is guessed and not left out; one that never began costs nothing", async () => {
	const x = set(() => [words("y".repeat(4000)), words("z")]), a = x.of(); await all(a.adapter!); const guessed = x.s.sum.today; assert.ok(guessed > 1000 * 0.15 / M && guessed < 3000 * 0.75 / M, String(guessed));
	for await (const _ of a.adapter!.stream(asks)) break; assert.ok(x.s.sum.today > guessed * 1.1); x.s.close();
	const cut = set(async function* () { yield words("half"); throw new Error("gone"); }), c = cut.of(); await assert.rejects(all(c.adapter!), /gone/); assert.ok(cut.s.sum.today > 0); assert.equal(c.trouble!(), undefined, "not a matter of the limit"); cut.s.close();
	const never = set(async function* () { throw new Error("refused"); }), n = never.of(); await assert.rejects(all(n.adapter!), /refused/); assert.equal(never.s.sum.today, 0); never.s.close();
	const silent = set(() => [words("ok"), { seq: 0, type: "usage", inputTokens: null, outputTokens: null, cacheRead: null, cacheWrite: null, known: false } as unknown as AdapterEvent]); await all(silent.of().adapter!); assert.ok(silent.s.sum.today > 0); silent.s.close();
});

const KEY = "sk-good-key-123";
test("a line that meets the limit is kept, nobody is asked for it, and it goes on by itself when the person allows more", async (t) => {
	const s = await service(KEY, (m) => `about ${lastSaid(m)}`); s.says.lists = [{ id: "deepseek-flash" }]; s.says.used = { prompt_tokens: 8 * M, completion_tokens: 0 }; standsFor(t, "https://api.deepseek.com", s.at);
	let a = await app(); const { home, keys } = a; assert.deepEqual([(await a.page()).state().money.limits, (await a.page()).state().money.today], [{ day: 5, month: 50 }, 0], "there is a limit before anybody has thought of one");
	assert.ok((await a.ask("connect", { source: "deepseek", key: KEY, model: "deepseek-flash" })).ok); assert.ok((await a.ask("limit", { day: 1, month: null })).ok);
	const p = await a.page(), { id } = await a.ask("say", { text: "one" }); await ended(p, id); await until(() => p.events.findLast((e) => e.type === "money")?.money.today! >= 1.2); const { id: other } = await a.ask("hire", { name: "Tax", does: "", colour: "blue" }), before = s.heard.length;
	const two = await a.ask("say", { text: "two" }), three = await a.ask("say", { bot: other, text: "three" }); for (const l of [two, three]) assert.equal((await ended(p, l.id, "failed")).problem!.code, "spent_day"); assert.equal(s.heard.length, before); await a.close();
	a = await app({ home, keys }); const q = await a.page(); assert.deepEqual(q.state().money.limits, { day: 1, month: null }); await ended(q, two.id, "failed"); assert.equal(s.heard.length, before);
	assert.ok((await a.ask("limit", { day: 100, month: null })).ok); await until(() => q.events.findLast((e) => e.type === "money")?.money.limits.day === 100); assert.match((await ended(q, two.id)).reply, /about/); await ended(q, three.id);
	for (const bad of [{ day: 0, month: 1 }, { day: -1, month: 1 }, { day: "5", month: 1 }, { day: 1 }, { day: 1e9, month: 1 }]) assert.equal((await a.ask("limit", bad as never)).status, 400, JSON.stringify(bad)); assert.equal((await a.page()).state().money.limits.day, 100); await a.close(); s.close();
});

test("what runs on the person's own computers costs nothing; of a model without a known price the page is told", async (t) => {
	const free = await connected(() => "ok"), p = await free.page(), { id } = await free.ask("say", { text: "one" }); await ended(p, id); assert.deepEqual([(await free.page()).state().money.today, (await free.page()).state().money.guessed], [0, []]); await free.close();
	const s = await service(null, () => "ok"); s.says.lists = [{ id: "odd" }, { id: "told", pricing: { prompt: "0.000001", completion: "0.000002", input_cache_read: "0.0000005", overrides: [{ prompt: "0.000003" }] } }, { id: "auto", pricing: { prompt: "-1", completion: "-1" } }]; s.says.used = { prompt_tokens: M, completion_tokens: 0 }; standsFor(t, "https://models.example/v1", s.at);
	const a = await app(), say = async (text: string): Promise<void> => { const q = await a.page(), l = await a.ask("say", { text }); await ended(q, l.id); q.close(); }, money = async () => (await a.page()).state().money, use = (model: string) => a.ask("connect", { source: "other", address: "https://models.example/v1", model });
	await a.ask("limit", { day: null, month: null }); await use("odd"); assert.deepEqual((await money()).guessed, ["odd"]); await say("one"); near((await money()).today, 5); await use("told"); assert.deepEqual((await money()).guessed, []); await say("two"); near((await money()).today, 8, "the dearest of the prices it names"); await use("auto"); assert.deepEqual((await money()).guessed, ["auto"]); await a.close(); s.close();
});
