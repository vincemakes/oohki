// What a Bot runs on: one model for all, and for any Bot one of its own, which may be the person's own Claude Code.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { until } from "../bot/scripted.ts";
import { talker, todo } from "../harness/stand.ts";
import { app, connected, ended, lastSaid } from "./page.ts";

const CLAUDE = { source: "claude", model: "default" };

test("one Bot runs on Claude Code, the others on the model of all; it stays so, and can be taken back", async () => {
	const s = talker(), a = await connected((m) => `the model heard: ${lastSaid(m)}`, { claude: s.claude }), p = await a.page(), { id: bot } = await a.ask("hire", { name: "Builder", does: "Builds.", colour: "blue" });
	assert.deepEqual(p.state().sources.at(-1), { id: "claude", label: "Claude Code, on your own plan", key: "none", models: ["default", "opus", "sonnet", "haiku", "fable"], efforts: ["low", "medium", "high", "xhigh", "max"] }); assert.deepEqual((await a.ask("models", { source: "claude" })).models, ["default", "opus", "sonnet", "haiku", "fable"]);
	const say = async (text: string, to?: string) => (await ended(p, (await a.ask("say", { ...(to ? { bot: to } : {}), text })).id)).reply; assert.equal(await say("My name is Ada.", bot), "the model heard: My name is Ada.");
	assert.equal((await a.ask("connect", { bot, ...CLAUDE, model: "sonnet" })).ok, true); await until(() => p.events.some((e) => e.type === "bot" && e.bot.model?.model === "sonnet")); assert.equal(a.oohki.model!.source, "other"); assert.equal(await say("Who am I?", bot), "I heard: Who am I?"); assert.equal(await say("And you?"), "the model heard: And you?");
	const [call] = s.calls(); assert.equal(call!.args[call!.args.indexOf("--model") + 1], "sonnet"); assert.match(call!.role!, /You are Builder\./); assert.match(call!.role!, /They: My name is Ada\./, "it begins with what was said to the model"); await a.close();
	const again = await app({ home: a.home, keys: a.keys, claude: s.claude }), q = await again.page(); assert.deepEqual(q.state().bots.map((b) => b.model), [null, { source: "claude", model: "sonnet" }]);
	assert.equal((await again.ask("share", { bot })).ok, true); await until(() => q.events.some((e) => e.type === "bot" && e.bot.id === bot && e.bot.model === null)); assert.equal(again.oohki.who(bot).model, null); await again.close();
});

test("the chief too, and every Bot that has nothing of its own; a line that waited for a model goes on with it", async () => {
	const s = talker(), a = await app({ claude: s.claude }), p = await a.page(), { id } = await a.ask("say", { text: `Look.\n${todo({ write: "a.txt" }, { search: "trains" }, { helper: [] }, { run: "get", net: "example.com" }, { tool: "Skill", input: { skill: "x" } }, { says: "Done." })}` }); await until(() => p.turns.get(id)?.state === "failed");
	assert.equal((await a.ask("connect", CLAUDE)).ok, true); const card = await until(() => p.turns.get(id)?.steps.find((x) => x.card)); assert.deepEqual([card.tool, card.place], ["reach", "example.com"]); await a.ask("answer", { card: card.card!, yes: true });
	const done = await ended(p, id); assert.equal(done.reply, "Done."); assert.deepEqual(done.steps.map((x) => [x.tool, x.place]), [["write_file", "a.txt"], ["search_web", "trains"], ["helper", "help"], ["run", undefined], ["reach", "example.com"], ["use_tool", "Skill"]]); assert.ok(!s.calls()[0]!.args.includes("--model")); await a.close();
});

test("how hard it thinks is chosen with the model: for all, for one Bot, and taken back; what the program does not know is not handed to it", async () => {
	const s = talker(), a = await connected(() => "ok", { claude: s.claude }), p = await a.page(), { id: bot } = await a.ask("hire", { name: "Builder", does: "", colour: "blue" }), handed = () => { const { args } = s.calls().at(-1)!; return args.includes("--effort") ? args[args.indexOf("--effort") + 1] : undefined; };
	const say = async (to: string) => { await ended(p, (await a.ask("say", { bot: to, text: "Hello" })).id); return handed(); };
	assert.ok((await a.ask("connect", { ...CLAUDE, model: "opus", effort: "high" })).ok); await until(() => p.events.some((e) => e.type === "model" && e.model.effort === "high")); assert.deepEqual([await say("oohki"), await say(bot)], ["high", "high"]);
	assert.ok((await a.ask("connect", { ...CLAUDE, bot, model: "opus", effort: "low" })).ok); assert.deepEqual([await say(bot), await say("oohki")], ["low", "high"], "it holds from the next line on, in the same conversation"); assert.equal(s.calls().at(-1)!.args.includes("--resume"), true);
	assert.ok((await a.ask("connect", { ...CLAUDE, model: "opus" })).ok); assert.deepEqual([await say("oohki"), await say(bot)], [undefined, "low"]);
	for (const effort of ["--dangerously-skip-permissions", "highest"]) assert.equal((await a.ask("connect", { ...CLAUDE, effort })).error!.code, "no_effort"); assert.equal((await a.ask("connect", { source: "other", address: "http://127.0.0.1:9/v1", model: "small", effort: "high" })).error!.code, "no_effort"); await a.close();
	const again = await app({ home: a.home, keys: a.keys, claude: s.claude }); assert.deepEqual((await again.page()).state().bots.map((b) => b.model), [null, { source: "claude", model: "opus", effort: "low" }]); await again.close();
});

test("signed out, not there, or not wanted: it is not connected, and it says why", async () => {
	const s = talker(), a = await app({ claude: s.claude }); fs.writeFileSync(s.at("signed-out"), ""); const out = await a.ask("connect", CLAUDE); assert.equal(out.error!.code, "signed_out"); assert.equal(a.oohki.model, null); fs.rmSync(s.at("signed-out"));
	assert.equal((await a.ask("connect", { ...CLAUDE, model: "--dangerously-skip-permissions" })).error!.code, "no_model"); assert.equal((await a.ask("connect", { ...CLAUDE, bot: "nobody" })).status, 404); await a.close();
	const none = await app(); assert.ok(!(await none.page()).state().sources.some((x) => x.id === "claude")); assert.equal((await none.ask("connect", CLAUDE)).error!.code, "no_source"); await none.close();
});
