// The person's folders that a goal is worked on from: agreed to with it by one yes, for reading, and shut again with it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { newHome, until, type Call } from "./scripted.ts";
import { begin, crew, give, plan, WAIT, type Crew } from "./team.ts";

/** A person with some folders, and Oohki's own beside them. */
const person = () => { const at = fs.realpathSync(newHome()); for (const d of ["Docs/plans", "Work", "Private", "Library/Mail", ".ssh"]) fs.mkdirSync(path.join(at, d), { recursive: true }); for (const d of ["Docs", "Docs/plans", "Work", "Private"]) fs.writeFileSync(path.join(at, d, "a.txt"), `in ${d}`); return at; };
const read = (at: string): Call => ({ tool: "read_file", input: { path: at } }), write = (at: string): Call => ({ tool: "write_file", input: { path: at, content: "x" } });
const steps = (c: Crew, bot: string) => c.bots.turns(bot).flatMap((t) => t.steps).map((s) => `${s.tool} ${s.state}`);

test("one yes opens them to all who are in on it, to read and not to change, until the goal ends; what the Bot was given itself stays", async () => {
	const at = person(), c = crew({ person: at }), docs = path.join(at, "Docs"), look = plan([read(path.join(docs, "plans/a.txt")), read("~/Work/a.txt"), WAIT]);
	c.bots.say("chief", plan([begin({ folders: ["~/Docs", docs, "~/Work/"], team: [{ name: "Builder" }] }), read("~/Docs/a.txt"), give("Builder", look)])); await c.yes(); await until(() => c.bots.turns("builder").at(-1)?.steps.some((s) => s.tool === "wait" && s.state === "running"));
	assert.deepEqual(c.goal().folders, [docs, path.join(at, "Work")]); assert.deepEqual(steps(c, "builder"), ["read_file done", "read_file done", "wait running"], "nobody was asked again"); assert.deepEqual(steps(c, "chief"), ["begin_goal done", "read_file done", "give_task done"]); assert.match(c.bots.turns("builder")[0]!.said, /You all can read in \S+Docs, \S+Work until it ends, and change nothing there\./); assert.match(c.bots.team!.told("chief"), /You all can read in/);
	assert.deepEqual([c.bots.reaches("builder", docs)?.own, c.bots.reaches("writer", docs), c.bots.reaches("builder", path.join(at, "Private"))], [false, undefined, undefined], "not to one that is not in on it, and nothing beside them"); assert.deepEqual(c.bots.opened("builder"), []); assert.deepEqual([...c.bots.placeOf("builder").opened()], [...c.goal().folders, path.join(fs.realpathSync(c.home), "pictures/chief")]);
	assert.equal(c.bots.team!.stop(1), true); assert.equal(c.bots.reaches("builder", docs), undefined); await c.bots.quiet(); await c.bots.close();
});

test("changing something there is still a card of its own", async () => {
	const at = person(), c = crew({ person: at }); c.bots.say("chief", plan([begin({ folders: ["~/Docs"] }), give("Builder", plan([write(path.join(at, "Docs/new.txt"))]))])); await c.yes(); await c.yes("builder", false); await c.bots.quiet(); assert.deepEqual(steps(c, "builder"), ["write_file refused"]); assert.equal(fs.existsSync(path.join(at, "Docs/new.txt")), false); await c.bots.close();
});

test("what is never opened is not opened like this either: the chief hears why, and the person is not asked", async () => {
	const at = person(), c = crew({ person: at }), own = c.bots.filesOf("chief"); fs.symlinkSync(path.join(at, "Private"), path.join(own, "mine"));
	const t = await c.say("chief", plan([["~"], ["~/Library/Mail"], ["~/.ssh"], ["~/Nothing"], [c.home], ["mine"], [own], ["~/Docs", "~/Docs/a.txt"], Array.from({ length: 11 }, () => "~/Docs")].map((folders) => begin({ folders }))));
	assert.deepEqual([...new Set(t.steps.map((s) => s.state))], ["failed"]); for (const [i, why] of [/^~: This is never opened as a whole/, /never opened/, /never opened/, /^~\/Nothing: There is no such folder/, /never opened/, /you work in/, /you work in/, /a\.txt: There is no such folder/, /10 folders/].entries()) assert.match(t.steps[i]!.result!, why); assert.equal(c.bots.team!.goals().length, 0); await c.bots.close();
});

test("they stay open over a restart; a goal from before there were any has none", async () => {
	const at = person(), home = newHome(), c = crew({ home, person: at }); c.bots.say("chief", plan([begin({ folders: ["~/Docs"], hours: 9 }), give("Builder", plan([WAIT]))])); await c.yes(); await until(() => c.bots.turns("builder").length); await c.bots.close();
	const later = crew({ home, person: at }); assert.ok(later.bots.reaches("builder", path.join(at, "Docs"))); await later.bots.close(); const db = new DatabaseSync(path.join(home, "oohki.sqlite")); db.exec("ALTER TABLE goal DROP COLUMN folders"); db.close();
	const old = crew({ home, person: at }); assert.deepEqual(old.goal().folders, []); assert.equal(old.bots.reaches("builder", path.join(at, "Docs")), undefined); await old.bots.close();
});

test("a goal from when one could have repositories is still read, and another is begun beside it", async () => {
	const home = newHome(), c = crew({ home }); c.bots.say("chief", plan([begin()])); await c.yes(); await c.bots.quiet(); await c.bots.close();
	const db = new DatabaseSync(path.join(home, "oohki.sqlite")); db.exec("ALTER TABLE goal ADD COLUMN repos TEXT NOT NULL DEFAULT '[]'; UPDATE goal SET repos = '[\"me/site\"]'"); db.close();
	const later = crew({ home }); assert.equal(later.goal().title, "Games"); later.bots.say("chief", plan([begin({ title: "Another" })])); await later.yes(); await later.bots.quiet(); assert.deepEqual(later.bots.team!.goals().map((g) => g.title), ["Games", "Another"]); await later.bots.close();
});
