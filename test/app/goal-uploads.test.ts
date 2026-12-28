// One yes to a goal, and its Bots upload with nobody there: the whole way, from the card to the repository.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { until } from "../bot/scripted.ts";
import { far, git, type Far } from "./far.ts";
import { app, connected, ended, lastSaid, type Page } from "./page.ts";

const GOAL = { title: "Games", what: "A site with small games.", done_when: ["There is a page"], team: [{ name: "Builder", does: "builds" }], repos: ["me/site", "me/open"] };
type Call = { tool: string; input: object };
/** Does the calls that a line asks for, one after another. */
const does = (m: { role: string; content: unknown }[]): string | Call => (JSON.parse(/^do: (\[.*\])$/m.exec(lastSaid(m))?.[1] ?? "[]") as Call[])[m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length] ?? "Done.";
const plan = (...calls: Call[]): string => `do: ${JSON.stringify(calls)}`, cardOf = (p: Page, id: number) => until(() => p.turns.get(id)?.steps.find((s) => s.card)), given = (p: Page) => until(() => [...p.turns.values()].find((t) => t.given && t.state === "done"));
const there = (): Far => { const f = far(); f.make("me/site"); f.make("me/open", { private: false }); f.make("me/else", { private: false }); return f; }, github = (f: Far) => ({ env: f.env, address: f.address });
const upload = (to: string, folder = "."): Call => ({ tool: "upload", input: { to, folder, message: "A page" } }), write = (file: string): Call => ({ tool: "write_file", input: { path: file, content: "<h1>hi</h1>" } });

test("the card names them and says who can see them; after the yes a Bot uploads the goal's folder unasked, and only there", async () => {
	const f = there(), a = await connected(does, { github: github(f) }), p = await a.page(), folder = path.join(fs.realpathSync(a.home), "oohki/goals/1");
	const { id } = await a.ask("say", { text: plan({ tool: "begin_goal", input: GOAL }, { tool: "give_task", input: { to: "Builder", title: "Page", task: plan(write(path.join(folder, "index.html")), upload("me/site", folder), upload("me/open", folder), upload("me/else", folder)) } }) }), step = await cardOf(p, id);
	assert.deepEqual(step.plan!.repos, [{ name: "me/site", isPrivate: true }, { name: "me/open", isPrivate: false }]); await a.ask("answer", { card: step.card!, yes: true });
	const line = (await until(() => [...p.turns.values()].find((t) => t.given && t.steps.some((s) => s.card)))).id, other = await cardOf(p, line); assert.deepEqual([other.tool, other.place, other.repo], ["upload", "me/else", { name: "me/else", isPrivate: false }]);
	assert.deepEqual([f.holds("me/site"), f.holds("me/open")], [{ "index.html": "<h1>hi</h1>" }, { "index.html": "<h1>hi</h1>" }]); await a.ask("answer", { bot: "builder", card: other.card!, yes: false }); const t = await p.all(await given(p)); assert.deepEqual(t.steps.map((s) => [s.tool, s.state]), [["write_file", "done"], ["upload", "done"], ["upload", "done"], ["upload", "refused"]]); assert.match(t.steps[1]!.result!, /^Uploaded to me\/site: 1 file/); assert.equal(t.steps[1]!.place, "me/site");
	assert.equal(git(path.join(f.dir, "repos/me/else.git"), "for-each-ref"), ""); await a.oohki.bots.quiet(); await a.close();
});

test("without a goal each upload is a card, and a card still says who can see it after a restart", async () => {
	const f = there(), a = await connected(does, { github: github(f) }), { home, keys } = a, p = await a.page(), { id } = await a.ask("say", { text: plan(write("index.html"), upload("me/open")) }), first = await cardOf(p, id); assert.deepEqual(first.repo, { name: "me/open", isPrivate: false }); await a.oohki.close(); await a.served.close(); f.set("offline", true);
	const b = await app({ home, keys, github: github(f) }), q = await b.page(), again = await cardOf(q, id); assert.deepEqual(again.repo, { name: "me/open", isPrivate: false }); f.set("offline", false); await b.ask("answer", { card: again.card!, yes: true }); const t = await ended(q, id); assert.match(t.steps.at(-1)!.result!, /^Uploaded to me\/open/); assert.deepEqual(f.holds("me/open"), { "index.html": "<h1>hi</h1>" }); await b.close(); a.service.close();
});
