// A Bot on Claude Code or Codex works for a goal that has a time: at the plan's limit, at a card and at a site it goes on without the person.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { until } from "../bot/scripted.ts";
import { brain, type Brain } from "./brain.ts";

const line = (...steps: object[]): string => `do: ${JSON.stringify(steps)}`, HOUR = 3_600_000;
const goal = (more: object, ...then: object[]): string => line({ ours: "begin_goal", input: { title: "Games", what: "A site.", done_when: ["There is a page"], team: [{ name: "Builder", does: "builds" }], ...more } }, ...then, { says: "Begun." });
const give = (...steps: object[]): object => ({ ours: "give_task", input: { to: "Builder", title: "Page", task: line(...steps) } });
const team = { chief: "nest", does: () => "" }, first = (b: Brain) => b.bots.list().some((x) => x.id === "builder") ? b.bots.turns("builder")[0] : undefined;

for (const by of ["claude", "codex"] as const) test(`at the plan's limit it goes on when the program says there is more; the person's own line waits for them (${by})`, async () => {
	const resets = Math.floor(Date.now() / 1000) + 5 * 3600, b = brain({ by, team, yes: (s) => s.tool === "begin_goal" });
	const own = await b.say(line({ limit: "You've hit your limit", resets })); assert.deepEqual([own.problem!.code, own.problem!.again], ["limit", undefined]); b.bots.retry("nest"); await b.bots.quiet(); fs.rmSync(b.stand.at("limited"));
	b.bots.say("nest", goal({ hours: 72 }, give({ limit: "You've hit your limit", resets }, { says: "Made." }))); await until(() => first(b)?.state === "failed", 20_000); const t = first(b)!;
	assert.deepEqual([t.problem!.code, t.problem!.again], ["limit", resets * 1000 + 60_000]); await b.close();
});

test("sites that were agreed to with the goal are open for its commands and pages, others are asked for", async () => {
	const b = brain({ team, yes: (s) => s.tool === "begin_goal" });
	b.bots.say("nest", goal({ hours: 1, sites: ["registry.example", "made.example"] }, give({ run: "load", net: "registry.example" }, { site: "made.example", at: "/up" }, { run: "send", net: "other.example" }, { says: "Made." })));
	await until(() => first(b)?.state === "done", 20_000); const t = first(b)!; assert.deepEqual(t.steps.map((s) => `${s.tool} ${s.state}`), ["run done", "read_page done", "run done", "reach refused"]); assert.deepEqual(b.asked.map((s) => s.input["host"] ?? s.tool), ["begin_goal", "other.example"]); await b.close();
});

test("a card that nobody answers: the program is told so, and not that they said no", async () => {
	let ahead = 0; const b = brain({ team, now: () => Date.now() + ahead }); b.bots.say("nest", goal({ hours: 9 }, give({ run: "x", ruled: true }, { says: "Without it." }))); const card = await until(() => b.bots.turns("nest")[0]?.steps.find((s) => s.card)?.card, 20_000); await b.bots.answer("nest", card, true);
	await until(() => first(b)?.state === "waiting", 20_000); b.bots.look(); ahead = HOUR / 4; b.bots.look(); await until(() => first(b)?.state === "done", 20_000); const t = first(b)!; assert.deepEqual([t.steps[0]!.state, t.steps[0]!.unanswered], ["refused", true]); assert.equal(t.reply, "Without it."); assert.match(JSON.stringify(b.stand.all("said")), /The person did not answer/); assert.equal(b.stand.text("ran"), ""); await b.close();
});
