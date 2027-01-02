// Several teams, each with a chief of its own: what one says, does and is allowed the others never come to know.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Bot, Turn } from "../../src/bot/index.ts";
import { Lines } from "../../src/bot/lines.ts";
import { newHome, until } from "./scripted.ts";
import { begin, BUILDER, CHIEF, crew, give, plan, WAIT, WRITER, type Crew } from "./team.ts";

const JUNO: Bot = { id: "juno", name: "Juno", role: "You help.", team: "juno" }, COOK: Bot = { id: "cook", name: "Cook", role: "You cook.", team: "juno" };
/** Another Builder: a name is only taken in its own team. */
const OTHER: Bot = { id: "builder-2", name: "Builder", role: "You build shelves.", team: "juno" };
const two = (options: Parameters<typeof crew>[0] = {}): Crew => crew({ bots: [CHIEF, BUILDER, WRITER, JUNO, COOK, OTHER], ...options });
const results = (t: Turn): string[] => t.steps.map((s) => s.result ?? "");
const system = (c: Crew, name: string): string => c.log.findLast((a) => a.system.includes(`You are ${name}`))!.system;
const post = async (c: Crew, text: string, chief?: string): Promise<number[]> => { const ids = c.bots.post(text, undefined, chief); await c.bots.quiet(); return ids; };
const chat = (c: Crew, team: string): string[] => c.bots.posts({ team }).map((p) => `${p.by ?? "person"} ${p.kind}`);

test("each chief leads its own Bots, finds them by name and is told of no others but who leads them; so are those who work for it", async () => {
	const c = two(); await c.say("chief", "Hello."); await c.say("juno", "Hello."); await c.say("cook", "Hello.");
	assert.match(system(c, "Oohki"), /There are: Builder \(builds\); Writer \(writes\)\./); assert.match(system(c, "Oohki"), /The chiefs of the teams: Juno\./); assert.doesNotMatch(system(c, "Oohki"), /Cook/);
	assert.match(system(c, "Juno"), /You are the chief of one of the person's teams of Bots\. What is said in the main chat and in the other teams you cannot see, [^]*There are: Cook .*; Builder .*Oohki has the main chat\./); assert.doesNotMatch(system(c, "Juno"), /Writer|Oohki, the chief/);
	assert.match(system(c, "Cook"), /There are: .*Juno, the chief/); assert.doesNotMatch(system(c, "Cook"), /Writer|Oohki, the chief/);
	const t = await c.say("juno", plan([give("Builder", "A shelf."), give("Writer", "A slogan."), give("writer", "By its id.")])), said = results(t);
	assert.match(said[0]!, /^Given to Builder/); for (const x of said.slice(1)) assert.match(x, /There is no Bot "(Writer|writer)"\. There are: Cook .*Builder [^;]*\.$/);
	assert.deepEqual([c.bots.turns("builder").length, c.bots.turns("builder-2").length], [0, 1]); assert.deepEqual([c.bots.turns("chief").length, c.bots.turns("juno").length], [1, 3], "what came of it is told to who gave it"); await c.bots.close();
});

test("a chief of its own can do what the first can, and one that it finds is in its team", async () => {
	const c = two(), id = c.bots.say("juno", plan([{ tool: "hire_bot", input: { name: "Gardener", does: "gardens" } }, give("Gardener", "Water it.")])); await c.yes("juno"); await c.bots.quiet(); assert.match(results(c.bots.turn(id)!)[1]!, /^Given to Gardener/);
	c.bots.say("juno", plan([begin({ team: [{ name: "Cook" }, { name: "Writer", does: "writes menus" }] })])); await c.yes("juno"); await c.bots.quiet();
	assert.deepEqual([c.goal().team, c.bots.teamOn(1)!.chief, c.bots.team!.goals()], [["cook", "writer-of-juno"], "juno", []], "the Writer of the others is none it could have named"); assert.deepEqual(["gardener", "writer-of-juno", "writer"].map((b) => c.bots.chiefOf(b)), ["juno", "juno", "chief"]); await c.bots.close();
});

test("a team chat is its own: who is named there, who hears of it, and what can be recalled", async () => {
	const c = two(); await post(c, "The door code is 4711."); await post(c, "@Builder Paint it blue."); await post(c, "We have guests on Friday.", "juno"); await post(c, "@Builder @Writer A shelf.", "juno");
	assert.deepEqual([c.bots.turns("builder").length, c.bots.turns("builder-2").length, c.bots.turns("writer").length], [1, 1, 0]); assert.deepEqual([chat(c, "chief"), chat(c, "juno")], [["person said", "chief answer", "person said", "builder answer"], ["person said", "juno answer", "person said", "builder-2 answer"]]);
	const heard = JSON.stringify(c.log.filter((a) => a.line.includes("A shelf.")).map((a) => a.request.messages)); assert.match(heard, /guests on Friday/); assert.doesNotMatch(heard, /4711|blue/);
	const recall = async (bot: string, query: string): Promise<string> => results(await c.say(bot, plan([{ tool: "recall", input: { query } }])))[0]!;
	assert.match(await recall("builder", "door code"), /4711/); assert.match(await recall("builder-2", "guests"), /Friday/); for (const bot of ["juno", "cook", "builder-2"]) assert.doesNotMatch(await recall(bot, "door code"), /4711/); assert.doesNotMatch(await recall("chief", "guests on Friday"), /We have guests/);
	const line = c.bots.turns("chief")[0]!.id; assert.doesNotMatch(results(await c.say("juno", plan([{ tool: "recall", input: { line } }])))[0]!, /4711/); assert.throws(() => c.bots.post("Hello", undefined, "cook"), /no team chat/); await c.bots.close();
});

test("a goal is its team's: what was agreed to for it, its folder and its end are nothing to the others", async () => {
	const away = fs.realpathSync(newHome()), c = two(); c.bots.say("chief", plan([begin({ sites: ["example.com"], folders: [away] })])); await c.yes(); await c.bots.quiet(); const goal = c.goal(), folder = c.bots.team!.folder(goal.id);
	assert.deepEqual(["chief", "builder", "juno", "cook"].map((b) => [c.bots.teamOf(b)!.sites(b).length, c.bots.teamOf(b)!.folders(b).length, c.bots.teamOf(b)!.shared(b).length]), [[1, 1, 1], [1, 1, 1], [0, 0, 0], [0, 0, 0]]);
	fs.writeFileSync(path.join(folder, "plan.md"), "secret"); assert.ok(c.bots.reaches("builder", path.join(folder, "plan.md"))); for (const b of ["juno", "cook"]) assert.equal(c.bots.reaches(b, path.join(folder, "plan.md")), undefined);
	const t = await c.say("juno", plan([give("Cook", "Soup.", { goal: goal.code }), { tool: "end_goal", input: { goal: goal.code, checks: [{ met: true, how: "seen" }, { met: true, how: "seen" }] } }])); assert.deepEqual(results(t), ["There is no goal g1.", "There is no goal g1."]); assert.equal(c.goal().state, "open"); assert.doesNotMatch(system(c, "Juno"), /Games/);
	const ids = c.bots.post("@Cook Soup.", goal.id, "juno"); await c.bots.quiet(); assert.deepEqual([c.bots.saidAt(c.bots.posts({ team: "juno" })[0]!.id)[0]!.goal, c.bots.turn(ids[0]!)!.state], [null, "done"], "nor can it be asked for there"); assert.equal(c.bots.teamOn(1)!.stop(1), true); assert.deepEqual(chat(c, "chief").at(-1), "person ended"); assert.equal(chat(c, "juno").includes("person ended"), false); await c.bots.close();
});

test("after a restart every one is where it was, and what was under way in each team goes on there", async () => {
	const c = two(); c.bots.say("chief", plan([give("Builder", plan([WAIT]))])); c.bots.say("juno", plan([give("Cook", plan([WAIT]))])); await until(() => ["builder", "cook"].every((b) => c.bots.turns(b)[0]?.steps.length)); await c.bots.close();
	const d = two({ home: c.home }); assert.deepEqual([d.bots.chiefs, ["builder", "cook", "builder-2"].map((b) => d.bots.chiefOf(b))], [["chief", "juno"], ["chief", "juno", "juno"]]); d.bots.start(); for (const b of ["builder", "cook"]) { const line = await until(() => d.bots.turns(b)[0]?.state === "working" || d.bots.turns(b)[0]?.state === "waiting" || d.bots.turns(b)[0]?.state === "done" ? d.bots.turns(b)[0] : undefined); await d.bots.stop(b, line.id); }
	await d.bots.quiet(); for (const [chief, other] of [["chief", "Cook"], ["juno", "Builder"]] as const) { const told = d.bots.turns(chief).at(-1)!; assert.match(told.news!, /^tasks/); assert.doesNotMatch(told.said, new RegExp(other)); }
	d.bots.change("cook", { name: "Chef", role: "You cook." }); await d.bots.close(); const e = two({ home: c.home }); assert.equal(e.bots.chiefOf("cook"), "juno", "another name is no other team"); await e.bots.close();
});

test("of a task that stands still, and of one that had ended when Oohki went down, its own chief is told, and by whom it was done", async () => {
	const away = { code: "network" }, c = two({ down: away }); await c.say("juno", plan([give("Cook", plan([{ tool: "refuse", input: away }]))])); c.bots.say("juno", plan([give("Builder", plan([WAIT]))])); await until(() => c.bots.turns("juno")[1]?.state === "done" && c.bots.turns("builder-2")[0]?.steps.length); await c.bots.close();
	const db = new DatabaseSync(path.join(c.home, "oohki.sqlite")); db.exec("UPDATE task SET state = 'done', says = 'A shelf.', ended_at = 1 WHERE bot = 'builder-2'"); db.close(); const d = two({ home: c.home, down: away }), told = (): string[] => d.bots.turns("juno").slice(2).map((t) => t.said); d.bots.start(); await until(() => told().length === 1); assert.match(told()[0]!, /which you gave to Builder, is done\. It says:\nA shelf\./);
	await d.bots.quiet(); assert.equal(d.bots.turns("cook")[0]!.state, "failed"); d.bots.look(); d.clock.now += 6 * 60_000; d.bots.look(); await until(() => told().length === 2); assert.match(told()[1]!, /which you gave to Cook, stands still since .*: it could not go on: its model service cannot be reached\./); await d.bots.quiet(); assert.equal(d.bots.turns("chief").length, 0); await d.bots.close();
});

test("one that was let go still belongs where it was, and its name says so", async () => {
	const c = two(); await post(c, "@Cook Soup.", "juno"); assert.deepEqual(c.bots.dismiss("cook"), ["cook"]); assert.deepEqual([c.bots.chiefOf("cook"), c.bots.nameOf("cook")], ["juno", "Cook"]); assert.equal(chat(c, "juno").length, 2); await c.bots.close();
});

test("with its chief a team goes, all of it or nobody: not while one is at work or a goal is open, and never the first", async () => {
	const c = two(), there = () => c.bots.list().map((b) => b.id).sort(), all = there(); assert.deepEqual(c.bots.dismiss("chief"), []); const busy = c.bots.say("cook", plan([WAIT])); await until(() => c.bots.turns("cook")[0]?.steps.length); assert.deepEqual(c.bots.dismiss("juno"), [], "one of them is at work"); await c.bots.stop("cook", busy); await c.bots.quiet();
	c.bots.say("juno", plan([begin({ team: [{ name: "Cook" }] })])); await c.yes("juno"); await c.bots.quiet(); const goal = c.bots.teamOf("juno")!.goals()[0]!; assert.equal(goal.state, "open"); assert.deepEqual([c.bots.dismiss("juno"), c.bots.dismiss("cook")], [[], []], "a goal is open"); assert.deepEqual(there(), all, "nobody has gone"); c.bots.teamOf("juno")!.stop(goal.id); await c.bots.quiet();
	await post(c, "Soup.", "juno"); const gone = c.bots.dismiss("juno"); assert.deepEqual([gone.length, gone.at(-1)], [3, "juno"]); assert.deepEqual([c.bots.chiefs, there()], [["chief"], all.filter((b) => !gone.includes(b))]); assert.ok(gone.every((b) => fs.existsSync(path.join(c.home, "dismissed", b, "bot.json")) && !c.bots.isFree(b)));
	assert.deepEqual([c.bots.chiefOf("cook"), c.bots.teamOf("cook"), c.bots.teamOn(goal.id)], ["juno", undefined, undefined], "what they left is not the first team's"); await post(c, "Good morning."); await c.bots.close();
	const d = crew({ home: c.home }); assert.deepEqual([d.bots.chiefs, chat(d, "chief")], [["chief"], ["person said", "chief answer"]]); assert.equal(d.bots.team!.goals().length, 0); await d.bots.close();
});

test("what is there from before there were several teams is the first one's", async () => {
	const c = crew(); await post(c, "Not before Friday."); await c.bots.close(); const file = path.join(c.home, "oohki.sqlite"), db = new DatabaseSync(file); db.exec("ALTER TABLE post DROP COLUMN team"); db.close(); assert.doesNotMatch(fs.readFileSync(path.join(c.home, "bots", "builder", "bot.json"), "utf8"), /team/);
	const d = two({ home: c.home }); assert.deepEqual([chat(d, "chief"), chat(d, "juno")], [["person said", "chief answer"], []]); assert.equal(d.bots.chiefOf("builder"), "chief"); await d.bots.close();
	const lines = new Lines(file, { first: "chief", of: () => "chief" }); assert.deepEqual(lines.posts().map((p) => p.team), ["chief", "chief"]); lines.close();
});

const founding = (options: Parameters<typeof crew>[0] = {}): Crew => { const names = new Map<string, string>(), c: Crew = crew({ named: (id) => names.get(id) ?? "", found: ({ team, name }) => { const id = name.toLowerCase(); names.set(id, team); return c.bots.create({ id, name, role: "You help.", team: id }); }, ...options }); return c; };
const team = (more: object = {}) => ({ tool: "hire_bot", input: { team: "Games", name: "Nora", does: "Makes games.", ...more } });
test("the main chat can suggest a team: one yes makes it with its chief, and the work it is for goes there without another; asked again, there is still one", async () => {
	const c = founding(); const id = c.bots.say("chief", plan([team(), give("Nora", "A game with birds.")])); await c.yes(); await c.bots.quiet(); const [made, over] = results(c.bots.turn(id)!); assert.match(made!, /^They said yes\. The team is there, and Nora leads it\./); assert.match(over!, /^Handed over to Nora\./);
	assert.deepEqual([c.bots.chiefs, c.bots.chiefOf("nora")], [["chief", "nora"], "nora"]); for (const again of [team(), team({ name: "Max" }), team({ team: "Birds" }), { tool: "hire_bot", input: { name: "Nora", does: "Makes games." } }]) assert.match(results(await c.say("chief", plan([again])))[0]!, /^Nora \(Games\) is there, and leads a team\.$/);
	const t = await c.say("chief", plan([team({ team: "Books", name: "builder" })])); assert.match(results(t)[0]!, /You have a Bot called Builder yourself/); assert.equal(c.bots.list().length, 4);
	c.bots.say("chief", plan([team({ team: "Books", name: "Ada" })])); await c.yes("chief", false); await c.bots.quiet(); assert.equal(c.bots.list().length, 4, "they said no"); await c.bots.close();
});

test("that a team is there is no yes to give it work, and a team's chief cannot make another", async () => {
	const c = founding(); c.bots.say("chief", plan([team()])); await c.yes(); await c.bots.quiet(); c.bots.say("chief", `Go on.\n${plan([{ tool: "hire_bot", input: { team: "Games", name: "Nora", does: "x" } }, give("Nora", "A game.")]).replaceAll("Nora", "\\u004eora").replaceAll("Games", "\\u0047ames")}`); const card = await until(() => c.bots.turns("chief").at(-1)!.steps.find((s) => s.card)); assert.equal(card.tool, "give_task"); await c.yes("chief", false);
	await c.say("nora", "Hello."); const tools = (name: string) => JSON.stringify(c.log.findLast((a) => a.system.startsWith(`You are ${name}`))!.request.tools!.find((x) => x.name === "hire_bot")); assert.doesNotMatch(tools("Nora"), /"team"|Or a team/); assert.match(tools("Oohki"), /"team"/); await c.bots.close();
});

test("the main chat is told what it may do with teams, its own Bots that they have no chat, and a chief who has the main chat", async () => {
	const c = two(); for (const bot of ["chief", "builder", "juno", "cook"]) await c.say(bot, "Hello."); assert.match(system(c, "Oohki"), /You have the person's main chat[^]*The chiefs of the teams: Juno\./); assert.match(system(c, "Juno"), /Oohki has the main chat\.\n|Oohki has the main chat\.$/m);
	for (const own of ["Oohki", "Builder"]) assert.doesNotMatch(system(c, own), /team chat too/); for (const its of ["Juno", "Cook"]) assert.match(system(c, its), /team chat too/); await c.bots.close();
});
