// The services that models come from: how one is connected, asked, given another key, and taken away.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newHome, until } from "../bot/scripted.ts";
import { talker } from "../harness/stand.ts";
import { app, ended, lastSaid, service, standsFor, type App } from "./page.ts";

const KEY = "sk-good-key-123", say = async (a: App, text: string, bot?: string) => { const p = await a.page(), { id } = await a.ask("say", { text, ...(bot ? { bot } : {}) }), turn = await ended(p, id); p.close(); return turn.reply; };
const settings = (home: string): string => path.join(home, "oohki", "settings.json");

test("one key for many makers: each model is asked in the way its list names, and the service is told which program asks and which conversation it is", async (t) => {
	const s = await service(KEY, (m) => `heard ${lastSaid(m)}`), a = await app(); standsFor(t, "https://api.commandcode.ai/provider", s.at);
	s.says.open = true; s.says.lists = [{ id: "claude-opus-5-6", name: "Claude Opus 5.6", context_length: 1_000_000, supported_endpoints: ["/messages"] }, { id: "kimi-k3", name: "Kimi K3", supported_endpoints: ["/chat/completions", "/responses", "/messages"] }];
	assert.equal((await a.ask("provide", { source: "commandcode", key: "sk-wrong-000" })).error!.code, "auth", "its list is open to anybody, the key is not good for that"); assert.deepEqual(a.oohki.providers, []);
	assert.ok((await a.ask("provide", { source: "commandcode", key: KEY })).ok); assert.deepEqual(a.oohki.providers, [{ source: "commandcode", name: "Command Code", models: [{ id: "claude-opus-5-6", name: "Claude Opus 5.6" }, { id: "kimi-k3", name: "Kimi K3" }] }]); assert.equal(a.oohki.model, null, "none is chosen for the person");
	const asked = () => s.heard.at(-1)!; for (const [model, at] of [["claude-opus-5-6", "/v1/v1/messages"], ["kimi-k3", "/v1/v1/chat/completions"]] as const) {
		assert.ok((await a.ask("connect", { source: "commandcode", model })).ok); assert.equal(await say(a, model), `heard ${model}`); assert.equal(asked().url, at); assert.equal(asked().key, `Bearer ${KEY}`);
		assert.match(String(asked().headers["commandcode-session-id"]), /^[0-9a-f]{32}$/); assert.match(asked().headers["user-agent"]!, /^Oohki\/\d+\.\d+\.\d+$/);
	}
	await a.close(); s.close();
});

test("of a mixed list only what talks is offered, and nothing that is for the service's own program; its prices and sizes hold", async (t) => {
	const s = await service(KEY, () => "ok"), a = await app(), model = (id: string, more: object = {}) => ({ id, name: id.toUpperCase(), type: "chat", limit: { context: 200_000, input: 160_000 }, cost: { text: { input: { price: 1, cache: { read: 0.1 }, overrides: [{ price: 3, cache: { read: 0.3 } }] }, output: { price: 2 } } }, api: { responses: {} }, ...more }); standsFor(t, "https://opencode.ai/inference", s.at);
	s.says.lists = [model("talks"), model("draws", { type: "image" }), model("gift", { cost: { text: { input: { price: 0, cache: { read: 0 } }, output: { price: 0 } } } }), model("claude", { api: { messages: {} } })]; s.says.used = { prompt_tokens: 1_000_000, completion_tokens: 0 };
	const names = () => a.oohki.providers.map((p) => [p.name, p.models.map((m) => m.id)]), money = async () => (await a.page()).state().money; await a.ask("limit", { day: null, month: null });
	assert.ok((await a.ask("provide", { source: "opencode", key: KEY })).ok); assert.deepEqual(names(), [["OpenCode", ["talks", "claude"]]]);
	await a.ask("connect", { source: "opencode", model: "talks" }); await say(a, "one"); assert.equal(s.heard.at(-1)!.url, "/v1/openai/v1/chat/completions"); assert.deepEqual([(await money()).today, (await money()).guessed], [3, []], "the dearest of its prices");
	// On a plan nobody sends a bill for a request, and it is turned away when it does not say which conversation it is.
	assert.ok((await a.ask("provide", { source: "opencode-go", key: KEY })).ok); assert.deepEqual(names()[1], ["OpenCode Go", ["talks", "gift", "claude"]]);
	await a.ask("connect", { source: "opencode-go", model: "claude" }); await say(a, "two"); assert.equal(s.heard.at(-1)!.url, "/v1/go/anthropic/v1/messages"); assert.match(String(s.heard.at(-1)!.headers["x-opencode-session"]), /^[0-9a-f]{32}$/); assert.equal((await money()).today, 3); await a.close(); s.close();
});

test("taken away: its key goes, who ran on it goes on with the default, and what the default runs on stays", async () => {
	const one = await service(KEY, () => "from one"), two = await service("sk-other-key-456", () => "from two"), a = await app(), p = await a.page(), at = { source: "other", address: two.at }, account = `other ${two.at}`;
	await a.ask("connect", { source: "other", address: one.at, key: KEY, model: "small" }); assert.ok((await a.ask("provide", { ...at, key: "sk-other-key-456" })).ok); const { id: bot } = await a.ask("hire", { name: "Mia", does: "", colour: "blue" });
	const listed = two.heard.length; assert.ok((await a.ask("connect", { ...at, bot, model: "large" })).ok); assert.equal(two.heard.length, listed, "what is known is not asked again"); assert.equal(await say(a, "hello", bot), "from two");
	const no = await a.ask("withdraw", { source: "other", address: one.at }); assert.equal(no.error!.code, "in_use"); assert.equal(a.oohki.providers.length, 2);
	assert.ok((await a.ask("withdraw", at)).ok); await until(() => p.events.some((e) => e.type === "bot" && e.bot.id === bot && e.bot.model === null)); assert.equal(await a.keys.get(account), undefined); assert.equal(await say(a, "and now", bot), "from one");
	assert.deepEqual(p.events.findLast((e) => e.type === "providers")!.providers.map((x) => x.address), [one.at]); await a.close();
	const again = await app({ home: a.home, keys: a.keys }); assert.deepEqual((await again.page()).state().providers, [{ source: "other", address: one.at, name: new URL(one.at).host, models: [{ id: "small" }, { id: "large" }] }]); await again.close(); one.close(); two.close();
});

test("asked again, each says what it has now; one that refuses is still there with its models, says why, and takes a new key", async () => {
	const s = await service(KEY, () => "ok"), a = await app(), at = { source: "other", address: s.at }; await a.ask("connect", { ...at, key: KEY, model: "small" }); s.says.lists = [{ id: "small" }, { id: "newest" }];
	await a.ask("models", {}); assert.deepEqual(a.oohki.providers[0]!.models.map((m) => m.id), ["small", "newest"]); await a.keys.set(`other ${s.at}`, "sk-taken-back"); await a.ask("models", {});
	const [bad] = a.oohki.providers; assert.equal(bad!.problem!.code, "auth"); assert.equal(bad!.models.length, 2); assert.equal((await a.ask("provide", { ...at, key: "sk-wrong-too" })).error!.code, "auth"); assert.ok(a.oohki.providers[0]!.problem);
	assert.ok((await a.ask("provide", { ...at, key: KEY })).ok); assert.equal(a.oohki.providers[0]!.problem, undefined); assert.equal(a.oohki.providers.length, 1); await a.close(); s.close();
});

test("what was chosen before services were kept for themselves is connected; an address that has a name now goes by it, with the key it had", async (t) => {
	const s = await service(KEY, () => "ok"), home = newHome(), a = await app({ home }), at = "https://api.commandcode.ai/provider/v1"; standsFor(t, "https://api.commandcode.ai/provider", s.at); await a.ask("hire", { name: "Mia", does: "", colour: "blue" }); await a.close(); await a.keys.set(`other ${at}`, KEY);
	const { providers: _, ...old } = JSON.parse(fs.readFileSync(settings(home), "utf8")); fs.writeFileSync(settings(home), JSON.stringify({ ...old, model: { source: "claude", model: "opus", effort: "high" }, models: { mia: { source: "other", address: at, model: "kimi-k3", window: 9_000, price: [1, 1, 2] } } }));
	const c = talker(), b = await app({ home, keys: a.keys, runners: [c.runner] }); assert.deepEqual(b.oohki.model, { source: "claude", model: "opus", effort: "high" }); assert.deepEqual(b.oohki.who("mia").model, { source: "commandcode", model: "kimi-k3" });
	assert.deepEqual(b.oohki.providers[1], { source: "commandcode", name: "Command Code", models: [{ id: "kimi-k3" }] }); assert.deepEqual(b.oohki.money.guessed, []); assert.equal(await say(b, "hi", "mia"), "ok"); assert.equal(s.heard.at(-1)!.key, `Bearer ${KEY}`); await b.close(); s.close();
});

test("the chief can put a Bot on any model that is connected; of many it is told those that are like what was asked for", async () => {
	const said: string[] = [], wants = ["Kimi K3", "kimi k9"], s = await service(KEY, (m) => { const back = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool"); said.splice(0, said.length, ...back.map((x) => String(x.content))); return lastSaid(m) === "Go." && wants[back.length] ? { tool: "set_model", input: { bot: "Oohki", model: wants[back.length]! } } : "ok"; });
	s.says.lists = [{ id: "small" }, { id: "moon/kimi-k3", name: "Kimi K3" }, { id: "moon/kimi-k2", name: "Kimi K2" }, ...Array.from({ length: 200 }, (_, i) => ({ id: `other-${i}` }))]; const a = await app(); await a.ask("connect", { source: "other", address: s.at, key: KEY, model: "small" }); await say(a, "Go.");
	assert.deepEqual(a.oohki.who("oohki").model, { source: "other", address: s.at, model: "moon/kimi-k3" }); assert.match(said[1]!, /no model "kimi k9" here\. There are, among others: Kimi K3, Kimi K2\. Tell/); await a.close(); s.close();
});
