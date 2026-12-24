// What the page is told of a word that the person puts into the work under way.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { newHome, until } from "../bot/scripted.ts";
import { talker, todo } from "../harness/stand.ts";
import { connected, ended, lastIsResult, lastSaid } from "./page.ts";

const LOOK = { tool: "read_file", input: { path: newHome() } };

test("it waits for the card, is then seen in the line it was read in and nowhere else, and is found there", async () => {
	const a = await connected((m) => lastSaid(m).includes("Look") && !lastIsResult(m) ? LOOK : "All done."), p = await a.page(), { id } = await a.ask("say", { text: "Look." }), { card } = await until(() => p.turns.get(id)?.steps.find((s) => s.card));
	const more = (await a.ask("say", { text: "Mind the zebra." })).id; await until(() => p.turns.get(more)?.soon); assert.equal(p.turns.get(more)!.state, "queued"); await a.ask("answer", { card: card!, yes: false }); const end = await ended(p, id);
	assert.deepEqual(end.meanwhile, [{ line: more, said: "Mind the zebra.", steps: 1 }]); assert.equal(end.reply, "All done."); await until(() => !p.turns.has(more)); assert.equal("readIn" in end, false);
	const again = await a.page(); assert.deepEqual([...again.turns.keys()], [id]); assert.deepEqual((await a.ask("find", { text: "zebra" })).found.map((f) => [f.line, f.byBot]), [[id, false]]); await a.close();
});

test("in the team chat too: who has read it is known while they are at it, and there is one answer", async () => {
	const a = await connected((m) => lastSaid(m).includes("Look") && !lastIsResult(m) ? LOOK : "All done."), p = await a.page(); await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" });
	const { ids: [id] } = await a.ask("post", { text: "@Builder Look." }), { card } = await until(() => p.turns.get(id!)?.steps.find((s) => s.card)), { ids: [more] } = await a.ask("post", { text: "@Builder And be quick." }), alone = (await a.ask("say", { bot: "builder", text: "Between us." })).id;
	await until(() => p.turns.get(more!)?.soon); assert.equal(p.turns.get(alone)!.soon, undefined, "it is answered where it was said"); await a.ask("answer", { bot: "builder", card: card!, yes: false }); const end = await ended(p, id!); await ended(p, alone);
	assert.deepEqual(end.meanwhile, [{ line: more, said: "@Builder And be quick.", steps: 1, chat: true }]); const { posts } = a.oohki.chat(20); assert.deepEqual(posts.map((x) => x.kind), ["said", "said", "answer"]); await a.close();
});

test("a Bot that runs on Claude Code reads it when it has ended what it is at", async () => {
	const s = talker(), a = await connected(() => "ok", { claude: s.claude }), p = await a.page(), go = `${newHome()}/go`; await a.ask("connect", { source: "claude", model: "default" });
	const { id } = await a.ask("say", { text: todo({ run: "ls", takes: go }) }); await until(() => p.turns.get(id)?.steps.length); const more = (await a.ask("say", { text: todo({ says: "Second." }) })).id; await until(() => p.turns.has(more)); assert.equal(p.turns.get(more)!.soon, undefined);
	fs.writeFileSync(go, ""); assert.equal((await ended(p, id)).meanwhile, undefined); assert.equal((await ended(p, more)).state, "done"); await a.close();
});
