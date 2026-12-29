// How something is done, kept in a file: written only with the person's yes, a line for each in a request, read when it is wanted.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { PageTurn } from "../../src/app/api.ts";
import { talker, todo } from "../harness/stand.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, connected, lastSaid, type App, type Page } from "./page.ts";

type Use = [tool: string, input: object];
/** What each request carried. */
const sent: { tools: string; all: string }[] = [];
/** A model that does what a line tells it, call by call. */
const plays = (m: { role: string; content: unknown }[], tools: string): string | { tool: string; input: object } => {
	sent.push({ tools, all: JSON.stringify(m) }); const calls = JSON.parse(/do: (\[.*\])/.exec(lastSaid(m))?.[1] ?? "[]") as Use[], next = calls[m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length];
	return next ? { tool: next[0], input: next[1] } : "That is all.";
};
/** Says it, answers the cards in turn, and waits for the end. A card that no answer is left for is one too many. */
async function run(a: App, p: Page, calls: readonly Use[], answers: readonly boolean[] = [], bot = "oohki"): Promise<PageTurn & { readonly cards: PageTurn["steps"] }> {
	const { id } = await a.ask("say", { bot, text: `do: ${JSON.stringify(calls)}` }), cards: PageTurn["steps"][number][] = [];
	for (;;) {
		const isNew = (s: PageTurn["steps"][number]): boolean => !!s.card && !cards.some((c) => c.card === s.card), t = await until(() => { const now = p.turns.get(id); return now && (now.state === "done" || now.state === "failed" || now.steps.some(isNew)) ? now : undefined; }, 15_000), step = t.steps.find(isNew);
		if (!step) { assert.equal(cards.length, answers.length, "asked less often than expected"); return { ...t, cards }; }
		assert.ok(cards.length < answers.length, `asked without need: ${JSON.stringify(step.input)}`); await a.ask("answer", { card: step.card!, yes: answers[cards.push(step) - 1]! });
	}
}
const states = (t: PageTurn): string[] => t.steps.map((s) => s.state), result = (t: PageTurn, i = 0): string => t.steps[i]!.result ?? "";
const HOW = "1. Take the numbers from totals.csv.\n2. Put the sum first: they asked for that twice.\n\n---\n\nNever send it yourself.", WEEKLY = { name: "weekly-report", when: "The person wants the report of the week: \"numbers\"", how: HOW };
const keep = (more: object = {}): Use => ["keep_skill", { ...WEEKLY, ...more }], read = (name = "weekly-report"): Use => ["read_skill", { name }], at = (a: App, ...to: string[]): string => path.join(a.home, "oohki", ...to);
/** As the person would put one there. */
const brought = (a: App, name: string, text: string): void => { fs.mkdirSync(at(a, "skills", name), { recursive: true }); fs.writeFileSync(at(a, "skills", name, "SKILL.md"), text); };

test("what a Bot found out how to do is kept after a yes to all of it, and read by every Bot when it is wanted, also after Oohki began anew", async () => {
	const a = await connected(plays), p = await a.page(), { home, keys } = a, { id: other } = await a.ask("hire", { name: "Clerk", does: "", colour: "blue" }) as { id: string };
	const t = await run(a, p, [["remember", { quote: HOW }], keep(), keep()], [false, true]); assert.deepEqual(states(t), ["failed", "refused", "done"], "memory does not take what the person did not say"); assert.deepEqual([t.cards[0]!.place, t.cards[0]!.replaces, t.cards[0]!.input["how"]], ["weekly-report", undefined, HOW]);
	sent.length = 0; const u = await run(a, p, [read()], [], other); assert.equal(result(u), HOW); assert.match(sent[0]!.tools, /weekly-report: The person wants the report of the week/); assert.ok(!sent[0]!.tools.includes("totals.csv") && !sent[0]!.all.includes("totals.csv"), "not before it is read");
	p.close(); await a.close(); const b = await app({ home, keys }); assert.deepEqual(b.oohki.skills.page, { there: [{ name: "weekly-report", when: WEEKLY.when }], broken: [] }); assert.equal(b.oohki.skills.read("weekly-report"), HOW); await b.close();
});

test("written anew it asks again and says so, and what was there is put aside", async () => {
	const a = await connected(plays), p = await a.page(), elsewhere = newHome(); fs.writeFileSync(`${elsewhere}/SKILL.md`, "---\nname: linked\ndescription: From elsewhere\n---\nold"); fs.mkdirSync(at(a, "skills"), { recursive: true }); fs.symlinkSync(elsewhere, at(a, "skills", "linked")); brought(a, "weekly-report", `---\ndescription: Old\n---\nthe old way`); assert.ok((await a.ask("skills", {})).ok);
	const t = await run(a, p, [keep(), keep({ name: "linked" }), read()], [true, true]); assert.deepEqual(t.cards.map((c) => c.replaces), [true, true]); assert.equal(result(t, 2), HOW); assert.match(fs.readFileSync(at(a, "skills-removed", "weekly-report-1", "SKILL.md"), "utf8"), /the old way/); assert.match(fs.readFileSync(`${elsewhere}/SKILL.md`, "utf8"), /old$/, "nothing outside of Oohki's folder is changed"); p.close(); await a.close();
});

test("what cannot be kept is said without a card, and there is no other way in", async () => {
	const a = await connected(plays), p = await a.page();
	const t = await run(a, p, [keep({ name: "../weekly" }), keep({ name: "Weekly report" }), keep({ when: " \n " }), keep({ when: "x".repeat(161) }), keep({ how: "x".repeat(8_001) }), ["write_file", { path: at(a, "skills", "weekly-report", "SKILL.md"), content: "---\ndescription: x\n---\nx" }]]);
	assert.deepEqual(states(t), Array(6).fill("failed")); assert.deepEqual(fs.existsSync(at(a, "skills")) ? fs.readdirSync(at(a, "skills")) : [], []); p.close(); await a.close();
});

test("the person's own are seen when they look, one that cannot be read is named, and a removed one is gone for the Bots", async () => {
	const a = await connected(plays), p = await a.page(), tools = async (): Promise<string> => { sent.length = 0; await run(a, p, []); return sent[0]!.tools; }; assert.doesNotMatch(await tools(), /read_skill/);
	brought(a, "letters", "---\nname: letters\ndescription: |\n  How they write\n  letters\nlicense: MIT\n---\n# Letters\n\nShort."); brought(a, "half", "no beginning"); await a.ask("skills", {}); const { there, broken } = await until(() => p.events.flatMap((e) => e.type === "skills" ? [e.skills] : []).at(-1));
	assert.deepEqual(there, [{ name: "letters", when: "How they write letters" }]); assert.deepEqual(broken.map((b) => b.dir), ["half"]); assert.equal((await a.ask("skill", { name: "letters" })).text, "# Letters\n\nShort."); assert.match(await tools(), /read_skill.*letters: How they write letters/s);
	assert.ok((await a.ask("removeSkill", { name: "letters" })).ok); assert.equal((await a.ask("removeSkill", { name: "../letters" })).ok, false); assert.doesNotMatch(await tools(), /read_skill/); assert.ok(fs.existsSync(at(a, "skills-removed", "letters-1", "SKILL.md"))); p.close(); await a.close();
});

test("a hundred of them take no more of a request than a tool may say, and each can still be read", async () => {
	const a = await connected(plays), p = await a.page(); await run(a, p, []); const none = sent.at(-1)!.tools.length;
	for (let i = 0; i < 100; i++) brought(a, `way-${i}`, `---\ndescription: ${`What is done in case ${i}. `.repeat(20)}\n---\nway ${i}`); await a.ask("skills", {}); sent.length = 0; const t = await run(a, p, [read("way-99"), read("way-100")]); assert.ok(sent[0]!.tools.length - none < 2_300, String(sent[0]!.tools.length - none)); assert.deepEqual([result(t), states(t)[1]], ["way 99", "failed"]); p.close(); await a.close();
});

test("a Bot on Claude Code reads them its own way, keeps them by the same card, and has a new one with the next line", async () => {
	const c = talker(), a = await app({ runners: [c.runner] }), p = await a.page(); await a.ask("connect", { source: "claude", model: "default" }); brought(a, "letters", "---\ndescription: Letters\n---\nShort."); await a.ask("skills", {});
	const { id } = await a.ask("say", { text: todo({ skill: "letters" }, { ours: "keep_skill", input: WEEKLY }) }), card = (await until(() => p.turns.get(id)?.steps.find((x) => x.card), 15_000))!; assert.equal(card.place, "weekly-report"); await a.ask("answer", { card: card.card!, yes: true });
	const t = await until(() => { const now = p.turns.get(id); return now?.state === "done" ? now : undefined; }, 15_000); assert.deepEqual(t.steps.map((x) => [x.tool, x.state]), [["read_skill", "done"], ["keep_skill", "done"]]); assert.equal(a.oohki.skills.read("weekly-report"), HOW); assert.equal(t.steps[0]!.place, "letters");
	const next = await a.ask("say", { text: todo({ skill: "weekly-report" }, { skill: "nothing" }) }), u = await until(() => { const now = p.turns.get(next.id); return now?.state === "done" ? now : undefined; }, 15_000); assert.deepEqual(u.steps.map((x) => x.state), ["done", "failed"]);
	assert.deepEqual(c.all("skills").map((x) => x.plugin), ["oohki", "oohki"]); assert.match(c.all("skills")[0].text, /^---\nname: letters\ndescription: >\n  Letters\n---\n\nShort\.\n$/); assert.ok(!c.all("offered")[0].some((x: { name: string }) => x.name === "read_skill"), "it has a way of its own"); p.close(); await a.close();
});
