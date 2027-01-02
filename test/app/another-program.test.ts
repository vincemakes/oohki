// A Bot is put on another program in the middle of a goal: it goes on with it, and does nothing twice.
import test from "node:test";
import assert from "node:assert/strict";
import { until } from "../bot/scripted.ts";
import { todo } from "../harness/stand.ts";
import { app, ended } from "./page.ts";
import { begin, builder, cardOf, CLAUDE, CODEX, files, give, go, lineOf, programs, say, tasks } from "./two-programs.ts";

test("the chief, while its line runs: the line ends as it began, and the other one has the goal, who is at what, and the reports", async () => {
	const { c, x, runners } = programs(), a = await app({ runners }), p = await a.page(), [chief, page, words] = files("chief", "page", "words"); await a.ask("models", {}); assert.ok((await a.ask("connect", CLAUDE)).ok);
	await ended(p, await say(a, `I like tea.\n${todo({ ours: "remember", input: { quote: "I like tea." } }, { says: "Kept." })}`));
	const id = await say(a, todo(begin, give("Builder", "Page", todo({ wait: page }, { says: "The page is there." })), give("Writer", "Words", todo({ wait: words }, { says: "The words are there." })), { wait: chief }, { says: "Both are at it." }));
	await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); await until(() => c.all("heard").length === 4);
	assert.ok((await a.ask("connect", { bot: "oohki", ...CODEX })).ok); assert.equal(p.turns.get(id)!.state, "working"); go(chief!); assert.equal((await ended(p, id)).reply, "Both are at it."); assert.equal(x.all("threads").length, 0, "it was not begun again");
	assert.equal((await ended(p, await say(a, "Who is at what?"))).reply, "I heard: Who is at what?"); const role = x.all("threads")[0].developerInstructions;
	for (const known of [/I like tea\./, /Goal g1, "Games"/, /There is a page/, /Builder on "Page"/, /Writer on "Words"/, /You: Both are at it\./]) assert.match(role, known);
	go(page!); go(words!); const told = await until(() => x.all("heard").find((h) => /What the others say below/.test(h.line))); assert.match(told.line, /The page is there\.[^]*The words are there\./); await a.oohki.bots.quiet();
	assert.deepEqual(tasks(a), [["Page", "done", "The page is there."], ["Words", "done", "The words are there."]]); assert.deepEqual([a.oohki.bots.team!.goal(1)!.state, x.all("heard").length], ["open", 2], "told once"); await a.close();
	// And after a restart.
	const again = await app({ home: a.home, keys: a.keys, runners }), q = await again.page(); await ended(q, await say(again, "And now?")); assert.equal(again.oohki.who("oohki").model!.source, "codex"); assert.equal(again.oohki.bots.team!.goal(1)!.state, "open"); assert.match(x.all("threads").at(-1).method, /resume/); assert.equal(c.all("heard").length, 4); await again.close();
});

test("the chief, when its program can go on no more: the other one is told what was begun and given, and does not do it again", async () => {
	const { x, runners } = programs(), a = await app({ runners }), p = await a.page(), [page] = files("page"); await a.ask("models", {}); await a.ask("connect", CLAUDE);
	const id = await say(a, todo(begin, give("Builder", "Page", todo({ wait: page }, { says: "The page is there." })), { limit: "You've hit your limit." })); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); await ended(p, id, "failed");
	assert.ok((await a.ask("connect", { bot: "oohki", ...CODEX })).ok); await ended(p, id); const [first] = x.all("came"); assert.match(first, /^- begin_goal [^\n]*Games/m); assert.match(first, /^- give_task [^\n]*Page[^\n]*: (?!not known)/m);
	assert.deepEqual(tasks(a)!.map(([title, state]) => [title, state]), [["Page", "open"]]); go(page!); await until(() => x.all("heard").some((h) => /The page is there\./.test(h.line))); await a.oohki.bots.quiet(); assert.equal(tasks(a)!.length, 1); await a.close();
});

for (const [from, to] of [["claude", "codex"], ["codex", "claude"]] as const) test(`a Bot at its task, from ${from} to ${to}, when the first can go on no more: it is told each step, and the task is reported once`, async () => {
	const b = await builder(todo({ run: "send the letter" }, { limit: "You've hit your limit." })), [one, other] = from === "claude" ? [b.c, b.x] : [b.x, b.c]; await b.on(from === "claude" ? CLAUDE : CODEX); await b.begin(); await until(() => lineOf(b, "builder").state === "failed");
	assert.ok((await b.on(to === "claude" ? CLAUDE : CODEX)).ok); await until(() => b.reports.length); await b.oohki.bots.quiet();
	const [first] = other.all("came"), told = typeof first === "string" ? first : JSON.stringify(first); assert.match(told, /- run [^\n]*send the letter[^\n]*: ok/); assert.match(told, /Please\./); assert.deepEqual([one.all("ran"), other.all("ran")], [["send the letter"], []]); assert.equal(b.reports.length, 1); assert.deepEqual(tasks(b)!.map(([, state]) => state), ["done"]); await b.close();
});

for (const [from, to] of [["claude", "codex"], ["codex", "claude"]] as const) test(`stopped by the person, then put from ${from} on ${to}: that one is told what is done already`, async () => {
	const { c, x, runners } = programs(), a = await app({ runners }), p = await a.page(), [one, other] = from === "claude" ? [c, x] : [x, c]; await a.ask("models", {}); await a.ask("connect", from === "claude" ? CLAUDE : CODEX);
	const id = await say(a, todo({ run: "send the letter" }, { run: "long", takes: "/never" }, { says: "Sent." })); await until(() => one.all("ran").length === 2 && p.turns.get(id)?.steps[1]?.execution); await a.ask("stop", { line: id }); await ended(p, id, "stopped");
	assert.ok((await a.ask("connect", to === "claude" ? CLAUDE : CODEX)).ok); await ended(p, await say(a, "Go on.")); const role = to === "claude" ? other.calls()[0]!.role! : other.all("threads")[0].developerInstructions;
	assert.match(role, /You were stopped before it was done\.[^\n]*Look at what is there already before you do any of it again:\n- run [^\n]*send the letter[^\n]*: ok\n- run [^\n]*long[^\n]*: stopped, perhaps in the middle\./); await a.close();
});

test("a Bot at its task, from Codex to a model with a key: that one sees the steps too", async () => {
	const b = await builder(todo({ run: "send the letter" }, { limit: "You have hit your limit." })); await b.on(CODEX); await b.begin(); await until(() => lineOf(b, "builder").state === "failed");
	assert.ok((await b.ask("share", { bot: "builder" })).ok); await until(() => b.reports.length); await b.oohki.bots.quiet(); const seen = JSON.stringify(b.heard); assert.equal(b.heard.length, 1); assert.match(seen, /send the letter/); assert.match(seen, /What the steps above show as done is done/); assert.equal(b.heard[0]!.filter((m) => m.role === "tool").length, 1);
	assert.match(b.reports[0]!, /Done on the model\./); assert.deepEqual([b.reports.length, b.x.all("ran")], [1, ["send the letter"]]); await b.close();
});

test("a Bot at its task that can still go on ends it where it began, and the next thing is the other's", async () => {
	const [wait] = files("wait"), b = await builder(todo({ run: "one" }, { wait }, { run: "two" }, { says: "Done." })); await b.on(CLAUDE); await b.begin(); await until(() => b.c.all("ran").length === 1);
	await b.on(CODEX); go(wait!); await until(() => b.reports.length); assert.deepEqual([b.c.all("ran"), b.x.all("threads").length], [["one", "two"], 0]); assert.match(b.reports[0]!, /Done\./);
	const id = await say(b, "And?", "builder"); await ended(b.p, id); assert.match(b.x.all("threads")[0].developerInstructions, /You: Done\./); assert.equal(b.reports.length, 1); await b.close();
});

test("a card stands: it stays, and its yes is for the one that asked; the task ends there", async () => {
	const b = await builder(todo({ run: "send", ruled: true }, { says: "Sent." })); await b.on(CLAUDE); const { id } = await b.begin(), card = await cardOf(b.p, id);
	await b.on(CODEX); assert.equal((await cardOf(b.p, id)).card, card.card); await b.ask("answer", { bot: "builder", card: card.card!, yes: true }); await until(() => b.reports.length); assert.deepEqual(b.c.all("ran"), ["send"]); assert.equal(b.x.all("threads").length, 0); assert.deepEqual(b.c.all("answers").length, 1); await b.close();
});
