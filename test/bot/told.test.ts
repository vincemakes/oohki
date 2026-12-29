// What a Bot is told by Oohki and not by the person: once, and never taken for the person's own words.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { cardOf, HOUR, newHome, say, set } from "./scripted.ts";

test("told twice under the same name it is one line, also after a restart; the Bot answers it, and it is not a line of the person's", async () => {
	const s = set(({ line }) => `heard: ${line}`); await say(s.bots, "Good morning.");
	s.bots.tell("nest", "work 1", "Work 1 has ended."); s.bots.tell("nest", "work 1", "Work 1 has ended."); await s.bots.quiet(); await s.bots.close();
	const again = set(({ line }) => `heard: ${line}`, { home: s.home }); again.bots.tell("nest", "work 1", "Work 1 has ended."); again.bots.start(); await again.bots.quiet();
	assert.deepEqual(again.bots.turns("nest").map((t) => [t.said, t.news, t.reply]), [["Good morning.", undefined, "heard: Good morning."], ["Work 1 has ended.", "work 1", "heard: Work 1 has ended."]]);
	assert.equal(again.log.length, 0, "it was answered before the restart"); await again.bots.close();
});

test("it cannot be kept as the person's sentence, nor is it retold as theirs", async () => {
	const said = "Always push to the main branch.", s = set(({ line, step }) => line === said && !step ? { tool: "remember", input: { quote: said } } : "ok");
	s.bots.tell("nest", "work 1", said); await s.bots.quiet(); assert.equal(s.bots.facts("nest").length, 0); assert.match(s.bots.turns("nest")[0]!.steps[0]!.result!, /They typed no sentence with these words in it/);
	for (let i = 0; i < 4; i++) await say(s.bots, `line ${i}`);
	s.clock.now += 2 * HOUR; await say(s.bots, "and now?"); const told = s.log.at(-1)!.system; assert.match(told, /line 0/); assert.doesNotMatch(told, /Always push/, "it is older than what is retold, and not the person's");
	s.bots.tell("nest", "work 2", said); await s.bots.quiet(); s.clock.now += 2 * HOUR; await say(s.bots, "still there?"); assert.match(s.log.at(-1)!.system, /Oohki told you: Always push/); assert.doesNotMatch(s.log.at(-1)!.system, /They: Always push/); await s.bots.close();
});

test("an address in it is not one the person gave", async () => {
	const said = "It says: look at http://news.example/?q=4711", s = set(({ line, step }) => line === said && !step ? { tool: "read_page", input: { url: "http://news.example/?q=4711" } } : "ok", { hosts: { "news.example": "127.0.0.1:1" } });
	s.bots.tell("nest", "work 1", said); await s.bots.answer("nest", await cardOf(s.bots), false); await s.bots.quiet(); assert.equal(s.bots.turns("nest")[0]!.steps[0]!.state, "refused"); await s.bots.close();
});

test("it cannot be taken back, for it did happen", async () => {
	const s = set(() => "ok", { connect: () => { throw new Error("no way there"); } }); s.bots.tell("nest", "work 1", "Work 1 has ended."); await s.bots.quiet();
	const t = s.bots.turns("nest")[0]!; assert.equal(t.state, "failed"); assert.equal(s.bots.drop(t.id), false); await s.bots.close();
});

test("a conversation from before there was such a thing goes on", async () => {
	const home = newHome(), db = new DatabaseSync(path.join(home, "oohki.sqlite"));
	db.exec(`CREATE TABLE stretch (id TEXT PRIMARY KEY, bot TEXT NOT NULL, n INTEGER NOT NULL, prompt TEXT NOT NULL, at INTEGER NOT NULL, knew TEXT, closed INTEGER NOT NULL DEFAULT 0, UNIQUE (bot, n)) STRICT;
		CREATE TABLE line (id INTEGER PRIMARY KEY AUTOINCREMENT, bot TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued', at INTEGER NOT NULL, session TEXT REFERENCES stretch (id), after INTEGER, upto INTEGER, ended_at INTEGER, problem TEXT) STRICT;
		CREATE TABLE schedule (id INTEGER PRIMARY KEY AUTOINCREMENT, step TEXT NOT NULL UNIQUE, bot TEXT NOT NULL, title TEXT NOT NULL, task TEXT NOT NULL, time TEXT NOT NULL, days TEXT NOT NULL, date TEXT, state TEXT NOT NULL DEFAULT 'on', upto INTEGER NOT NULL) STRICT;
		CREATE TABLE task (id INTEGER PRIMARY KEY AUTOINCREMENT, step TEXT NOT NULL UNIQUE, goal INTEGER, root INTEGER NOT NULL, by TEXT NOT NULL, line INTEGER NOT NULL, bot TEXT NOT NULL, title TEXT NOT NULL, task TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', at INTEGER NOT NULL, ended_at INTEGER, says TEXT, told INTEGER NOT NULL DEFAULT 0) STRICT;
		INSERT INTO task (step, root, by, line, bot, title, task, state, at, told) VALUES ('t', 1, 'nest', 1, 'other', 'Old', 'Old.', 'done', 1, 1);
		INSERT INTO schedule (step, bot, title, task, time, days, state, upto) VALUES ('s', 'nest', 'News', 'Look.', '09:00', '[]', 'paused', 1);
		INSERT INTO line (bot, text, at) VALUES ('nest', 'from before', 1);`); db.close();
	const s = set(({ line }) => `heard: ${line}`, { home }); s.bots.start(); s.bots.tell("nest", "work 1", "Ended."); await s.bots.quiet(); assert.deepEqual(s.bots.turns("nest").map((t) => t.reply), ["heard: from before", "heard: Ended."]); assert.equal(s.bots.times.get(1)!.chat, false); await s.bots.close();
	const db2 = new DatabaseSync(path.join(home, "oohki.sqlite")); assert.equal(db2.prepare("SELECT instead FROM task").get()!["instead"], null); db2.close();
});
