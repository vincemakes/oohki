// What the page is told of a word that the person puts into the work under way.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import type { PagePost } from "../../src/app/api.ts";
import { newHome, until } from "../bot/scripted.ts";
import { talker, todo } from "../harness/stand.ts";
import { chatOf, connected, ended, lastIsResult, lastSaid } from "./page.ts";

const LOOK = { tool: "read_file", input: { path: newHome() } };

test("it puts the card down, is seen in the line it was read in and nowhere else, and is found there", async () => {
	const a = await connected((m) => lastSaid(m).includes("Look") && !lastIsResult(m) ? LOOK : "All done."), p = await a.page(), { id } = await a.ask("say", { text: "Look." }), { card } = await until(() => p.turns.get(id)?.steps.find((s) => s.card));
	const more = (await a.ask("say", { text: "Mind the zebra." })).id, end = await ended(p, id); assert.deepEqual([end.steps[0]!.state, end.steps[0]!.instead], ["refused", true]); assert.equal((await a.ask("answer", { card: card!, yes: true })).ok, false);
	assert.deepEqual(end.meanwhile, [{ line: more, said: "Mind the zebra.", steps: 1 }]); assert.equal(end.reply, "All done."); await until(() => !p.turns.has(more)); assert.equal("readIn" in end, false);
	const again = await a.page(); assert.deepEqual([...again.turns.keys()], [id]); assert.deepEqual((await a.ask("find", { text: "zebra" })).found.map((f) => [f.line, f.byBot]), [[id, false]]); await a.close();
});

test("in the team chat too: who has read it is known while they are at it, and there is one answer", async () => {
	const a = await connected((m) => lastSaid(m).includes("Look") && !lastIsResult(m) ? LOOK : "All done."), p = await a.page(); await a.ask("team", { name: "Home", chief: "Nest", colour: "green" }); await a.ask("hire", { team: "nest", name: "Builder", does: "builds", colour: "blue" });
	const { ids: [id] } = await a.ask("post", { team: "nest", text: "@Builder Look." }), { card } = await until(() => p.turns.get(id!)?.steps.find((s) => s.card)), alone = (await a.ask("say", { bot: "builder", text: "Between us." })).id;
	await until(() => p.turns.get(alone)); assert.equal(p.turns.get(alone)!.soon, undefined, "it is answered where it was said"); assert.equal(p.turns.get(id!)!.steps[0]!.card, card, "and the card is not of there"); const { ids: [more] } = await a.ask("post", { team: "nest", text: "@Builder And be quick." }), end = await ended(p, id!); await ended(p, alone);
	assert.deepEqual(end.meanwhile, [{ line: more, said: "@Builder And be quick.", steps: 1, chat: true }]); const { posts } = a.oohki.chat(20, undefined, "nest"); assert.deepEqual(posts.map((x) => x.kind), ["said", "said", "answer"]); await a.close();
});

test("a Bot that runs on Claude Code answers it in the team chat while it goes on; gone with the work, the page forgets both", async () => {
	const s = talker(), a = await connected(() => "ok", { runners: [s.runner] }), p = await a.page(), [one, two] = ["one", "two"].map((f) => `${newHome()}/${f}`) as [string, string]; await a.ask("connect", { source: "claude", model: "default" }); await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" });
	const { ids: [id] } = await a.ask("post", { text: `@Builder Build it.\n${todo({ run: "ls", takes: one }, { run: "pwd", takes: two }, { dies: 3 })}` }); await until(() => p.turns.get(id!)?.steps[0]?.state === "running"); const { ids: [word] } = await a.ask("post", { text: "@Builder How far?" }); await until(() => p.turns.get(word!)?.soon && s.all("came").length === 2);
	const posts = (): readonly PagePost[] => chatOf(p).posts, yes = "Yes: \u2060@Builder How far?";
	fs.writeFileSync(one, ""); const answer = await until(() => posts().find((x) => x.kind === "answer")); assert.ok(answer.kind === "answer"); assert.deepEqual([answer.by.bot, answer.text, answer.line, answer.state], ["builder", yes, id, "done"]); const now = p.turns.get(id!)!; assert.equal(now.state, "working"); assert.equal(now.steps.find((x) => x.id === now.meanwhile![0]!.answer)!.before, yes);
	fs.writeFileSync(two, ""); await until(() => p.turns.get(id!)?.state === "failed"); assert.equal((await a.ask("drop", { line: id! })).ok, true); await until(() => !posts().length); assert.deepEqual(a.oohki.chat(20).posts, []); await a.close();
});
