// From the card to the repository: one upload, all from now on, and taking that back.
import test from "node:test";
import assert from "node:assert/strict";
import { forPhone } from "../../src/app/far.ts";
import { until } from "../bot/scripted.ts";
import { app, connected, ended, lastSaid, type Page } from "../app/page.ts";
import { talker, todo } from "../harness/stand.ts";
import { far, git, type Far } from "./far.ts";

type Call = { tool: string; input: object };
/** Does what a line asks for: one step after another, and what is in a list at once. */
const does = (m: { role: string; content: unknown }[]): string | Call | Call[] => { let n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length; for (const step of JSON.parse(/^do: (\[.*\])$/m.exec(lastSaid(m))?.[1] ?? "[]") as (Call | Call[])[]) { if (n <= 0) return step; n -= [step].flat().length; } return "Done."; };
const plan = (...calls: (Call | Call[])[]): string => `do: ${JSON.stringify(calls)}`, cardOf = (p: Page, id: number) => until(() => p.turns.get(id)?.steps.find((s) => s.card));
const there = (): Far => { const f = far(); f.make("me/site"); f.make("me/open", { private: false }); return f; }, github = (f: Far) => ({ env: f.env, address: f.address });
const upload = (to: string, into = ""): Call => ({ tool: "upload", input: { to, folder: ".", into, message: "A page" } }), write = (content: string): Call => ({ tool: "write_file", input: { path: "index.html", content } });
const held = (p: Page, bot: string): readonly string[] | undefined => p.events.flatMap((e) => e.type === "holds" && e.bot === bot ? [e.holds.uploads] : []).at(-1);

test("a yes is for one upload; the card says who can see it, also after a restart", async () => {
	const f = there(), a = await connected(does, { github: github(f) }), { home, keys } = a, p = await a.page(), { id } = await a.ask("say", { text: plan(write("1"), upload("https://github.com/me/open"), upload("me/open")) }), first = await cardOf(p, id); assert.deepEqual([first.tool, first.place, first.isPublic], ["upload", "me/open", true]); assert.equal(forPhone(p.turns.get(id)!).steps.at(-1)!.words, "Wants to upload to me/open (public)"); await a.oohki.close(); await a.served.close(); f.set("offline", true);
	const b = await app({ home, keys, github: github(f) }), q = await b.page(), again = await cardOf(q, id); assert.equal(again.isPublic, true); f.set("offline", false); await b.ask("answer", { card: again.card!, yes: true }); const second = await until(() => q.turns.get(id)?.steps.find((s) => s.card && s.card !== again.card)); assert.deepEqual(f.holds("me/open"), { "index.html": "1" });
	await b.ask("answer", { card: second.card!, yes: false }); assert.deepEqual((await ended(q, id)).steps.map((s) => s.state), ["done", "done", "refused"]); assert.deepEqual(b.oohki.uploads.open("oohki"), []); await b.close(); a.service.close();
});

test("a yes that is written is for that one upload too, and never for those from now on, whatever they write", async () => {
	const f = there(), a = await connected(does, { github: github(f) }), p = await a.page(), { id } = await a.ask("say", { text: plan(write("1"), upload("me/site", "a"), upload("me/site", "b")) }), first = await cardOf(p, id); assert.equal((await a.ask("say", { text: "Yes.", card: first.card! })).id, id);
	const second = await until(() => p.turns.get(id)?.steps.find((s) => s.card && s.card !== first.card)); assert.deepEqual(f.holds("me/site"), { "a/index.html": "1" }); assert.deepEqual(a.oohki.uploads.open("oohki"), []);
	assert.notEqual((await a.ask("say", { text: "Yes, from now on", card: second.card! })).id, id); const t = await ended(p, id); assert.deepEqual(t.steps.map((s) => [s.state, s.agreed, s.instead]), [["done", undefined, undefined], ["done", true, undefined], ["refused", undefined, true]]);
	assert.deepEqual(f.holds("me/site"), { "a/index.html": "1" }); assert.deepEqual(a.oohki.uploads.open("oohki"), []); await a.close();
});

test("a repository that cannot be reached is no card, and the Bot is told why", async () => {
	const f = there(), a = await connected(does, { github: github(f) }), p = await a.page(), { id } = await a.ask("say", { text: plan(upload("me/none")) }), t = await ended(p, id); assert.deepEqual([t.steps[0]!.state, t.steps[0]!.agreed], ["failed", undefined]); assert.match(t.steps[0]!.result!, /no repository me\/none/); await a.close();
});

test("yes from now on: what waits for it in the team goes on, another team is still asked, and it can be taken back", async () => {
	const f = there(), a = await connected(does, { github: github(f) }), p = await a.page(), bot = (await a.ask("hire", { name: "Builder", does: "", colour: "blue" })).id, other = (await a.ask("team", { name: "Else", chief: "Other", colour: "green" })).id;
	const say = async (to: string, ...calls: (Call | Call[])[]): Promise<number> => (await a.ask("say", { bot: to, text: plan(...calls) })).id;
	const mine = await say("oohki", write("o"), [upload("me/site", "a"), upload("me/site", "b"), upload("me/open")]), its = await say(bot, write("b"), upload("me/site", "c")), theirs = await say(other, write("t"), upload("me/site", "d")), card = await cardOf(p, mine); await cardOf(p, its); const stays = await cardOf(p, theirs); assert.deepEqual([card.place, card.isPublic], ["me/site", false]);
	assert.equal((await a.ask("always", { bot: "oohki", card: "none" })).ok, false); assert.equal((await a.ask("always", { bot: "oohki", card: card.card! })).ok, true); await ended(p, its);
	const one = await until(() => p.turns.get(mine)?.steps.find((s) => s.card && s.place === "me/open")); await a.ask("answer", { card: one.card!, yes: false }); await ended(p, mine); assert.deepEqual(f.holds("me/site"), { "a/index.html": "o", "b/index.html": "o", "c/index.html": "b" });
	assert.ok(p.turns.get(theirs)?.steps.some((s) => s.card === stays.card)); await a.ask("answer", { bot: other, card: stays.card!, yes: false }); await until(() => held(p, bot)?.length); assert.deepEqual([held(p, "oohki"), held(p, bot), a.oohki.holds(other).uploads], [["me/site"], ["me/site"], []]);
	const next = await ended(p, await say(bot, write("2"), upload("https://github.com/me/site.git", "c"))); assert.deepEqual(next.steps.map((s) => [s.state, s.agreed]), [["done", undefined], ["done", undefined]]); assert.equal(f.holds("me/site")["c/index.html"], "2");
	assert.equal((await a.ask("close", { bot: "oohki", upload: "me/site" })).ok, true); await until(() => held(p, bot)?.length === 0); assert.deepEqual(held(p, "oohki"), []); const later = await say(bot, write("3"), upload("me/site", "c")), asks = await cardOf(p, later); assert.equal(f.holds("me/site")["c/index.html"], "2"); await a.ask("answer", { bot, card: asks.card!, yes: false }); await ended(p, later);
	assert.equal(git(`${f.dir}/repos/me/open.git`, "for-each-ref"), ""); await a.close();
});

test("a Bot on Claude Code or Codex has it as well, and its card works as any other", async () => {
	for (const [by, model] of [["claude", "opus"], ["codex", "gpt-6.1-sol"]] as const) {
		const f = there(), s = talker(undefined, by), a = await app({ runners: [s.runner], github: github(f) }), p = await a.page(); await a.ask("models", {}); assert.equal((await a.ask("connect", { source: by, model })).ok, true); const ours = (into: string) => ({ ours: "upload", input: upload("me/site", into).input });
		const { id } = await a.ask("say", { text: todo({ write: "index.html", content: "1" }, ours("a"), ours("b"), { says: "Both are up." }) }), card = await cardOf(p, id); assert.deepEqual([card.tool, card.place, card.isPublic], ["upload", "me/site", false], by); assert.equal((await a.ask("always", { card: card.card! })).ok, true); const t = await ended(p, id);
		assert.deepEqual([t.reply, t.steps.map((x) => `${x.tool} ${x.state}`)], ["Both are up.", ["write_file done", "upload done", "upload done"]], by); assert.deepEqual(f.holds("me/site"), { "a/index.html": "1", "b/index.html": "1" });
		if (by === "codex") assert.equal(s.all("threads")[0].dynamicTools[0].tools.find((x: { name: string }) => x.name === "upload").deferLoading, true); await a.close();
	}
});
