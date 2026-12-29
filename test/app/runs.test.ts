// What a Bot runs on: one model for all, and for any Bot one of its own, which may be the person's own Claude Code or Codex.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { until } from "../bot/scripted.ts";
import { talker, todo } from "../harness/stand.ts";
import { app, connected, ended, lastSaid } from "./page.ts";

const CLAUDE = { source: "claude", model: "default" };

test("one Bot runs on Claude Code, the others on the model of all; it stays so, and can be taken back", async () => {
	const s = talker(), a = await connected((m) => `the model heard: ${lastSaid(m)}`, { runners: [s.runner] }), p = await a.page(), { id: bot } = await a.ask("hire", { name: "Builder", does: "Builds.", colour: "blue" });
	await a.ask("models", {}); const { models, ...claude } = a.oohki.providers[0]!; assert.deepEqual(claude, { source: "claude", name: "Claude Code", program: true });
	assert.deepEqual(models.map((x) => [x.id, x.name, x.efforts!.length]), [["default", "Opus 5.5", 5], ["opus", "Opus 5.5", 5], ["sonnet", "Sonnet 5.5", 5], ["fable", "Fable 5.1", 5], ["claude-haiku-4-5", "Haiku 4.5", 0]]);
	const say = async (text: string, to?: string) => (await ended(p, (await a.ask("say", { ...(to ? { bot: to } : {}), text })).id)).reply; assert.equal(await say("My name is Ada.", bot), "the model heard: My name is Ada.");
	assert.equal((await a.ask("connect", { bot, ...CLAUDE, model: "sonnet" })).ok, true); await until(() => p.events.some((e) => e.type === "bot" && e.bot.model?.model === "sonnet")); assert.equal(a.oohki.model!.source, "other"); assert.equal(await say("Who am I?", bot), "I heard: Who am I?"); assert.equal(await say("And you?"), "the model heard: And you?");
	const [call] = s.calls(); assert.equal(call!.args[call!.args.indexOf("--model") + 1], "sonnet"); assert.match(call!.role!, /You are Builder\./); assert.match(call!.role!, /They: My name is Ada\./, "it begins with what was said to the model"); await a.close();
	const again = await app({ home: a.home, keys: a.keys, runners: [s.runner] }), q = await again.page(); assert.deepEqual(q.state().bots.map((b) => b.model), [null, { source: "claude", model: "sonnet" }]);
	assert.equal((await again.ask("share", { bot })).ok, true); await until(() => q.events.some((e) => e.type === "bot" && e.bot.id === bot && e.bot.model === null)); assert.equal(again.oohki.who(bot).model, null); await again.close();
});

test("another runs on Codex; from one program to the other it is told what was said, and keeps what it knows", async () => {
	const c = talker(), x = talker(undefined, "codex"), a = await app({ runners: [c.runner, x.runner] }), p = await a.page(), say = async (text: string) => (await ended(p, (await a.ask("say", { text })).id)).reply; await a.ask("models", {}); assert.deepEqual(a.oohki.providers.map((o) => [o.name, o.models[0]!.name]), [["Claude Code", "Opus 5.5"], ["Codex", "GPT-6.1-Terra"]]);
	assert.ok((await a.ask("connect", CLAUDE)).ok); assert.equal(await say(`I like tea.\n${todo({ ours: "remember", input: { quote: "I like tea." } }, { says: "Kept." })}`), "Kept."); assert.ok((await a.ask("connect", { source: "codex", model: "gpt-6.1-sol", effort: "high" })).ok); assert.equal(await say("Who am I?"), "I heard: Who am I?"); assert.equal(await say("And now?"), "I heard: And now?");
	const all = x.all("threads"), [turn] = x.all("turns"); assert.deepEqual(all.map((t) => t.method), ["thread/start", "thread/resume"]); assert.match(all[0].developerInstructions, /You: Kept\./); assert.match(all[0].developerInstructions, /I like tea\./); assert.deepEqual([turn.model, turn.effort], ["gpt-6.1-sol", "high"]);
	assert.ok((await a.ask("connect", CLAUDE)).ok); assert.equal(await say("Back?"), "I heard: Back?"); assert.match(c.calls().at(-1)!.role!, /They: And now\?/); assert.ok(c.calls().at(-1)!.args.includes("--session-id"), "a conversation of its own"); await a.close();
});

test("a new Bot that they named a model for has it from its first line; one that is not there is said before they are asked", async () => {
	const s = talker(), hire = (model: string) => ({ tool: "hire_bot", input: { name: "Painter", does: "Draws.", model, effort: "high" } }), a = await connected((m) => { const n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length; return [hire("Opus 9"), hire("Fable 5.1")][n] ?? "ok"; }, { runners: [s.runner] }), p = await a.page(); await a.ask("models", {});
	const { id } = await a.ask("say", { text: "Go." }), card = await until(() => p.turns.get(id)?.steps.find((x) => x.card)); await a.ask("answer", { card: card.card!, yes: true }); const { steps } = await ended(p, id); assert.deepEqual(steps.map((x) => x.state), ["failed", "done"]);
	assert.deepEqual(a.oohki.who("painter").model, { source: "claude", model: "fable", effort: "high" }); await a.close();
});

test("what Claude Code offers is as it says itself: after an update the page has the new versions, and what was chosen by a short name is the newest", async () => {
	const s = talker(), a = await app({ runners: [s.runner] }), p = await a.page(), said = () => p.events.flatMap((e) => e.type === "providers" ? [e.providers[0]!.models.map((x) => x.name)] : []), hard = { supportedEffortLevels: ["low", "high"] };
	await a.ask("models", {}); assert.ok((await a.ask("connect", { ...CLAUDE, model: "opus", effort: "max" })).ok); const before = said().length;
	fs.writeFileSync(s.at("models.json"), JSON.stringify([{ value: "default", resolvedModel: "claude-opus-5-6", displayName: "Default (recommended)", ...hard }, { value: "opus", resolvedModel: "claude-opus-5-6", displayName: "Opus 5.6", ...hard }, { value: 7 }, "x"]));
	await a.ask("models", {}); await until(() => said().length === before + 1); assert.deepEqual(said().at(-1), ["Opus 5.6", "Opus 5.6"]); await a.ask("models", {}); assert.equal(said().length, before + 1, "nothing is said when nothing is new"); assert.equal(a.oohki.model!.model, "opus");
	assert.equal((await a.ask("connect", { ...CLAUDE, model: "sonnet" })).error!.code, "no_model"); assert.equal((await a.ask("connect", { ...CLAUDE, model: "opus", effort: "max" })).error!.code, "no_effort");
	fs.writeFileSync(s.at("models.json"), "[]"); await a.ask("models", {}); assert.deepEqual(a.oohki.providers[0]!.models.map((x) => x.name), ["Opus 5.6", "Opus 5.6"], "it said nothing, so what is known stays"); assert.equal(s.calls().length, 0, "no conversation began for any of this"); await a.close();
});

test("the person says it and the chief puts a Bot on it, itself too; what there is not it is told", async () => {
	const s = talker(), said: string[] = [], calls = [{ bot: "Builder", model: "Claude Fable 5.1", effort: "high" }, { bot: "builder", effort: "max" }, { bot: "Builder", model: "opus 5.6" }, { bot: "Nobody", model: "opus" }, { bot: "Oohki", model: "Sonnet 5.5" }, { bot: "Builder", model: "haiku 4.5", effort: "low" }, { bot: "Builder" }];
	const a = await connected((m) => { const back = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool"); said.splice(0, said.length, ...back.map((x) => String(x.content))); return lastSaid(m) === "Go." && calls[back.length] ? { tool: "set_model", input: calls[back.length]! } : "ok"; }, { runners: [s.runner] }), p = await a.page();
	await a.ask("models", {}); await a.ask("hire", { name: "Builder", does: "Builds.", colour: "blue" }); const { steps } = await ended(p, (await a.ask("say", { text: "Go." })).id); assert.deepEqual(steps.map((x) => x.state), ["done", "done", "failed", "failed", "done", "failed", "failed"]);
	assert.deepEqual(steps.slice(0, 2).map((x) => x.place), ["Builder: Claude Fable 5.1 high", "builder: max"]); assert.match(said[0]!, /^Builder runs on Fable 5\.1, effort high, from its next line on\./); assert.match(said[2]!, /There is no model "opus 5\.6" here\. There are: Opus 5\.5, Sonnet 5\.5, Fable 5\.1, Haiku 4\.5, small, large\./); assert.match(said[5]!, /How hard Haiku 4\.5 thinks cannot be chosen/);
	assert.deepEqual([a.oohki.who("builder").model, a.oohki.who("oohki").model, a.oohki.model!.model], [{ source: "claude", model: "fable", effort: "max" }, { source: "claude", model: "sonnet" }, "small"]); await until(() => p.events.some((e) => e.type === "bot" && e.bot.model?.effort === "max")); await a.close();
});

test("the chief too, and every Bot that has nothing of its own; a line that waited for a model goes on with it", async () => {
	const s = talker(), a = await app({ runners: [s.runner] }), p = await a.page(); await a.ask("web", { on: false }); const { id } = await a.ask("say", { text: `Look.\n${todo({ write: "a.txt" }, { search: "trains" }, { helper: [] }, { run: "get", net: "example.com" }, { tool: "LSP", input: { skill: "x" } }, { says: "Done." })}` }); await until(() => p.turns.get(id)?.state === "failed");
	assert.equal((await a.ask("connect", CLAUDE)).ok, true); const card = await until(() => p.turns.get(id)?.steps.find((x) => x.card)); assert.deepEqual([card.tool, card.place], ["reach", "example.com"]); await a.ask("answer", { card: card.card!, yes: true });
	const done = await ended(p, id); assert.equal(done.reply, "Done."); assert.deepEqual(done.steps.map((x) => [x.tool, x.place]), [["write_file", "a.txt"], ["search_web", "trains"], ["helper", "help"], ["run", undefined], ["reach", "example.com"], ["use_tool", "LSP"]]); assert.ok(!s.calls()[0]!.args.includes("--model")); await a.close();
});

test("how hard it thinks is chosen with the model: for all, for one Bot, and taken back; what the program does not know is not handed to it", async () => {
	const s = talker(), a = await connected(() => "ok", { runners: [s.runner] }), p = await a.page(), { id: bot } = await a.ask("hire", { name: "Builder", does: "", colour: "blue" }), handed = () => { const { args } = s.calls().at(-1)!; return args.includes("--effort") ? args[args.indexOf("--effort") + 1] : undefined; };
	const say = async (to: string) => { await ended(p, (await a.ask("say", { bot: to, text: "Hello" })).id); return handed(); };
	assert.ok((await a.ask("connect", { ...CLAUDE, model: "opus", effort: "high" })).ok); await until(() => p.events.some((e) => e.type === "model" && e.model.effort === "high")); assert.deepEqual([await say("oohki"), await say(bot)], ["high", "high"]);
	assert.ok((await a.ask("connect", { ...CLAUDE, bot, model: "opus", effort: "low" })).ok); assert.deepEqual([await say(bot), await say("oohki")], ["low", "high"], "it holds from the next line on, in the same conversation"); assert.equal(s.calls().at(-1)!.args.includes("--resume"), true);
	assert.ok((await a.ask("connect", { ...CLAUDE, model: "opus" })).ok); assert.deepEqual([await say("oohki"), await say(bot)], [undefined, "low"]);
	for (const effort of ["--dangerously-skip-permissions", "highest"]) assert.equal((await a.ask("connect", { ...CLAUDE, effort })).error!.code, "no_effort"); assert.equal((await a.ask("connect", { source: "other", address: "http://127.0.0.1:9/v1", model: "small", effort: "high" })).error!.code, "no_effort"); await a.close();
	const again = await app({ home: a.home, keys: a.keys, runners: [s.runner] }); assert.deepEqual((await again.page()).state().bots.map((b) => b.model), [null, { source: "claude", model: "opus", effort: "low" }]); await again.close();
});

test("signed out, not there, or not wanted: it is not connected, and it says why", async () => {
	const s = talker(), a = await app({ runners: [s.runner] }); fs.writeFileSync(s.at("signed-out"), ""); const out = await a.ask("connect", CLAUDE); assert.equal(out.error!.code, "signed_out"); assert.equal(a.oohki.model, null); fs.rmSync(s.at("signed-out"));
	assert.equal((await a.ask("connect", { ...CLAUDE, model: "--dangerously-skip-permissions" })).error!.code, "no_model"); assert.equal((await a.ask("connect", { ...CLAUDE, bot: "nobody" })).status, 404); await a.close();
	const none = await app(); assert.deepEqual((await none.page()).state().providers, []); assert.equal((await none.ask("connect", CLAUDE)).error!.code, "no_source"); await none.close();
});

test("the chief is told a program by its name, and a model with it or without", async () => {
	const { meant } = await import("../../src/app/runs.ts"), of = "Codex", at = (model: string, name: string) => ({ runs: { source: "codex", model }, offer: { id: model, name, efforts: ["low", "high"] }, of }), there = [{ runs: { source: "claude", model: "opus" }, offer: { id: "opus", name: "Opus 5.6" }, of: "Claude Code" }, at("default", "GPT-6.1-Terra"), at("gpt-6.1-sol", "GPT-6.1-Sol"), at("gpt-6.1-terra", "GPT-6.1-Terra")];
	for (const [said, model] of [["codex", "default"], ["GPT-6.1 Terra", "gpt-6.1-terra"], ["Codex GPT 6.1 Sol", "gpt-6.1-sol"]]) assert.deepEqual(meant({ model: said!, effort: "high" }, undefined, there), { source: "codex", model, effort: "high" }, said); assert.deepEqual(meant({ model: "Claude Opus 5.6" }, undefined, there), { source: "claude", model: "opus" });
});
