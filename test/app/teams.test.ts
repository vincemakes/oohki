// Several teams as the page makes and sees them: a new one with its chief, a name for it, Bots for it, and everything in its own place.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newHome, until } from "../bot/scripted.ts";
import { talker, todo } from "../harness/stand.ts";
import { app, chatOf, connected, ended, lastSaid, type Page } from "./page.ts";

type Said = { role: string; content: unknown }[];
const plan = (...calls: object[]): string => `do: ${JSON.stringify(calls)}`, GOAL = { title: "Games", what: "Small games.", done_when: ["There is a page"], team: [{ name: "Builder", does: "builds" }] };
const does = (m: Said) => { const said = lastSaid(m), n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length; return (JSON.parse(/^do: (\[.*\])$/m.exec(said)?.[1] ?? "[]") as { tool: string; input: object }[])[n] ?? `did: ${said.split("\n")[0]}`; };
const results = (m: Said): string => m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").map((x) => String(x.content)).join("\n");
const HOME = { name: "Home", chief: "Nest", colour: "green" } as const, BUILDER = { name: "Builder", does: "builds", colour: "blue" } as const;
const cardOf = (p: Page, id: number) => until(() => p.turns.get(id)?.steps.find((s) => s.card));

test("a new team has a chief who can lead at once; the page hears of the chief first, and a page opened later sees the same", async () => {
	const tools: string[] = [], a = await connected((m, given) => { tools.push(given); return does(m); }), p = await a.page(); assert.deepEqual(p.state().teams.map((x) => [x.id, x.name]), [["oohki", ""]]);
	const { id } = await a.ask("team", HOME); assert.equal(id, "nest"); await until(() => p.events.some((x) => x.type === "team")); const [bot, team] = p.events.filter((x) => x.type === "bot" || x.type === "team"); assert.ok(bot?.type === "bot" && team?.type === "team");
	assert.deepEqual([bot.bot.id, bot.bot.team, bot.bot.colour, bot.bot.does, team.team], ["nest", "nest", "green", "", { id: "nest", name: "Home" }]); await ended(p, (await a.ask("say", { bot: id, text: "Hello." })).id); for (const t of ["begin_goal", "hire_bot", "set_model", "give_task"]) assert.match(tools.at(-1)!, new RegExp(`"${t}"`));
	const mine = (await a.ask("hire", { ...BUILDER, team: id })).id, first = (await a.ask("hire", BUILDER)).id; assert.deepEqual([a.oohki.who(mine).team, a.oohki.who(first).team, a.oohki.who(mine).name, a.oohki.who(first).name], ["nest", "oohki", "Builder", "Builder"], "a name is only taken in its own team");
	const { ids } = await a.ask("post", { team: id, text: "@Builder Hello." }); await ended(p, ids[0]!); await a.ask("post", { text: "Good morning." }); await until(() => chatOf(p).posts.length === 2); assert.deepEqual(chatOf(p, id).posts.map((x) => x.kind === "said" ? x.to.map((y) => y.bot).join() : x.kind), [mine, "answer"]);
	const later = await a.page(); assert.deepEqual(later.state().teams.map((x) => [x.id, x.name, x.chat.posts.length]), [["oohki", "", 2], ["nest", "Home", 2]]); assert.deepEqual(later.state().bots.map((b) => b.id).slice(0, 2), ["oohki", "nest"]); assert.deepEqual((await a.ask("posts", { team: id, before: chatOf(p, id).posts[1]!.id })).posts.map((x) => x.kind), ["said"]); await a.close();
});

test("two chiefs are never called the same, and what does not fit makes nothing", async () => {
	const a = await app(); await a.ask("hire", BUILDER); assert.equal((await a.ask("team", HOME)).status, 200); const no = async (body: object) => { const r = await a.ask("team", { ...HOME, ...body } as never); return [r.status, r.error?.message]; };
	assert.deepEqual(await no({ chief: " oohki " }), [400, "There is a Bot called oohki already."]); assert.deepEqual(await no({ chief: "NEST" }), [400, "There is a Bot called NEST already."]); assert.deepEqual(await no({ chief: " " }), [400, "A Bot needs a name."]); assert.deepEqual(await no({ chief: "Juno", colour: "beige" }), [400, "There is no such colour."]); assert.equal((await a.ask("team", { name: "x" } as never)).status, 400); assert.deepEqual(a.oohki.teams.map((x) => x.id), ["oohki", "nest"]);
	const named = (id: string, name: string) => a.ask("change", { id, name, does: "", colour: "pink" }); assert.equal((await named("nest", "Oohki")).status, 400); assert.equal((await named("oohki", "Nest")).status, 400); assert.equal((await named("nest", "Builder")).status, 200, "the Builder there is works for the other"); assert.equal((await named("builder", "Oohki")).status, 400);
	for (const [name, body] of [["hire", BUILDER], ["post", { text: "x" }], ["posts", { before: 9 }], ["nameTeam", { name: "x" }]] as const) assert.deepEqual([(await a.ask(name, { ...body, team: "builder" } as never)).status, (await a.ask(name, { ...body, team: "nobody" } as never)).status], [404, 404], name); await a.close();
});

test("a team can be given another name or none; chiefs stay, and after a restart all is as it was, the oldest first", async () => {
	const a = await app(), p = await a.page(); for (const [name, chief] of [["Home", "Nest"], ["Studies", "Atlas"]] as const) await a.ask("team", { name, chief, colour: "coral" }); await a.ask("hire", { ...BUILDER, team: "atlas" });
	await a.ask("nameTeam", { team: "atlas", name: "  Games\n and more " }); await until(() => p.events.some((e) => e.type === "team" && e.team.id === "atlas" && e.team.name === "Games and more")); assert.match(a.oohki.bots.teamOf("nest")!.told("nest"), /Oohki has the main chat\. The chiefs of the other teams: Atlas \(Games and more\)\./); await a.ask("nameTeam", { team: "oohki", name: "Mine" }); await a.ask("nameTeam", { team: "nest", name: "" });
	assert.equal((await a.ask("dismiss", { bot: "oohki" })).ok, false); assert.equal((await a.ask("change", { id: "atlas", name: "Juno", does: "nothing", colour: "blue" })).ok, true); await a.close();
	const b = await app({ home: a.home }), teams = b.oohki.teams; assert.deepEqual(teams, [{ id: "oohki", name: "" }, { id: "nest", name: "" }, { id: "atlas", name: "Games and more" }], "what has the main chat is no team"); assert.deepEqual(b.oohki.faces().map((f) => [f.id, f.name, f.team]), [["oohki", "Oohki", "oohki"], ["nest", "Nest", "nest"], ["atlas", "Juno", "atlas"], ["builder", "Builder", "atlas"]]);
	assert.equal(b.oohki.bots.list().find((x) => x.id === "atlas")!.role, b.oohki.bots.list().find((x) => x.id === "nest")!.role, "a chief stays one under another name"); assert.equal((await b.ask("dismiss", { bot: "builder" })).ok, true); await b.close();
});

test("each chief has its own goal and its own card: what is chosen on one is not lost to the other, and each goal is stopped for itself", async () => {
	const s = talker(), a = await connected(does, { runners: [s.runner] }), p = await a.page(), on = (model: string) => ({ source: "claude", model }); await a.ask("models", {}); await a.ask("team", HOME); const goals = () => p.events.findLast((e) => e.type === "goals" || e.type === "state")!.goals;
	const begin = plan({ tool: "begin_goal", input: GOAL }), one = await cardOf(p, (await a.ask("say", { text: begin })).id), two = await cardOf(p, (await a.ask("say", { bot: "nest", text: begin })).id);
	assert.ok((await a.ask("connect", { bot: "oohki", card: one.card!, name: "Builder", ...on("opus") })).ok); assert.ok((await a.ask("connect", { bot: "nest", card: two.card!, name: "Builder", ...on("sonnet") })).ok); assert.deepEqual((await a.page()).state().bots.slice(0, 2).map((b) => b.turns[0]!.steps[0]!.plan!.team[0]!.model!.model), ["opus", "sonnet"]);
	assert.deepEqual((await Promise.all([a.ask("answer", { bot: "nest", card: two.card!, yes: true }), a.ask("answer", { bot: "oohki", card: one.card!, yes: true })])).map((x) => x.ok), [true, true]); await until(() => goals().length === 2);
	assert.deepEqual(goals().map((g) => [g.chief, g.team.map((b) => a.oohki.who(b)).map((w) => [w.name, w.team, w.model!.model])]).sort(), [["nest", [["Builder", "nest", "sonnet"]]], ["oohki", [["Builder", "oohki", "opus"]]]]); await a.oohki.bots.quiet();
	const mine = goals().find((g) => g.chief === "nest")!; assert.equal((await a.ask("callOff", { goal: mine.id })).ok, true); await until(() => goals().find((g) => g.id === mine.id)!.state === "stopped"); assert.equal(goals().find((g) => g.chief === "oohki")!.state, "open"); assert.equal((await a.ask("callOff", { goal: 99 })).ok, false); assert.equal((await a.ask("further", { goal: 99 })).ok, false);
	assert.equal(chatOf(p, "nest").posts.at(-1)!.kind, "ended"); assert.ok(!chatOf(p).posts.some((x) => x.kind === "ended")); await a.close();
});

test("a chief puts only its own Bots on another model", async () => {
	const said: string[] = [], a = await connected((m) => { said.push(results(m)); return does(m); }), p = await a.page(); await a.ask("team", HOME); await a.ask("hire", { name: "Ledger", does: "counts", colour: "blue" }); await a.ask("hire", { name: "Cook", does: "cooks", colour: "blue", team: "nest" });
	const { steps } = await ended(p, (await a.ask("say", { bot: "nest", text: plan(...["Ledger", "Oohki", "Cook", "Nest"].map((bot) => ({ tool: "set_model", input: { bot, model: "small" } }))) })).id); assert.deepEqual(steps.map((x) => x.state), ["failed", "failed", "done", "done"]); assert.match(said.at(-1)!, /There is no Bot "Ledger"\./);
	assert.deepEqual(["ledger", "oohki", "cook", "nest"].map((b) => a.oohki.who(b).model?.model), [undefined, undefined, "small", "small"]); await a.close();
});

test("what was kept while there was one chief is read as its own", async () => {
	const a = await app(), file = path.join(a.home, "oohki", "settings.json"); await a.ask("hire", BUILDER); await a.close(); const kept = JSON.parse(fs.readFileSync(file, "utf8")) as object; assert.equal("teams" in kept, false);
	fs.writeFileSync(file, JSON.stringify({ ...kept, picks: { card: "c-1", of: { builder: null } }, cast: {} })); const b = await app({ home: a.home }); assert.deepEqual(b.oohki.teams, [{ id: "oohki", name: "" }]); assert.equal(b.oohki.who("builder").team, "oohki"); await b.ask("team", HOME);
	assert.deepEqual((JSON.parse(fs.readFileSync(file, "utf8")) as { picks: object }).picks, { oohki: { card: "c-1", of: { builder: null } } }); await b.close();
});

test("a team that is deleted takes its Bots along; every page sees it go, and it is not there after a restart", async () => {
	const a = await connected(does), p = await a.page(); await a.ask("team", HOME); const mine = (await a.ask("hire", { ...BUILDER, team: "nest" })).id, { ids } = await a.ask("post", { team: "nest", text: "@Builder Hello." }); await ended(p, ids[0]!); await a.ask("hire", BUILDER);
	const card = await cardOf(p, (await a.ask("say", { bot: "nest", text: plan({ tool: "begin_goal", input: GOAL }) })).id); assert.equal((await a.ask("dismiss", { bot: "nest" })).ok, false, "a card waits"); await a.ask("answer", { bot: "nest", card: card.card!, yes: false }); await a.oohki.bots.quiet();
	assert.equal((await a.ask("dismiss", { bot: "nest" })).ok, true); const left = () => p.events.flatMap((e) => e.type === "left" ? [e.bot] : []); await until(() => left().length === 2); assert.deepEqual(left(), [mine, "nest"], "its chief last: a page never sees a team without one");
	assert.deepEqual([a.oohki.teams.map((x) => x.id), a.oohki.faces().map((f) => f.team)], [["oohki"], ["oohki", "oohki"]]); assert.equal((await a.ask("post", { team: "nest", text: "x" })).status, 404); assert.equal((await a.ask("say", { bot: "nest", text: "x" })).status, 404);
	assert.deepEqual([(await a.ask("team", HOME)).id, a.oohki.teams.map((x) => x.id)], ["nest-2", ["oohki", "nest-2"]], "its name is free again, its conversation is not taken up"); assert.equal(a.oohki.bots.turns("nest-2").length, 0); assert.equal((await a.ask("dismiss", { bot: "nest-2" })).ok, true); await a.close();
	const b = await app({ home: a.home }), { teams, bots } = (await b.page()).state(); assert.deepEqual([teams.map((x) => x.id), bots.map((x) => x.team)], [["oohki"], ["oohki", "oohki"]]); await b.close();
});

test("work that goes from one team to another is seen on both sides, on Claude Code too: what it is, whose it was, its files and the goal that goes along", async () => {
	const s = talker(), a = await connected(does, { runners: [s.runner], reveal: () => {} }), p = await a.page(); await a.ask("team", HOME);
	await a.ask("connect", { bot: "nest", source: "claude", model: "default" }); const begin = await a.ask("say", { bot: "nest", text: `Go.\n${todo({ ours: "begin_goal", input: { ...GOAL, team: [{ name: "Cook", does: "cooks" }] } })}` }); await a.ask("answer", { bot: "nest", card: (await cardOf(p, begin.id)).card!, yes: true }); await ended(p, begin.id); await a.oohki.bots.quiet();
	const cook = a.oohki.faces().find((f) => f.name === "Cook")!.id, given = await a.ask("say", { bot: "nest", text: `Go on.\n${todo({ ours: "give_task", input: { to: "Cook", title: "Soup", task: `Look.\n${plan({ tool: "read_file", input: { path: newHome() } })}`, goal: "g1" } })}` }); await ended(p, given.id); await until(() => a.oohki.bots.turns(cook)[0]?.state === "waiting");
	fs.writeFileSync(path.join(a.oohki.bots.teamOf("nest")!.folder(1), "looked.md"), "x"); fs.writeFileSync(path.join(a.oohki.bots.filesOf("nest"), "own.md"), "y"); const input = { to: "Oohki", title: "A shelf", task: "Twelve were looked at.", goal: "g1", files: ["looked.md", "own.md"] }, step = todo({ ours: "give_task", input }).split("\n").at(-1)!;
	// Its own idea: a card says what would go, to whom.
	const own = await a.ask("say", { bot: "nest", text: `Think.\n${step.replaceAll("Oohki", "\\u004fohki")}` }), asked = await cardOf(p, own.id); assert.deepEqual([asked.hands, asked.place], [{ to: { bot: "oohki", name: "Oohki", colour: "ink" }, title: "A shelf", task: "Twelve were looked at.", goal: "Games", files: asked.hands!.files }, "Oohki: A shelf"]); assert.deepEqual([asked.hands!.files[0], path.basename(asked.hands!.files[1]!)], ["looked.md", "own.md"], "what goes along with the goal is called as it is there");
	await a.ask("answer", { bot: "nest", card: asked.card!, yes: false }); assert.deepEqual((await ended(p, own.id)).steps.map((x) => [x.state, x.hands]), [["refused", undefined]]); assert.equal(a.oohki.bots.teamOn(1)!.chief, "nest");
	// Their word: the name of the team is enough.
	const said = await a.ask("say", { bot: "nest", text: `Let Oohki do it.\n${step}` }), gone = (await ended(p, said.id)).steps[0]!; await a.oohki.bots.quiet(); const there = [...p.turns.values()].find((x) => x.handed)!; assert.ok(there, JSON.stringify(gone)); assert.deepEqual([gone.state, gone.card, gone.hands], ["done", undefined, { to: { bot: "oohki", name: "Oohki", colour: "ink" }, line: there.id, fate: "waits", title: "A shelf", task: "Twelve were looked at.", goal: undefined, files: ["looked.md", "own.md"] }].map((x) => x && JSON.parse(JSON.stringify(x))));
	assert.deepEqual([there.said, there.handed!.by, there.handed!.title, there.handed!.task, there.handed!.goal, there.handed!.files.map((f) => f.said)], ["A shelf", { bot: "nest", name: "Nest", colour: "green" }, "A shelf", "Twelve were looked at.", "Games", ["looked.md", "own.md"]]); assert.doesNotMatch(JSON.stringify({ ...there, reply: "" }), /From Oohki, not from the person/);
	const soup = await until(() => [...p.turns.values()].find((x) => x.given?.moved)); assert.deepEqual([soup.state, soup.given!.moved, soup.given!.title], ["stopped", "Oohki", "Soup"], "it does not say that they have stopped it");
	const goals = () => p.events.findLast((e) => e.type === "goals" || e.type === "state")!.goals; await until(() => goals()[0]!.chief === "oohki"); assert.deepEqual([goals()[0]!.state, goals()[0]!.team], ["open", []]);
	// It is there still when the one who gave it is not.
	assert.equal((await a.ask("dismiss", { bot: "nest" })).ok, true); const later = (await a.page()).state().bots[0]!.turns.find((x) => x.handed)!; assert.equal(later.handed!.title, "A shelf"); await a.close();
});

test("a team that Oohki suggests: the card has both names, and one yes puts it on the page with its chief", async () => {
	const s = talker(), a = await connected(does, { runners: [s.runner] }), p = await a.page(), said = await a.ask("say", { bot: "oohki", text: plan([{ tool: "hire_bot", input: { team: "Books", name: "Ada", does: "Reads for me." } }]) }), card = await cardOf(p, said.id);
	assert.deepEqual([card.place, card.leads], ["Ada", "Books"]); await a.ask("answer", { bot: "oohki", card: card.card!, yes: true }); await ended(p, said.id); await until(() => p.events.some((e) => e.type === "team" && e.team.id === "ada" && e.team.name === "Books") && p.events.some((e) => e.type === "bot" && e.bot.id === "ada" && e.bot.team === "ada")); await a.close();
});
