import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Answers, PageTurn } from "../../src/app/api.ts";
import { forPhone } from "../../src/app/far.ts";
import { PHONE_MAY } from "../../src/app/server.ts";
import { wayIn } from "../../src/app/way.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, connected, lastIsResult, lastSaid } from "./page.ts";
import { between, codeIn, paired, reachable, send } from "./phone.ts";

test("nothing gets in from outside until the person switches it on, and nothing after they switch it off", async () => {
	const a = await reachable(), tries = { code: "x".repeat(43), name: "iPhone" };
	assert.equal(a.oohki.phones.page.on, false); assert.equal((await send(a.door.at, "pair", tries)).status, 403); assert.equal((await fetch(a.door.at)).status, 403);
	assert.equal((await a.ask("pairPhone", {})).status, 409, "no code while it is off");
	await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), live = await phone.hears();
	assert.equal((await phone.ask("say", { text: "hi" })).status, 200);
	await a.ask("phones", { on: false }); await until(live.over); assert.equal((await phone.ask("say", { text: "hi" })).status, 403); assert.equal(a.oohki.bots.turns("oohki").length, 1);
	await a.ask("phones", { on: true }); assert.equal((await phone.ask("find", { text: "hi" })).status, 200, "it need not be paired again");
	await a.close();
});

test("a code works once, for two minutes, and only from outside; wrong ones are slowed down", async () => {
	let now = Date.UTC(2026, 11, 28); const a = await reachable({ now: () => now }); await a.ask("phones", { on: true });
	const pair = (code: string) => send(a.door.at, "pair", { code, name: "iPhone" }), first = await a.link(), second = codeIn(await a.link());
	assert.match(first, /^oohki:\/\/127\.0\.0\.1:\d+#[\w-]{22}$/); assert.equal((await pair(codeIn(first))).status, 401, "only the latest is good");
	assert.equal((await send(a.served.url.slice(0, -1), "pair", { code: second, name: "x" })).status, 401); assert.equal((await pair(second)).status, 200); assert.equal((await pair(second)).status, 401, "used");
	const late = codeIn(await a.link()); now += 121_000; assert.equal((await pair(late)).status, 401);
	const good = codeIn(await a.link()); for (let i = 0; i < 9; i++) assert.equal((await pair("w".repeat(43))).status, 401);
	assert.equal((await pair(good)).status, 429, "not even the right one"); now += 121_000; assert.equal((await pair(codeIn(await a.link()))).status, 200);
	await a.close();
});

test("a phone has a key of its own: only its digest is kept, it holds after a restart, and removing it ends it at once", async () => {
	const a = await reachable(); await a.ask("phones", { on: true });
	const one = await paired(a.door.at, codeIn(await a.link()), "Ann's\niPhone"), two = await paired(a.door.at, codeIn(await a.link())), live = await one.hears(), other = await two.hears();
	const kept = fs.readFileSync(path.join(a.home, "oohki/phones.json"), "utf8"); assert.ok(!kept.includes(one.key) && !kept.includes(two.key)); assert.equal(fs.statSync(path.join(a.home, "oohki/phones.json")).mode & 0o777, 0o600);
	assert.deepEqual(a.oohki.phones.page.phones.map((p) => p.name), ["Ann's iPhone", "iPhone"]); assert.ok(!JSON.stringify(a.oohki.phones.page).includes("digest"));
	await a.ask("removePhone", { id: a.oohki.phones.page.phones[0]!.id }); await until(live.over); assert.equal((await one.ask("find", { text: "x" })).status, 401); assert.equal(other.over(), false); other.close();
	await a.served.close(); await a.oohki.close(); const b = await app({ home: a.home, way: async () => ({ address: a.door.at }) }); a.door.to = Number(new URL(b.served.url).port);
	await until(async () => (await two.ask("find", { text: "x" })).status === 200); assert.equal((await one.ask("find", { text: "x" })).status, 401);
	a.door.close(); await b.close();
});

test("the page's token opens nothing from outside, a phone's key nothing on this computer, and neither gets around it", async () => {
	const a = await reachable(); await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), page = { authorization: `Bearer ${a.oohki.token}` }, own = new URL(a.served.url).host;
	assert.equal((await send(a.door.at, "say", { text: "hi" }, page)).status, 401); assert.equal((await send(a.served.url.slice(0, -1), "say", { text: "hi" }, { authorization: `Bearer ${phone.key}` })).status, 401);
	for (const at of ["/", "/app.js", "/api/prove?nonce=0123456789abcdef"]) assert.notEqual((await fetch(a.door.at + at)).status, 200, at);
	const tries: [string, Record<string, string>][] = [["a browser", { origin: a.door.at }], ["the open internet", { "tailscale-funnel-request": "?1" }]];
	for (const [who, marks] of tries) { a.door.marks = marks; assert.equal((await phone.ask("say", { text: "hi" })).status, 403, who); }
	// Whoever is outside can name this computer itself; the marks still say where it came from.
	a.door.marks = { host: own }; for (const [name, headers] of [["say", {}], ["say", page]] as const) assert.equal((await phone.ask(name, { text: "hi" }, headers)).status, 403);
	a.door.marks = {}; assert.deepEqual(a.oohki.bots.turns("oohki"), []); assert.equal((await phone.ask("say", { text: "hi" })).status, 200);
	await a.close();
});

test("a phone may answer, give a task, look and stop: all else is refused here, also what comes later", async () => {
	const a = await reachable(); await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link()));
	assert.deepEqual([...PHONE_MAY].sort(), ["about", "allow", "answer", "callOff", "change", "connect", "drop", "find", "further", "halt", "hire", "hold", "nameTeam", "older", "pieces", "post", "posts", "reopen", "reply", "retry", "say", "share", "stop", "team", "thing", "things", "time"]);
	for (const no of ["always", "provide", "withdraw", "models", "correct", "forget", "limit", "room", "web", "addService", "signIn", "turnService", "removeService", "checkServices", "skills", "skill", "removeSkill", "showSkills", "files", "show", "showGoal", "made", "open", "close", "dismiss", "phones", "lookPhones", "pairPhone", "removePhone"])
		{ const r = await phone.ask(no, {}); assert.equal(r.status, 403, no); assert.equal(r.error!.code, "not_from_phone", no); }
	const dot = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="; assert.equal((await phone.ask("say", { text: "see", pictures: [dot] })).status, 200);
	const look = (key: string) => fetch(`${a.door.at}/api/picture/${a.oohki.bots.turns("oohki")[0]!.pictures![0]}`, { headers: { authorization: `Bearer ${key}` } }), seen = await look(phone.key);
	assert.equal(seen.headers.get("content-type"), "image/png"); assert.equal(Buffer.from(await seen.arrayBuffer()).toString("base64"), dot); assert.equal((await look("nobody")).status, 401);
	await a.close();
});

test("a phone is sent little: the latest lines without what was done for them, words for what goes on, and nothing about keys or limits", async () => {
	const big = "x".repeat(200_000), a = await reachable({}, (o) => connected((m) => lastIsResult(m) ? `Read it. ${lastSaid(m)}` : lastSaid(m).startsWith("write") ? { tool: "write_file", input: { path: "big.txt", content: big } } : lastSaid(m) === "keep" ? { tool: "remember", input: { quote: "line 7", note: "n" } } : "ok", o));
	await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), done = async (n: number) => until(() => a.oohki.bots.turns("oohki").filter((t) => t.state === "done").length === n);
	for (let i = 0; i < 15; i++) { await a.ask("say", { text: i === 14 ? "write it" : `line ${i}` }); await done(i + 1); }
	const live = await phone.hears(), first = live.events[0]!; assert.ok(first.type === "state"); const [chief] = first.bots; assert.equal(chief!.turns.length, 12); assert.equal(chief!.more, true); assert.ok(live.size() < 20_000, `${live.size()}`);
	for (const no of ["money", "room", "services", "skills", "sources", "keysLast", "phones", "holds"]) assert.ok(!(no in first) && !(no in chief!), no);
	const before = await phone.ask("older", { before: chief!.turns[0]!.id }) as unknown as { turns: { said: string }[] }; assert.deepEqual(before.turns.map((t) => t.said), ["line 0", "line 1", "line 2"]); assert.ok(!JSON.stringify(await phone.ask("older", { before: 1e9 })).includes("xxxx"));
	await a.ask("say", { text: "keep" }); const card = await until(() => live.events.flatMap((e) => e.type === "turn" ? e.turn.steps : []).find((s) => s.card)); assert.equal(card.words, "Wants to keep something"); assert.equal(card.input!["quote"], "line 7", "of what waits for a yes all is seen");
	assert.equal((await phone.ask("answer", { card: card.card, yes: false })).ok, true); await until(() => live.events.some((e) => e.type === "turn" && e.turn.said === "keep" && e.turn.state === "done"));
	live.close(); await a.close();
});

test("a phone sees all that was made and fetches it file by file, but nothing outside of it, nothing hidden, and no site that needs a server", async () => {
	const home = newHome(), shop = path.join(fs.realpathSync(home), "oohki/bots/oohki/files/shop"); fs.mkdirSync(shop, { recursive: true }); fs.writeFileSync(path.join(home, "oohki/sites.json"), JSON.stringify([{ folder: shop, bot: "oohki", command: "node server.js", path: "/", title: "Shop" }]));
	const a = await reachable({ home }, (o) => connected(() => "ok", o)); await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), its = path.join(fs.realpathSync(a.home), "oohki/bots/oohki/files"), out = newHome();
	const put = (name: string, text: string): void => { const f = path.join(its, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
	put("games/night/dist/index.html", "<title>Night</title>"); put("games/night/dist/js/a b.js", "1"); put("report.md", "# It"); put("run.command", "x"); put(".env", "KEY"); put("games/night/dist/.git/config", "x"); fs.writeFileSync(path.join(out, "secret.md"), "x"); fs.symlinkSync(out, path.join(its, "out")); fs.symlinkSync(path.join(its, ".env"), path.join(its, "notes.txt")); put("shop/server.js", "1");
	fs.writeFileSync(path.join(a.home, "oohki/none"), "x");
	const { made, papers, more } = await phone.ask("things", {}) as unknown as Answers["things"], by = { bot: "oohki", name: "Oohki", colour: "ink" };
	assert.deepEqual([...made].sort((x, y) => x.title < y.title ? -1 : 1).concat(papers).map(({ at: _, ...x }) => x), [{ bot: "oohki", path: "games/night", title: "Night", kind: "page", by }, { bot: "oohki", path: "shop", title: "Shop", kind: "site", by }, { bot: "oohki", path: "report.md", title: "report.md", kind: "file", by }]); assert.deepEqual(more, { made: 0, papers: 0 }); assert.deepEqual((await phone.ask("things", { goal: 9 }))["made"], []);
	assert.deepEqual(await phone.ask("thing", { bot: "oohki", path: "games/night" }), { status: 200, kind: "page", path: "games/night/dist/index.html" }); assert.deepEqual(await phone.ask("thing", { bot: "oohki", path: "report.md" }), { status: 200, kind: "file", path: "report.md" });
	for (const no of ["run.command", "out/secret.md", "out", "../../none", ".env", "notes.txt", "gone.md", "/etc/hosts"]) assert.equal((await phone.ask("thing", { bot: "oohki", path: no })).status, 404, no);
	const needs = await phone.ask("thing", { bot: "oohki", path: "shop" }); assert.equal(needs.status, 409); assert.equal(needs.error!.code, "site");
	const get = (at: string, key = phone.key) => fetch(`${a.door.at}/api/thing/${at}`, { headers: { authorization: `Bearer ${key}` } }), page = await get("bot/oohki/games/night/dist/index.html"), script = await get("bot/oohki/games/night/dist/js/a%20b.js");
	assert.equal(await page.text(), "<title>Night</title>"); assert.equal(page.headers.get("content-type"), "text/html; charset=utf-8"); assert.equal(script.headers.get("content-type"), "text/javascript; charset=utf-8"); assert.equal(await script.text(), "1");
	for (const no of ["bot/oohki/out/secret.md", "bot/oohki/..%2F..%2Fnone", "bot/oohki/.env", "bot/oohki/notes.txt", "bot/oohki/games/night/dist/.git/config", "bot/oohki/gone", "bot/oohki/a%00b", "bot/oohki/%E0%A4%A", "bot/nobody/report.md", "goal/9/report.md", "goal/x/report.md", "report.md"]) assert.equal((await get(no)).status, 404, no);
	const folder = await get("bot/oohki/games/night/dist"); assert.equal(folder.status, 409); assert.equal((await folder.json() as { error: { code: string } }).error.code, "folder", "what a page names from there on is in that folder"); assert.equal((await get("bot/oohki/games")).status, 404);
	assert.equal((await get("bot/oohki/report.md", "nobody")).status, 401); assert.equal((await fetch(`${a.served.url}api/thing/bot/oohki/report.md`, { headers: { authorization: `Bearer ${a.oohki.token}` } })).status, 404, "the page of this computer opens it in its own way");
	await a.close();
});

test("a phone sees what a Bot runs on, keeps and does on its own; it chooses among what is connected, for one Bot, and connects nothing", async () => {
	const a = await reachable({}, (o) => connected((m) => lastIsResult(m) ? "ok" : lastSaid(m) === "Short words." ? { tool: "remember", input: { quote: "Short words." } } : lastSaid(m) === "news" ? { tool: "schedule", input: { title: "News", task: "Look.", time: "09:00" } } : "ok", o));
	await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), live = await phone.hears(), about = async (bot: string) => await phone.ask("about", { bot }) as unknown as Answers["about"];
	await a.ask("say", { text: "Short words." }); await until(() => a.oohki.bots.facts("oohki").length === 1); await a.ask("say", { text: "news" });
	const card = await until(() => live.events.flatMap((e) => e.type === "turn" ? e.turn.steps : []).find((s) => s.card)); await phone.ask("answer", { card: card.card, yes: true }); await until(() => a.oohki.holds("oohki").times.length === 1);
	const its = await about("oohki"), [from] = its.providers; assert.deepEqual(its.kept.map((k) => k.quote), ["Short words."]); assert.equal(its.times[0]!.title, "News"); assert.deepEqual(Object.keys(from!).sort(), ["address", "models", "name", "source"]); assert.equal((await phone.ask("about", { bot: "nobody" })).status, 404);
	const { id } = its.times[0]!; assert.equal((await phone.ask("time", { bot: "oohki", id, what: "pause" })).ok, true); assert.equal((await about("oohki")).times[0]!.paused, true); assert.equal((await phone.ask("time", { bot: "oohki", id, what: "on" })).ok, true); assert.equal((await about("oohki")).times[0]!.paused, false);
	const hired = await phone.ask("hire", { name: "", job: "Writer", does: "writes", colour: "coral" }) as unknown as { id: string }; assert.equal(hired.id, "writer"); await until(() => live.events.some((e) => e.type === "bot" && e.bot.id === "writer"));
	const { source, address } = from!, model = from!.models[0]!.id, runs = { source, address, model }; assert.equal((await phone.ask("connect", { bot: "writer", ...runs })).ok, true); assert.deepEqual(a.oohki.who("writer").model, runs); assert.equal((await phone.ask("share", { bot: "writer" })).ok, true); assert.equal(a.oohki.who("writer").model, null);
	for (const no of [runs, { bot: "", ...runs }, { bot: "writer", ...runs, key: "sk-other" }, { bot: "writer", ...runs, card: "c" }, { bot: "writer", ...runs, address: "http://127.0.0.1:9/v1" }, { bot: "writer", source: "deepseek", model }, { bot: "writer", ...runs, model: "another" }]) { const r = await phone.ask("connect", no); assert.equal(r.status, 403, JSON.stringify(no)); assert.equal(r.error!.code, "not_from_phone"); }
	assert.equal((await phone.ask("share", { bot: "writer", card: "c" })).status, 403); assert.equal(a.oohki.providers.length, 1); assert.equal(a.oohki.who("writer").model, null);
	live.close(); await a.close();
});

test("a phone gives a Bot another name, task and colour, and a team another name, and every device hears of it; it lets nobody go", async () => {
	const a = await reachable(); await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), live = await phone.hears(), p = await a.page(), { id } = await a.ask("team", { name: "Home", chief: "Nora", colour: "green" }); await a.ask("hire", { team: id, name: "Cook", does: "cooks", colour: "pink" });
	try {
		assert.equal((await phone.ask("change", { id: "cook", name: "Chef", does: "bakes", colour: "blue" })).ok, true); const { name, job, does, colour } = a.oohki.who("cook"); assert.deepEqual([name, job, does, colour], ["Chef", "Cook", "bakes", "blue"]); await until(() => live.events.some((e) => e.type === "bot" && e.bot.name === "Chef")); await until(() => p.events.some((e) => e.type === "bot" && e.bot.name === "Chef"));
		const taken = await phone.ask("change", { id: "cook", name: "Nora", does: "bakes", colour: "blue" }); assert.equal(taken.status, 400, JSON.stringify(taken)); assert.equal(a.oohki.who("cook").name, "Chef");
		assert.equal((await phone.ask("nameTeam", { team: id, name: "Garden" })).ok, true); assert.equal(a.oohki.teams.find((x) => x.id === id)!.name, "Garden"); await until(() => live.events.some((e) => e.type === "team" && e.team.name === "Garden"));
		assert.equal((await phone.ask("dismiss", { bot: "cook" })).status, 403); assert.equal(a.oohki.who("cook").name, "Chef");
	} finally { live.close(); p.close(); await a.close(); }
});

test("a day that a Bot has set itself is seen where it was set, and is taken off from there, on every device", async () => {
	const a = await reachable({}, (o) => connected((m) => lastIsResult(m) ? "I look again then." : { tool: "schedule", input: { title: "The post", task: "Look how it went.", time: "09:00", date: "2027-01-20" } }, { ...o, now: () => Date.UTC(2027, 0, 4) })); await a.ask("phones", { on: true });
	const phone = await paired(a.door.at, codeIn(await a.link())), live = await phone.hears(), p = await a.page(), { id } = await a.ask("say", { text: "Post it." }), here = () => p.turns.get(id)?.steps[0]?.back, there = () => live.events.flatMap((e) => e.type === "turn" && e.turn.id === id ? [e.turn.steps[0]?.back] : []).at(-1);
	try {
		await until(() => here() && there()); const { at, ...rest } = here()!; assert.deepEqual(rest, { id: 1, title: "The post", state: "on" }); assert.equal(new Date(at).getHours(), 9); assert.deepEqual(there(), here());
		assert.equal((await phone.ask("time", { bot: "oohki", id: 1, what: "remove" })).ok, true); await until(() => here()!.state === "removed" && there()!.state === "removed"); assert.deepEqual(a.oohki.holds("oohki").times, []);
	} finally { live.close(); p.close(); await a.close(); }
});

test("a yes that is written on a phone answers the card it names, and other words put that card down, which its step says", async () => {
	const a = await reachable({}, (o) => connected((m) => lastSaid(m) === "keep" && !lastIsResult(m) ? { tool: "remember", input: { quote: "I like tea", note: "Tea" } } : "ok", o)); await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), live = await phone.hears();
	const asks = async (): Promise<{ id: number; card: string }> => { const id = (await phone.ask("say", { text: "keep" }))["id"] as number; return { id, card: await until(() => live.events.flatMap((e) => e.type === "turn" && e.turn.id === id ? e.turn.steps : []).find((s) => s.card)?.card) }; };
	const end = (id: number) => until(() => live.events.flatMap((e) => e.type === "turn" && e.turn.id === id && e.turn.state === "done" ? [e.turn] : []).at(-1));
	try {
		await end((await phone.ask("say", { text: "I like tea" }))["id"] as number); await end((await phone.ask("say", { text: "And cake" }))["id"] as number);
		const one = await asks(); assert.equal((await phone.ask("say", { text: "Yes", card: one.card }))["id"], one.id); assert.deepEqual((await end(one.id)).steps.map((s) => [s.state, s.instead]), [["done", undefined]]);
		const two = await asks(); assert.notEqual((await phone.ask("say", { text: "Why?", card: two.card }))["id"], two.id); const [step] = (await end(two.id)).steps; assert.match(step!.words, /^Did not .*\. You wrote instead$/); assert.equal(step!.instead, true); assert.equal((await phone.ask("answer", { card: two.card, yes: true })).ok, false, "too late");
	} finally { live.close(); await a.close(); }
});

test("what was said in between stands where it was said, though a phone is told of fewer steps", () => {
	const step = (id: number, tool: string): PageTurn["steps"][number] => ({ id, tool, input: { path: "a.txt" }, state: "done" }), said = (line: number, steps: number) => ({ line, said: `word ${line}`, steps });
	const told = forPhone({ id: 1, at: 0, said: "go", state: "done", reply: "ok", steps: [step(2, "read_file"), step(3, "write_file"), step(4, "read_file"), step(5, "write_file")], meanwhile: [said(6, 1), said(7, 3), said(8, 4)] } as unknown as PageTurn);
	assert.deepEqual(told.steps.map((s) => s.id), [3, 5]); assert.deepEqual(told.meanwhile!.map((m) => m.steps), [0, 1, 2]);
});

test("what went to another team is told to a phone in the words of the page: how it is there, and that it has ended", () => {
	const nest = { bot: "nest", name: "Nest", colour: "green" }, gone = (fate: string) => forPhone({ id: 1, at: 0, said: "go", state: "done", reply: "ok", steps: [{ id: 2, tool: "give_task", input: {}, state: "done", hands: { to: nest, title: "The door", task: "long", files: [], line: 4, fate } }] } as unknown as PageTurn).steps[0]!;
	assert.deepEqual([gone("waits").over, gone("done").over], [{ to: nest, title: "The door", needs: true }, { to: nest, title: "The door", stands: "Done" }]); assert.equal("hands" in gone("done"), false);
	assert.deepEqual(forPhone({ id: 3, at: 0, said: "The door", state: "done", reply: "", steps: [], receipt: { by: nest, line: 4, fate: "missed" } } as unknown as PageTurn).receipt, { by: nest, words: "Nest did not finish \u201cThe door\u201d" });
});

test("what a phone sends twice, because it heard no answer, is done once", async () => {
	const a = await reachable(); await a.ask("phones", { on: true }); const phone = await paired(a.door.at, codeIn(await a.link())), once = { "x-once": "5b0c8a0e-1" };
	const [one, two] = await Promise.all([phone.ask("say", { text: "hi" }, once), phone.ask("say", { text: "hi" }, once)]), three = await phone.ask("say", { text: "hi" }, once);
	assert.equal(one["id"], two["id"]); assert.equal(one["id"], three["id"]); assert.equal(a.oohki.bots.turns("oohki").length, 1); assert.notEqual((await phone.ask("say", { text: "hi" }, { "x-once": "another" }))["id"], one["id"]);
	await a.close();
});

test("the page is told what stands in the way, and of a phone as soon as it is there", async () => {
	let way: Awaited<ReturnType<typeof wayIn>> = { problem: "closed", command: "tailscale serve --bg 4646" }; const door = await between(), a = await app({ way: async () => way }), page = await a.page();
	door.to = Number(new URL(a.served.url).port); await a.ask("phones", { on: true }); assert.deepEqual(a.oohki.phones.page.way, way); assert.equal((await a.ask("pairPhone", {})).status, 409);
	way = { address: door.at }; await a.ask("lookPhones", {}); await paired(door.at, codeIn((await a.ask("pairPhone", {})).link), "iPhone 18");
	await until(() => page.events.some((e) => e.type === "phones" && e.phones.phones[0]?.name === "iPhone 18")); page.close(); door.close(); await a.close();
});

test("the way in is read from the program that leads here, and never set up by Oohki", async () => {
	const dir = newHome(), says = (status: object, serve: object): string => { const f = path.join(dir, "tailscale"); fs.writeFileSync(f, `#!/bin/sh\necho "$@" >> "${dir}/asked"\ncase "$1" in status) echo '${JSON.stringify(status)}';; serve) echo '${JSON.stringify(serve)}';; esac\n`, { mode: 0o755 }); return f; };
	const up = { BackendState: "Running", Self: { DNSName: "mac.tail1.ts.net." } }, leads = (to: string, more = {}) => ({ TCP: { 443: { HTTPS: true } }, Web: { "mac.tail1.ts.net:443": { Handlers: { "/": { Proxy: to } } } }, ...more });
	assert.deepEqual(await wayIn(4646, [path.join(dir, "none")]), { problem: "missing" }); assert.deepEqual(await wayIn(4646, [says({ BackendState: "Stopped" }, {})]), { problem: "off" });
	const closed = { problem: "closed", command: "tailscale serve --bg 4646" };
	assert.deepEqual(await wayIn(4646, [says(up, {})]), closed); assert.deepEqual(await wayIn(4646, [says(up, leads("http://127.0.0.1:3000"))]), { ...closed, command: "tailscale serve --bg --https=8443 4646" }, "it leads to something else, which stays");
	assert.deepEqual(await wayIn(4646, [says(up, leads("http://127.0.0.1:4646"))]), { address: "https://mac.tail1.ts.net" });
	assert.deepEqual(await wayIn(4646, [says(up, { Web: { "mac.tail1.ts.net:8443": { Handlers: { "/": { Proxy: "http://localhost:4646" } } } } })]), { address: "https://mac.tail1.ts.net:8443" });
	assert.deepEqual(await wayIn(4646, [says(up, leads("http://127.0.0.1:4646", { AllowFunnel: { "mac.tail1.ts.net:443": true } }))]), { problem: "public" });
	assert.deepEqual([...new Set(fs.readFileSync(path.join(dir, "asked"), "utf8").trim().split("\n"))].sort(), ["serve status --json", "status --json"]);
});
