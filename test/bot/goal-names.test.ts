// What a goal is called among Bots: a few letters and digits. A number is what tasks, questions and lines have too.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Lines, newCode } from "../../src/bot/lines.ts";
import { begin, crew, give, plan } from "./team.ts";
import { newHome } from "./scripted.ts";

test("a goal is called by letters and digits, so is its folder, and a Bot names it so", async () => {
	for (let i = 0; i < 500; i++) assert.match(newCode(), /^(?=.*\d)(?=.*[a-z])[2-9b-df-hj-km-np-tv-z]{4}$/);
	const home = newHome(), c = crew({ home, codes: newCode }); c.bots.say("chief", plan([begin()])); await c.yes(); await c.bots.quiet(); const [goal] = c.bots.team!.goals(), { code } = goal!;
	assert.match(code, /^[a-z2-9]{4}$/); assert.equal(c.bots.team!.folder(goal!.id), path.join(fs.realpathSync(home), "goals", code)); assert.ok(fs.existsSync(c.bots.team!.folder(goal!.id)));
	const told = c.bots.turns("chief")[0]!.steps[0]!.result!; assert.ok(told.includes(`Goal ${code} is begun`), told); assert.doesNotMatch(told, /[Gg]oal 1\b/);
	const t = await c.say("chief", plan([give("Builder", "Write it.", { goal: ` Goal ${code.toUpperCase()} ` }), give("Builder", "Write it.", { goal: "1" })])); assert.equal(c.bots.team!.tasksFor(goal!.id).length, 1); assert.match(t.steps[1]!.result!, /^There is no goal 1\./); await c.bots.close();
});

test("one from before keeps its number for a name, and none is given twice", () => {
	const file = path.join(newHome(), "oohki.sqlite"), names = ["b2b2", "b2b2", "c3c3"], lines = new Lines(file, undefined, () => names.shift()!), goal = (step: string): string => lines.beginGoal({ step, line: lines.add("chief", "Go.", 1).id, title: "Games", what: "", doneWhen: [], team: [], at: 1, most: 1, until: null, sites: [], folders: [], instead: null }).code;
	assert.deepEqual([goal("a"), goal("b")], ["b2b2", "c3c3"]); lines.close(); const db = new DatabaseSync(file); db.exec("ALTER TABLE goal DROP COLUMN code"); db.close();
	const again = new Lines(file); assert.deepEqual(again.goals("chief").map((g) => g.code), ["1", "2"]); again.close();
});
