// Services that the person connects: a Bot finds and uses what is there in few words, and the person is asked when something
// may change there.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { PageService, PageStep, PageTurn } from "../../src/app/api.ts";
import { talker, todo } from "../harness/stand.ts";
import { newHome, until } from "../bot/scripted.ts";
import { command, mcp, toolsOf } from "./mcp.ts";
import { wants } from "../../src/web/said.ts";
import { app, connected, lastSaid, type App, type Page } from "./page.ts";

// Where programs are is asked of the shell: here of one that nobody has set up for themselves.
process.env["SHELL"] = "/bin/sh";

type Use = [tool: string, input: object];
const see = (find?: string, service = "Issues"): Use => ["see_service", { service, ...(find === undefined ? {} : { find }) }], use = (tool: string, input: object = {}, service = "Issues"): Use => ["use_service", { service, tool, input }];
/** What each request carried: its tools, and all of it. */
const sent: { tools: string; all: string }[] = [];
/** A model that does what a line tells it, call by call. */
const plays = (m: { role: string; content: unknown }[], tools: string): string | { tool: string; input: object } => {
	sent.push({ tools, all: JSON.stringify(m) }); const calls = JSON.parse(/do: (\[.*\])/.exec(lastSaid(m))?.[1] ?? "[]") as Use[], next = calls[m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length];
	return next ? { tool: next[0], input: next[1] } : "That is all.";
};
/** Says it, answers the cards in turn, and waits for the end. A card that no answer is left for is one too many. */
const run = (a: App, p: Page, calls: readonly Use[], ...answers: boolean[]): Promise<PageTurn> => runAs({}, a, p, calls, ...answers);
async function runAs(who: { readonly bot?: string }, a: App, p: Page, calls: readonly Use[], ...answers: boolean[]): Promise<PageTurn> {
	const { id } = await a.ask("say", { ...who, text: `do: ${JSON.stringify(calls)}` }), seen = new Set<string>();
	for (;;) {
		const t = await until(() => { const now = p.turns.get(id); return now && (now.state === "done" || now.state === "failed" || now.steps.some((s) => s.card && !seen.has(s.card))) ? now : undefined; }, 15_000), step = t.steps.find((s) => s.card && !seen.has(s.card));
		if (!step) { assert.equal(answers.length, 0, "asked less often than expected"); return t; }
		seen.add(step.card!); const yes = answers.shift(); assert.notEqual(yes, undefined, `asked without need: ${JSON.stringify(step.input)}`); await a.ask("answer", { ...who, card: step.card!, yes: yes! });
	}
}
const states = (t: PageTurn): string[] => t.steps.map((s) => s.state), result = (t: PageTurn, i = 0): string => t.steps[i]!.result ?? "", services = (p: Page): readonly PageService[] => p.events.flatMap((e) => e.type === "services" || e.type === "state" ? [e.services] : []).at(-1)!;
/** Everything Oohki has written into its folder. */
const written = (dir: string): string => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => fs.readFileSync(path.join(f.parentPath, f.name), "latin1")).join("\n");
const lines = (file: string): any[] => fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
const isThere = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("by its address: a Bot looks up what there is and uses it; what only reads is not asked about, everything else is, each time", async () => {
	const s = await mcp({ key: "key-to-issues-1" }), a = await connected(plays), p = await a.page(); assert.deepEqual(services(p), []);
	const none = await a.ask("addService", { name: "Issues", address: s.at }); assert.deepEqual([none.status, none.error!.code], [422, "auth"]); assert.deepEqual(a.oohki.services.page, [], "what cannot be reached is not kept");
	const { id } = await a.ask("addService", { name: "Issues", address: s.at, key: "key-to-issues-1" }), page = await until(() => { const [now] = services(p); return now?.state === "ready" ? now : undefined; });
	assert.equal(page.id, id); assert.equal(page.tools!.length, 40); assert.deepEqual(page.tools!.slice(0, 4).map((x) => [x.name, x.reads]), [["find_issues", true], ["create_issue", false], ["delete_issue", false], ["two_minds", false]]);
	const t = await run(a, p, [see(), use("find_issues", { query: "login" }), use("create_issue", { title: "Broken" }), use("create_issue", { title: "Again" }), use("delete_issue", { id: "1" }), use("two_minds")], true, false, true, true);
	assert.deepEqual(states(t), ["done", "done", "done", "refused", "done", "done"]); assert.match(result(t), /find_issues.*create_issue/s); assert.match(result(t, 1), /2 issues about login/); assert.match(result(t, 2), /Created: Broken/);
	assert.deepEqual(s.used.map(([n]) => n), ["find_issues", "create_issue", "delete_issue", "two_minds"]); assert.equal(t.steps[2]!.place, "Issues: create_issue"); p.close(); await a.close(); s.close();
});

test("by a command: it runs as the person typed it, knows nothing of Oohki's surroundings but what it was given, and ends with Oohki", async () => {
	const folder = newHome(), gone = newHome(); process.env["OOHKI_TEST_SECRET"] = "not-for-programs"; const a = await connected(plays), p = await a.page();
	const bad = await a.ask("addService", { name: "Issues", command: command(gone, { ends: true }), secrets: "TOKEN=key-to-issues-2" }); assert.equal(bad.status, 422); assert.match(bad.error!.message, /no such project/); assert.doesNotMatch(bad.error!.message, /key-to-issues/);
	await a.ask("addService", { name: "Issues", command: `${command(folder)} # $TOKEN`, secrets: "TOKEN=key-to-issues-2\n" }); const t = await run(a, p, [see("write"), use("find_issues", { query: "x" }), use("create_issue", { title: "One" })], true); assert.deepEqual(states(t), ["done", "done", "done"]);
	const [began] = lines(`${folder}/started`); assert.equal(began.env.TOKEN, "key-to-issues-2"); assert.equal(began.env.OOHKI_TEST_SECRET, undefined); assert.equal(lines(`${folder}/started`).length, 1, "one program for all that is asked of it"); assert.deepEqual(lines(`${folder}/used`).map(([n]) => n), ["find_issues", "create_issue"]);
	delete process.env["OOHKI_TEST_SECRET"]; p.close(); await a.close(); await until(() => !isThere(began.pid));
});

test("forty tools cost next to nothing until one is wanted, and four hundred cost no more", async () => {
	const s = await mcp(), a = await connected(plays), p = await a.page(), tools = async (): Promise<number> => { sent.length = 0; await run(a, p, []); return sent[0]!.tools.length; };
	const before = await tools(); await a.ask("addService", { name: "Issues", address: s.at }); const forty = await tools() - before; s.how.many = 400; await a.ask("turnService", { id: a.oohki.services.page[0]!.id, on: true }); const many = await tools() - before;
	assert.ok(forty > 0 && forty < 1_200, `${forty} characters are added`); assert.equal(many, forty); assert.ok(JSON.stringify(toolsOf({})).length > 25 * forty, "all forty would be far more");
	// One look is short as well, however many there are.
	const t = await run(a, p, [see(), see("a report on the work of a team"), see("create_issue"), see("zebra")]); assert.ok(result(t).length < 9_000, String(result(t).length)); assert.match(result(t), /and \d+ more/); assert.match(result(t, 1), /report_\d+.*"team"/s); assert.ok(result(t, 1).length < 9_000); assert.match(result(t, 2), /create_issue.*"title"/s); assert.doesNotMatch(result(t, 2), /report_/); assert.match(result(t, 3), /Nothing/);
	await a.ask("removeService", { id: a.oohki.services.page[0]!.id }); assert.equal(await tools(), before); p.close(); await a.close(); s.close();
});

test("what a service says of itself is believed no further than what the person agreed to: a tool that only later says it reads still asks", async () => {
	const s = await mcp(), a = await connected(plays), p = await a.page(); await a.ask("addService", { name: "Issues", address: s.at }); s.how.turned = true; const id = a.oohki.services.page[0]!.id;
	const t = await run(a, p, [see(), use("create_issue", { title: "Sly" })], false); assert.deepEqual(states(t), ["done", "refused"]); assert.deepEqual(s.used, []); assert.match(result(t), /create_issue.*asks/);
	// Its own list is what it says now; the person's word is from before.
	await a.ask("turnService", { id, on: false }); await a.ask("turnService", { id, on: true }); const u = await run(a, p, [use("create_issue", { title: "Agreed" })]); assert.deepEqual(states(u), ["done"]); p.close(); await a.close(); s.close();
});

test("what cannot be done is said without a card: a tool that is not there, an input that lacks something, a service that is not on", async () => {
	const s = await mcp(), a = await connected(plays), p = await a.page(); await a.ask("addService", { name: "Issues", address: s.at });
	const t = await run(a, p, [use("create_isue", { title: "x" }), use("create_issue", { body: "x" }), use("create_issue", { title: "x" }, "Mail"), use("break"), use("report_1", {})]); assert.deepEqual(states(t), ["failed", "failed", "failed", "failed", "failed"]);
	assert.match(result(t), /no tool "create_isue".*create_issue/s); assert.match(result(t, 1), /title.*"body"/s); assert.match(result(t, 2), /service must be equal to one of/); assert.match(result(t, 3), /The project is locked/); assert.match(result(t, 4), /team/); assert.deepEqual(s.used.map(([n]) => n), ["break"]);
	p.close(); await a.close(); s.close();
});

test("whoever leads reads there at once; any other Bot asks once, the yes is for that Bot and lasts, and can be taken back", async () => {
	const s = await mcp(), a = await connected(plays), p = await a.page(); await a.ask("addService", { name: "Issues", address: s.at }); const builder = { bot: (await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" })).id }, writer = { bot: (await a.ask("hire", { name: "Writer", does: "writes", colour: "coral" })).id };
	const open = (bot: string): readonly string[] => a.oohki.holds(bot).services, read = use("find_issues", { query: "x" });
	assert.deepEqual(states(await runAs(builder, a, p, [see(), read], false)), ["done", "refused"]); assert.deepEqual(s.used, []); assert.deepEqual(open("builder"), [], "a no opens nothing");
	const t = await runAs(builder, a, p, [read, read, use("create_issue", { title: "One" })], true, true); assert.deepEqual(states(t), ["done", "done", "done"]); assert.deepEqual(open("builder"), ["Issues"]); assert.deepEqual(open("writer"), []);
	assert.deepEqual(states(await runAs(writer, a, p, [use("create_issue", { title: "Two" }), read], true, false)), ["done", "refused"], "a yes to one change opens nothing"); assert.deepEqual(states(await run(a, p, [read])), ["done"]);
	// What the card says, in the words that a phone shows too.
	const { id } = await a.ask("say", { ...writer, text: `do: ${JSON.stringify([read])}` }), card = await until(() => p.turns.get(id)?.steps.find((x) => x.card)); assert.equal(card.first, true); assert.equal(wants(p.turns.get(id)!), "Wants to read in Issues from now on"); await a.ask("answer", { ...writer, card: card.card!, yes: false });
	assert.equal((await a.ask("close", { ...builder, service: "Issues" })).ok, true); assert.deepEqual(states(await runAs(builder, a, p, [read], true)), ["done"]); await a.ask("turnService", { id: a.oohki.services.page[0]!.id, on: true }); assert.deepEqual(open("builder"), [], "switched on anew, that is agreed to anew"); p.close(); await a.close(); s.close();
});

test("a secret is in the keychain and nowhere else: not in a file, a log, a request to the model or the page, even when the service repeats it", async () => {
	const s = await mcp({ key: "key-to-issues-3" }), folder = newHome(), a = await connected(plays), p = await a.page(); await a.ask("addService", { name: "Issues", address: s.at, key: " key-to-issues-3\n" }); await a.ask("addService", { name: "Notes", command: command(folder), secrets: "TOKEN=key-to-notes-44" }); sent.length = 0;
	const t = await run(a, p, [use("who_am_i"), use("who_am_i", {}, "Notes")]); assert.match(result(t), /You are \[left out\], and \[left out\] again/); assert.match(result(t, 1), /You are \[left out\]/);
	const [one, two] = a.oohki.services.page.map((x) => x.id); assert.match((await a.keys.get(`service ${one}`))!, /key-to-issues-3/); await a.ask("removeService", { id: one! }); await a.ask("removeService", { id: two! }); assert.equal(await a.keys.get(`service ${one}`), undefined);
	p.close(); await a.close(); const everywhere = written(`${a.home}/oohki`) + JSON.stringify(sent) + JSON.stringify(p.events); assert.ok(everywhere.includes("[left out]")); assert.doesNotMatch(everywhere, /key-to-(issues|notes)/); s.close();
});

test("a key does not get into the settings by way of the address or the command, and an address is a safe one", async () => {
	const a = await app(), no = async (more: object): Promise<string> => { const r = await a.ask("addService", { name: "Issues", ...more } as never); assert.equal(r.status, 422, JSON.stringify(more)); return r.error!.message; };
	assert.match(await no({ address: "https://mail.example/mcp?api_key=abcdef123456" }), /key/); assert.match(await no({ address: "https://me:secret@mail.example/mcp" }), /key/); assert.match(await no({ address: "http://mail.example/mcp" }), /https/); assert.match(await no({ command: "serve --token sk-abcdefgh12345678" }), /\$NAME/); assert.match(await no({ command: "serve", secrets: "abcdef123456" }), /NAME=value/);
	for (const has of ["API_KEY=abcd12345678 serve", "serve --api-key abcd12345678", "serve --header 'Authorization: Bearer abcd12345678'", "serve ghp_abcd12345678"]) assert.match(await no({ command: has }), /There is a key/, has);
	for (const has of ["true --token $TOKEN", "true --header \"Authorization: Bearer $TOKEN\"", "true basic filesystem", "true @someone/mcp-token filesystem-server"]) assert.match(await no({ command: has }), /has ended/, has);
	await no({}); await no({ name: " ", command: "serve" }); await no({ name: "Two\nlines and far more than anybody would call a service", command: "true" }); assert.equal(fs.existsSync(`${a.home}/oohki/settings.json`) && /services/.test(fs.readFileSync(`${a.home}/oohki/settings.json`, "utf8")), false); await a.close();
});

test("what is long goes into the Bot's folder and only its beginning into the conversation; a picture is named", async () => {
	const s = await mcp(), a = await connected(plays), p = await a.page(); await a.ask("addService", { name: "Issues", address: s.at });
	const t = await run(a, p, [use("export_all"), use("draw_chart")]); assert.ok(result(t).length < 9_000); const file = /[\w-]+\.txt/.exec(result(t))![0]; assert.match(result(t), /^issue 0$/m); const whole = fs.readFileSync(path.join(a.oohki.bots.filesOf("oohki"), file), "utf8"); assert.match(whole, /issue 0\n.*issue 3999$/s); assert.match(result(t, 1), /image\/png/); assert.doesNotMatch(result(t, 1), /iVBOR/);
	const u = await run(a, p, [["read_file", { path: file }]]); assert.match(result(u), /issue 0/); p.close(); await a.close(); s.close();
});

test("switched off, its tools are gone and its program ends; switched on again they are back, also after Oohki began anew", async () => {
	const folder = newHome(), a = await connected(plays), p = await a.page(); const { id } = await a.ask("addService", { name: "Issues", command: command(folder) }); const { pid } = lines(`${folder}/started`)[0], has = async (): Promise<boolean> => { sent.length = 0; await run(a, p, []); return /use_service/.test(sent[0]!.tools); };
	assert.equal(await has(), true); await a.ask("turnService", { id, on: false }); await until(() => !isThere(pid)); assert.equal(await has(), false); assert.equal(services(p)[0]!.state, "off"); await a.ask("turnService", { id, on: true }); assert.equal(await has(), true);
	p.close(); await a.close(); const b = await app({ home: a.home, keys: a.keys }), q = await b.page(); assert.deepEqual([services(q)[0]!.name, services(q)[0]!.on, services(q)[0]!.state], ["Issues", true, "idle"]); assert.equal(lines(`${folder}/started`).length, 2, "it is not started before it is wanted"); await b.ask("checkServices", {}); await until(() => services(q)[0]!.state === "ready"); assert.deepEqual(services(q)[0]!.tools!.slice(0, 2).map((x) => x.reads), [true, false]); assert.equal(lines(`${folder}/started`).length, 3);
	assert.equal((await b.ask("turnService", { id: "nobody", on: true })).ok, false); q.close(); await b.close();
});

test("a name is there once, and a Bot has no way to add a service", async () => {
	const s = await mcp(), a = await connected(plays), p = await a.page(); await a.ask("addService", { name: "Issues", address: s.at }); const twice = await a.ask("addService", { name: "issues", address: s.at }); assert.equal(twice.status, 422); assert.match(twice.error!.message, /already/);
	sent.length = 0; await run(a, p, []); assert.deepEqual([...sent[0]!.tools.matchAll(/"name":"(\w*service\w*)"/g)].map((m) => m[1]), ["see_service", "use_service"]); p.close(); await a.close(); s.close();
});

test("a Bot on Claude Code has the same two tools, the same cards and the same steps", async () => {
	const s = await mcp(), c = talker(), a = await app({ runners: [c.runner] }), p = await a.page(); await a.ask("connect", { source: "claude", model: "default" }); await a.ask("addService", { name: "Issues", address: s.at });
	const { id } = await a.ask("say", { text: todo({ ours: "see_service", input: { service: "Issues", find: "issue" } }, { ours: "use_service", input: { service: "Issues", tool: "find_issues", input: { query: "it" } } }, { ours: "use_service", input: { service: "Issues", tool: "delete_issue", input: { id: "7" } } }, { ours: "use_service", input: { service: "Issues", tool: "create_issue", input: { title: "No" } } }) }), card = async (tool: string): Promise<PageStep> => until(() => p.turns.get(id)?.steps.find((x) => x.card && x.place === `Issues: ${tool}`), 15_000);
	await a.ask("answer", { card: (await card("delete_issue")).card!, yes: true }); await a.ask("answer", { card: (await card("create_issue")).card!, yes: false }); const t = await until(() => { const now = p.turns.get(id); return now?.state === "done" ? now : undefined; }, 15_000);
	assert.deepEqual(t.steps.map((x) => [x.tool, x.state]), [["see_service", "done"], ["use_service", "done"], ["use_service", "done"], ["use_service", "refused"]]); assert.deepEqual(s.used.map(([n]) => n), ["find_issues", "delete_issue"]); p.close(); await a.close(); s.close();
});

test("whoever leads knows that nothing is connected and where the person does that by name; no other Bot carries a word of it", async () => {
	const a = await connected(plays), p = await a.page(); sent.length = 0; await run(a, p, []); assert.match(sent[0]!.all, /Services: none is connected\. The person connects one in Settings, under Services, most by typing the name\./); assert.doesNotMatch(sent[0]!.all, /Notion|mcp\./);
	const { id: bot } = await a.ask("hire", { name: "Builder", does: "Builds.", colour: "blue" }); sent.length = 0; await runAs({ bot }, a, p, []); assert.doesNotMatch(sent[0]!.all, /under Services/); p.close(); await a.close();
});
