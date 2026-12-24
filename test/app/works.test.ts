// Handing work over, as the page sees it: the look before the yes, what is under way, what is asked, and the end.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newHome, until } from "../bot/scripted.ts";
import { git, repository, stand, todo } from "../harness/stand.ts";
import { connected, ended, lastIsResult, lastSaid, type Page } from "./page.ts";

const running = (p: Page, bot = "oohki") => p.events.findLast((e) => e.type === "works" && e.bot === bot) as Extract<Page["events"][number], { type: "works" }> | undefined;
/** A line that says what to hand over, as JSON. Anything else is answered. */
const hands = (m: { role: string; content: unknown }[]) => { const said = lastSaid(m); return said.startsWith("{") && !lastIsResult(m) ? { tool: "hand_over", input: { to: "claude", ...JSON.parse(said) as object } } : "Fine."; };
const cardOf = (p: Page, id: number) => until(() => p.turns.get(id)?.steps.find((s) => s.card));

test("before the yes one can look at what it means; then it is seen running, answered, and seen ended", async () => {
	const person = fs.realpathSync(newHome()), repo = repository(path.join(person, "shop")), shown: string[] = [], s = stand(), a = await connected(hands, { person, harnesses: [s.harness], reveal: (f) => { shown.push(f); } }), p = await a.page(); await a.ask("web", { on: false }); fs.writeFileSync(path.join(repo, "a.txt"), "changed");
	fs.writeFileSync(path.join(a.home, "oohki/bots/oohki/opened.json"), JSON.stringify([repo])); const { id } = await a.ask("say", { text: JSON.stringify({ title: "Fix the login", folder: "~/shop", task: todo({ write: "b.txt" }, { net: "registry.npmjs.org" }, { says: "It works." }) }) }), step = await cardOf(p, id);
	assert.equal(step.place, "Fix the login"); assert.deepEqual((await a.ask("look", { line: id, step: step.id })).look, { by: "Claude Code", ground: "copy", place: "~/shop", unsaved: 1, brings: false }); assert.equal((await a.ask("look", { line: id, step: 999 })).look, null); assert.equal(s.calls().length, 0);
	await a.ask("answer", { card: step.card!, yes: true }); const w = await until(() => running(p)?.works.find((x) => x.asks.length)); assert.deepEqual([w.by, w.title, w.folder, w.branch, w.asks[0]!.kind, w.asks[0]!.what], ["Claude Code", "Fix the login", "~/shop", "oohki/1-fix-the-login", "reach", "registry.npmjs.org"]); assert.equal((await a.page()).state().bots[0]!.works.length, 1, "also on a page opened later");
	assert.equal((await a.ask("allow", { work: 1, ask: "another", yes: true })).ok, false); assert.equal((await a.ask("allow", { work: 1, ask: w.asks[0]!.id, yes: "yes" as never })).status, 400); assert.equal((await a.ask("allow", { work: 1, ask: w.asks[0]!.id, yes: true })).ok, true); assert.equal(s.text("net") || await until(() => s.text("net")), "true\n");
	const told = await ended(p, id + 1); assert.equal(told.said, "Fix the login", "what the Bot is told is not shown as somebody's line"); assert.equal(told.reply, "Fine."); assert.deepEqual([told.work!.state, told.work!.says, told.work!.changed], ["done", "It works.", { files: ["b.txt"], more: 0, commits: 0, loose: 1 }]); assert.deepEqual(running(p)!.works, []);
	const place = a.oohki.works.get(1)!.place; assert.match(told.work!.byHand!, new RegExp(`^cd '${place}' && claude --resume [\\w-]{36}$`)); assert.equal((await a.ask("show", { work: 1 })).ok, true); assert.deepEqual(shown, [place]); assert.equal((await a.ask("show", { work: 2 })).ok, false);
	assert.deepEqual((await a.ask("find", { text: "not from the person" })).found, []); assert.equal((await a.ask("drop", { line: id + 1 })).ok, false); assert.equal(git(repo, "status", "--porcelain"), "M a.txt"); await a.close();
});

test("a Bot is not let go while work of its is under way, and another Bot's page cannot touch it", async () => {
	const s = stand(), a = await connected(hands, { harnesses: [s.harness] }), p = await a.page(), { id: bot } = await a.ask("hire", { name: "Builder", does: "", colour: "blue" }), { id } = await a.ask("say", { bot, text: JSON.stringify({ title: "Long", task: todo({ wait: "/never" }) }) });
	await a.ask("answer", { bot, card: (await cardOf(p, id)).card!, yes: true }); await ended(p, id); await until(() => running(p, bot)?.works.length); await until(() => s.calls().length); assert.equal((await a.ask("halt", { work: 1 })).ok, false); assert.equal((await a.ask("dismiss", { bot })).ok, false);
	assert.equal((await a.ask("halt", { bot, work: 1 })).ok, true); assert.equal((await ended(p, id + 1)).work!.state, "stopped"); await a.oohki.bots.quiet(); assert.equal((await a.ask("dismiss", { bot })).ok, true); await a.close();
});

test("without a program to hand work to, no Bot is offered it", async () => {
	for (const harnesses of [[], [stand().harness]]) { let offered = ""; const a = await connected((_, tools) => { offered = tools; return "ok"; }, { harnesses }), p = await a.page(); await ended(p, (await a.ask("say", { text: "hi" })).id); assert.match(offered, /remember/); assert.equal(offered.includes("hand_over"), harnesses.length > 0); await a.close(); }
});
