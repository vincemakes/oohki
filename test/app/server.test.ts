import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { KeysUntilExit } from "../../src/app/keys.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, connected, ended, lastIsResult, lastSaid, open, service } from "./page.ts";

const today = (): string => new Intl.DateTimeFormat("en-CA", { dateStyle: "short" }).format();
/** fetch does not let a caller lie about Host. */
const raw = (url: string, headers: Record<string, string>, path = "/api/say", method = "POST", body = '{"text":"hi"}') => new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>((done, failed) => {
	const req = http.request(new URL(path, url), { method, headers }, (res) => { let b = ""; res.on("data", (d) => { b += d; }); res.on("end", () => done({ status: res.statusCode!, body: b, headers: res.headers })); });
	req.on("error", failed); req.end(method === "POST" ? body : undefined);
});

test("another website, another program and another name for this computer cannot press the buttons", async () => {
	const a = await app(), good = { authorization: `Bearer ${a.oohki.token}`, "content-type": "application/json" }, own = new URL(a.served.url).host;
	const tries: [string, Record<string, string>, number][] = [
		["no token", { "content-type": "application/json" }, 401], ["a wrong token", { ...good, authorization: "Bearer nope" }, 401], ["an empty token", { ...good, authorization: "Bearer " }, 401],
		["another website, even with the token", { ...good, origin: "https://evil.example" }, 403], ["a page from a file", { ...good, origin: "null" }, 403], ["another port on this computer", { ...good, origin: "http://127.0.0.1:3000" }, 403],
		["a domain that points here", { ...good, host: "evil.example" }, 403], ["the same with our port", { ...good, host: `evil.example:${own.split(":")[1]}` }, 403], ["a plain form", { ...good, "content-type": "text/plain" }, 415],
	];
	for (const [who, headers, status] of tries) assert.equal((await raw(a.served.url, headers)).status, status, who);
	assert.equal((await raw(a.served.url, { host: "evil.example" }, "/", "GET")).status, 403);
	assert.equal((await raw(a.served.url, {}, "/api/live", "GET")).status, 401);
	assert.equal((await raw(a.served.url, { host: "evil.example" }, "/api/prove?nonce=0123456789abcdef", "GET")).status, 403); assert.equal((await raw(a.served.url, {}, "/api/prove?nonce=short", "GET")).status, 400); assert.ok(!(await raw(a.served.url, {}, "/api/prove?nonce=0123456789abcdef", "GET")).body.includes(a.oohki.token));
	assert.deepEqual(a.oohki.bots.turns("oohki"), []);
	assert.equal((await raw(a.served.url, { ...good, origin: `http://${own}` })).status, 200); assert.equal(a.oohki.bots.turns("oohki").length, 1);
	await a.close();
});

test("the page itself holds no secret, cannot call out, and nothing beside it is served", async () => {
	const a = await app(), page = await raw(a.served.url, {}, "/", "GET");
	assert.equal(page.status, 200); assert.ok(!page.body.includes(a.oohki.token) && !JSON.stringify(page.headers).includes(a.oohki.token));
	const csp = String(page.headers["content-security-policy"]); assert.match(csp, /default-src 'none'/); assert.match(csp, /frame-ancestors 'none'/); assert.doesNotMatch(csp, /unsafe|https?:|\*/);
	for (const p of ["/../oohki/settings.json", "/%2e%2e/oohki/page-token", "/settings.json", "/api/../page-token"]) assert.equal((await raw(a.served.url, {}, p, "GET")).status, 404, p);
	assert.equal((await raw(a.served.url, { authorization: `Bearer ${a.oohki.token}`, "content-type": "application/json" }, "/api/toString")).status, 404);
	await a.close();
});

test("a line said on one page is answered on every open page", async () => {
	const a = await connected((m) => `you said: ${lastSaid(m)}`), one = await a.page(), two = await a.page();
	const { id } = await a.ask("say", { text: "good morning" });
	for (const p of [one, two]) assert.equal((await ended(p, id)).reply, "you said: good morning");
	assert.ok(one.events.length < 12, `${one.events.length} messages for one short answer`); await a.close();
});

test("a card is there after a reload and after a restart; a yes counts once", async () => {
	const keys = new KeysUntilExit(), said = "Book the small hotel.";
	const answer = (m: { role: string; content: unknown }[]) => lastIsResult(m) ? "set" : { tool: "schedule", input: { title: "Hotel", task: said, time: "09:00" } };
	const a = await connected(answer, { keys }), first = await a.page(), { id } = await a.ask("say", { text: said });
	const card = await until(() => first.turns.get(id)?.steps.find((s) => s.card)?.card); first.close();
	const again = await a.page(); assert.equal(again.turns.get(id)?.steps[0]?.card, card); assert.equal(again.turns.get(id)?.state, "waiting");
	await a.served.close(); await a.oohki.bots.close();
	const b = await app({ home: a.home, keys }); assert.equal(b.oohki.token, a.oohki.token);
	const back = await b.page(); await until(() => back.turns.get(id)?.steps[0]?.card === card);
	const both = await Promise.all([b.ask("answer", { card, yes: true }), b.ask("answer", { card, yes: true })]); assert.deepEqual(both.map((x) => x.ok).sort(), [false, true]);
	const done = await ended(back, id); assert.equal(done.steps[0]!.state, "done"); assert.equal(b.oohki.bots.times.of("oohki").length, 1);
	await b.close(); a.service.close();
});

test("of a line with steps only what is another now is sent again, and every page has all of it", async () => {
	let n = 0; const said = "Book the small hotel.", a = await connected(() => ++n < 5 ? { tool: "write_file", input: { path: `n${n}.txt`, content: "word ".repeat(400) } } : n === 5 ? { tool: "schedule", input: { title: "Hotel", task: said, time: "09:00" } } : "Done."), first = await a.page(), { id } = await a.ask("say", { text: said });
	const card = await until(() => first.turns.get(id)?.steps.find((s) => s.card)?.card), late = await a.page(); await a.ask("answer", { card, yes: true }); const all = JSON.parse(JSON.stringify(a.oohki.show("oohki", (await ended(first, id), a.oohki.bots.turn(id)!)).steps)) as unknown[]; await ended(late, id);
	for (const p of [first, late]) assert.deepEqual(p.turns.get(id)!.steps, all); assert.equal(all.length, 5);
	const last = first.events.findLast((e) => e.type === "turn" && e.turn.id === id); assert.ok(last?.type === "turn"); assert.deepEqual(last.turn.steps.slice(0, 4), first.turns.get(id)!.steps.slice(0, 4).map((s) => s.id)); await a.close();
});

test("stop, take back, and undo of what was kept, all seen on the page", async () => {
	const said = "I never fly at night.";
	const a = await connected((m) => lastSaid(m) === said ? lastIsResult(m) ? "ok" : { tool: "remember", input: { quote: said } } : lastSaid(m) === "wait" ? { tool: "schedule", input: { title: "Wait", task: "Wait.", time: "09:00" } } : "ok"), p = await a.page();
	const long = await a.ask("say", { text: "wait" }), behind = (await a.ask("post", { text: "not this one" })).ids[0]!; await until(() => p.turns.get(long.id)?.state === "waiting" && p.turns.get(behind)?.state === "queued");
	assert.equal((await a.ask("drop", { line: behind })).ok, true); await until(() => !p.turns.has(behind));
	assert.equal((await a.ask("stop", { line: long.id })).ok, true); await until(() => p.turns.get(long.id)?.state === "stopped"); assert.equal(p.turns.get(long.id)!.steps[0]!.card, undefined);
	const { id } = await a.ask("say", { text: said }), kept = (await ended(p, id)).steps[0]!; assert.deepEqual(kept.memory, { undone: false, undoable: true, added: said });
	assert.equal((await a.ask("undo", { line: id, execution: kept.execution! })).ok, true); await until(() => p.turns.get(id)?.steps[0]?.memory?.undone); assert.equal(a.oohki.bots.facts("oohki").length, 0);
	assert.equal((await a.ask("undo", { line: id, execution: kept.execution! })).ok, false); await a.close();
});

test("without a model a line waits with the reason, and goes on when one is connected", async () => {
	const a = await app(), p = await a.page(); assert.equal(p.state().model, null);
	const { id } = await a.ask("say", { text: "hello?" }); await until(() => p.turns.get(id)?.state === "failed"); assert.equal(p.turns.get(id)!.problem!.code, "no_model");
	const s = await service("k-12345678", () => "here now"); await a.ask("connect", { source: "other", address: s.at, key: "k-12345678", model: "large" });
	assert.equal((await ended(p, id)).reply, "here now"); assert.deepEqual(p.events.find((e) => e.type === "model"), { type: "model", model: { source: "other", model: "large", address: s.at } });
	await a.close(); s.close();
});

test("a long conversation opens with its end; the rest comes when asked for", async () => {
	const a = await app(); for (let i = 1; i <= 95; i++) a.oohki.bots.say("oohki", `line ${i}`);
	const p = await open(a.served.url, a.oohki.token), first = p.state().bots[0]!; assert.deepEqual([first.turns.length, first.more, first.turns.at(-1)!.said], [40, true, "line 95"]);
	const b = await a.ask("older", { before: first.turns[0]!.id }), c = await a.ask("older", { before: b.turns[0]!.id }); assert.deepEqual([b.turns.length, b.more, c.turns.length, c.more, c.turns[0]!.said], [40, true, 15, false, "line 1"]); await a.close();
});

test("what cannot be a line is refused and nothing is kept", async () => {
	const a = await app(); for (const [body, status] of [[{ text: "  " }, 400], [{ text: 5 }, 400], [{}, 400], [{ text: "x".repeat(1 << 20) }, 413], [{ text: "x".repeat(5 << 20) }, 413]] as const) assert.equal((await a.ask("say", body as never)).status, status);
	assert.equal(a.oohki.bots.turns("oohki").length, 0); await a.close();
});

test("a card about something kept shows what it is about", async () => {
	const said = "I never fly at night.", a = await connected((m) => lastIsResult(m) ? "ok" : lastSaid(m) === said ? { tool: "remember", input: { quote: said } } : lastSaid(m).startsWith("Dear") ? { tool: "remember", input: { quote: "fly by day" } } : { tool: "forget", input: { facts: [1] } }), p = await a.page();
	await ended(p, (await a.ask("say", { text: said })).id); const { id } = await a.ask("say", { text: "What else?" }); const card = await until(() => p.turns.get(id)?.steps.find((s) => s.card)); assert.equal(card.concerns, said);
	await a.ask("answer", { card: card.card!, yes: false }); assert.equal((await ended(p, id)).steps[0]!.state, "refused"); assert.equal(a.oohki.bots.facts("oohki").length, 1);
	const { id: long } = await a.ask("say", { text: `Dear all. ${"This is a long letter. ".repeat(40)}I never fly by day.` }), keeps = await until(() => p.turns.get(long)?.steps.find((s) => s.card)); assert.deepEqual([card.inLong, keeps.inLong, keeps.input!["quote"]], [undefined, true, "I never fly by day."]); await a.ask("answer", { card: keeps.card!, yes: true }); await ended(p, long); assert.equal(a.oohki.bots.facts("oohki").length, 2); await a.close();
});

test("what a change in memory makes of older steps is seen at once: only what is still as it was left can be undone", async () => {
	const A = "Budget is 8000.", B = "Make it 9000.", a = await connected((m) => lastIsResult(m) ? "ok" : { tool: "remember", input: { quote: lastSaid(m), ...(lastSaid(m) === B ? { replaces: [1] } : {}) } }), p = await a.page(), undoable = (id: number) => p.turns.get(id)?.steps[0]?.memory?.undoable;
	const one = (await a.ask("say", { text: A })).id; await until(() => undoable(one)); const two = (await a.ask("say", { text: B })).id; await ended(p, two); await until(() => undoable(two) && undoable(one) === false);
	assert.equal((await a.ask("undo", { line: one, execution: p.turns.get(one)!.steps[0]!.execution! })).ok, false); assert.equal((await a.ask("undo", { line: two, execution: p.turns.get(two)!.steps[0]!.execution! })).ok, true); await until(() => undoable(one)); assert.deepEqual(a.oohki.bots.facts("oohki").map((f) => f.quote), [A]);
	const pause = () => new Promise((r) => setTimeout(r, 200)); await pause(); const heard = p.events.length; await pause(); assert.equal(p.events.length, heard, "it settles"); await a.close();
});

test("what is kept is changed, taken back and wanted again from the page; every page and every older step is told, once", async () => {
	const said = "I never fly at night.", a = await connected((m) => lastIsResult(m) ? "ok" : { tool: "remember", input: { quote: lastSaid(m) } }), p = await a.page(), kept = () => p.events.findLast((e) => e.type === "holds")?.holds.kept, undoable = (id: number) => p.turns.get(id)?.steps[0]?.memory?.undoable;
	const { id } = await a.ask("say", { text: said }); await ended(p, id); await until(() => kept()?.length === 1 && undoable(id)); const before = p.events.filter((e) => e.type === "holds").length;
	assert.equal((await a.ask("forget", { fact: 1 })).ok, true); await until(() => kept()?.length === 0 && undoable(id) === false); assert.equal((await a.ask("forget", { fact: 1 })).ok, false);
	assert.equal((await a.ask("restore", { fact: 1 })).ok, true); await until(() => kept()?.length === 1 && undoable(id)); assert.equal((await a.ask("correct", { fact: 1, quote: "I fly at night only." })).ok, true); await until(() => undoable(id) === false); assert.deepEqual(kept(), [{ n: 2, quote: "I fly at night only.", said: today() }]);
	assert.equal(p.events.filter((e) => e.type === "holds").length, before + 3, "said once for each change"); assert.deepEqual((await a.page()).state().bots[0]!.holds.kept, kept());
	for (const [body, status] of [[{ fact: 2, quote: "  " }, 400], [{ fact: 2, quote: "x".repeat(501) }, 400], [{ fact: 2, quote: "x", note: "x".repeat(501) }, 400], [{ fact: "2", quote: "x" }, 400], [{ fact: 2, quote: "x", bot: "nobody" }, 404]] as const) assert.equal((await a.ask("correct", body as never)).status, status);
	assert.deepEqual(a.oohki.bots.facts("oohki").map((f) => f.quote), ["I fly at night only."]); await a.close();
});

test("what all Bots know is seen at each of them, and the person turns it on and off", async () => {
	const said = "My firm is called Harbour Ltd.", a = await connected((m) => lastIsResult(m) ? "ok" : { tool: "remember", input: { quote: lastSaid(m), for_all: true } }), p = await a.page(), { id: bot } = await a.ask("hire", { name: "Ledger", does: "", colour: "green" }), kept = (who: string) => p.events.flatMap((e) => e.type === "holds" && e.bot === who ? [e.holds.kept] : []).at(-1);
	const { id } = await a.ask("say", { text: said }), fact = { n: 10_001, quote: said, said: today(), all: true }; assert.deepEqual((await ended(p, id)).steps[0]!.memory, { added: said, all: true, undone: false, undoable: true }); await until(() => kept(bot)?.length === 1); assert.deepEqual([kept("oohki"), kept(bot)], [[fact], [fact]]);
	assert.equal((await a.ask("correct", { bot, fact: 10_001, quote: said, all: false })).ok, true); await until(() => kept("oohki")?.length === 0); assert.deepEqual(kept(bot), [{ n: 1, quote: said, said: today() }]); await until(() => p.turns.get(id)?.steps[0]?.memory?.undoable === false);
	assert.equal((await a.ask("correct", { bot, fact: 1, quote: said, all: "yes" } as never)).status, 400); await a.close();
});

test("the page is told what is kept and what is open: at first, and whenever it is another", async () => {
	const person = fs.realpathSync(newHome()), dir = path.join(person, "Bills"), said = "I never fly at night."; fs.mkdirSync(dir);
	const a = await connected((m) => lastIsResult(m) ? "ok" : lastSaid(m) === said ? { tool: "remember", input: { quote: said } } : { tool: "read_file", input: { path: dir } }, { person }), p = await a.page(), now = () => p.events.findLast((e) => e.type === "holds")?.holds; assert.deepEqual(p.state().bots[0]!.holds, { kept: [], open: [], sites: [], uploads: [], services: [], times: [] });
	const { id } = await a.ask("say", { text: said }); await until(() => now()?.kept.length); assert.deepEqual(now(), { kept: [{ n: 1, quote: said, said: today() }], open: [], sites: [], uploads: [], services: [], times: [] });
	const two = await a.ask("say", { text: "look" }), card = await until(() => p.turns.get(two.id)?.steps.find((s) => s.card)); await a.ask("answer", { card: card.card!, yes: true }); await until(() => now()?.open.length); assert.deepEqual(now()!.open, ["~/Bills"]); await ended(p, two.id);
	const again = await a.page(); assert.deepEqual(again.state().bots[0]!.holds, now()); assert.equal((await a.ask("close", { folder: "~/Bills" })).ok, true); await until(() => now()?.open.length === 0);
	await a.ask("undo", { line: id, execution: p.turns.get(id)!.steps[0]!.execution! }); await until(() => now()?.kept.length === 0); assert.equal(p.events.filter((e) => e.type === "holds").length, 4, "said once for each change"); await a.close();
});

test("a step names its file as the person would; an opened folder can be closed again, and the page is told", async () => {
	const shown: string[] = [], person = fs.realpathSync(newHome()), dir = path.join(person, "Bills"); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, "a.txt"), "12");
	const calls = [{ tool: "read_file", input: { path: dir } }, { tool: "read_file", input: { path: path.join(dir, "a.txt") } }, { tool: "write_file", input: { path: "sum.txt", content: "12" } }]; let n = 0;
	const a = await connected(() => calls[n++] ?? "ok", { person, reveal: (p) => { shown.push(p); } }), p = await a.page(), { id } = await a.ask("say", { text: "add up" });
	const card = await until(() => p.turns.get(id)?.steps.find((s) => s.card)); assert.deepEqual([card.place, card.folder], ["~/Bills", "~/Bills"]); await a.ask("answer", { card: card.card!, yes: true }); const done = await ended(p, id);
	assert.deepEqual(done.steps.map((s) => s.place), ["~/Bills", "~/Bills/a.txt", "sum.txt"]); assert.ok(done.steps.every((s) => s.folder === undefined), "what is open is told by the Bot, not by a step");
	assert.equal((await a.ask("close", { line: id, folder: "~/Bills" })).ok, true); await until(() => p.events.findLast((e) => e.type === "holds")?.holds.open.length === 0); assert.deepEqual(a.oohki.bots.opened("oohki"), []); assert.equal((await a.ask("close", { line: id, folder: "~/Bills" })).ok, false);
	assert.equal((await a.ask("files", {})).ok, true); assert.deepEqual(shown, [a.oohki.bots.filesOf("oohki")]); await a.close();
});

test("one yes to any site is for all Bots: what waits for one goes on, every page is told, and it holds after a restart", async () => {
	const keys = new KeysUntilExit(), read = (m: { role: string; content: unknown }[]) => lastIsResult(m) ? "Read." : { tool: "read_page", input: { url: "http://127.0.0.1.example/x", why: "x" } }, a = await connected(read, { keys, hosts: { "127.0.0.1.example": "127.0.0.1:9" } }), p = await a.page(); assert.equal(p.state().web, true, "open until they shut it"); assert.equal((await a.ask("web", { on: false })).ok, true);
	const { id: bot } = await a.ask("hire", { name: "Reader", does: "", colour: "blue" }), one = await a.ask("say", { text: "go" }), two = await a.ask("say", { bot, text: "go" }); for (const { id } of [one, two]) await until(() => p.turns.get(id)?.steps.some((s) => s.card));
	assert.equal((await a.ask("web", { on: "yes" as never })).status, 400); assert.equal((await a.ask("web", { on: true })).ok, true); for (const { id } of [one, two]) assert.equal((await ended(p, id)).reply, "Read."); assert.ok(p.events.some((e) => e.type === "web" && e.web)); await a.served.close(); await a.oohki.bots.close();
	const b = await app({ home: a.home, keys }), again = await b.page(); assert.equal(again.state().web, true); await b.ask("web", { on: false }); await until(() => again.events.some((e) => e.type === "web" && !e.web)); assert.equal(b.oohki.web, false); await b.close(); const c = await app({ home: a.home, keys }); assert.equal(c.oohki.web, false, "and so does a no"); await c.close(); a.service.close();
});

test("several Bots: each has its own conversation, memory and folder, and one that is let go is put aside and not deleted", async () => {
	const a = await connected((m) => lastIsResult(m) ? "ok" : lastSaid(m).startsWith("Keep") ? { tool: "remember", input: { quote: lastSaid(m) } } : `I heard: ${lastSaid(m)}`), p = await a.page(), bots = () => a.oohki.faces().map((b) => b.id);
	assert.deepEqual(p.state().bots.map(({ id, name, colour }) => [id, name, colour]), [["oohki", "Oohki", "ink"]]);
	const { id } = await a.ask("hire", { name: " Ledger ", does: "Never guesses a number.", colour: "green" }), twin = await a.ask("hire", { name: "Ledger!", does: "", colour: "blue" }); assert.deepEqual([id, twin.id, bots()], ["ledger", "ledger-2", ["oohki", "ledger", "ledger-2"]]);
	assert.deepEqual(await until(() => p.events.find((e) => e.type === "bot")), { type: "bot", bot: { id, name: "Ledger", job: "Ledger", does: "Never guesses a number.", colour: "green", team: "oohki", model: null } }); assert.match(a.oohki.bots.list().find((b) => b.id === id)!.role, /Never guesses a number\./);
	const one = await a.ask("say", { bot: id, text: "Keep this for me." }); await ended(p, one.id); assert.deepEqual(p.events.findLast((e) => e.type === "holds" && e.bot === id), { type: "holds", bot: id, holds: { kept: [{ n: 1, quote: "Keep this for me.", said: today() }], open: [], sites: [], uploads: [], services: [], times: [] } });
	assert.equal(p.events.findLast((e) => e.type === "turn")!.bot, id); assert.equal(a.oohki.bots.turns("oohki").length, 0); assert.deepEqual(a.oohki.bots.facts("oohki"), []); assert.notEqual(a.oohki.bots.filesOf(id), a.oohki.bots.filesOf("oohki"));
	assert.equal((await a.ask("change", { id, name: "Bookkeeper", does: "Bills.", colour: "pink" })).ok, true); const again = (await a.page()).state().bots.find((b) => b.id === id)!; assert.deepEqual([again.name, again.does, again.colour, again.turns.length], ["Bookkeeper", "Bills.", "pink", 1]);
	assert.equal((await a.ask("dismiss", { bot: "oohki" })).ok, false, "the chief stays"); assert.equal((await a.ask("dismiss", { bot: id })).ok, true); await until(() => p.events.some((e) => e.type === "left" && e.bot === id)); assert.deepEqual(bots(), ["oohki", "ledger-2"]);
	assert.ok(fs.existsSync(path.join(a.home, "oohki/dismissed", id, "bot.json"))); assert.equal((await a.ask("say", { bot: id, text: "hi" })).status, 404); assert.equal((await a.ask("hire", { name: "Ledger", does: "", colour: "green" })).id, "ledger-3", "an id is never given twice"); await a.close();
	const b = await app({ home: a.home, keys: a.keys }); assert.deepEqual(b.oohki.faces().map((f) => [f.id, f.colour]), [["oohki", "ink"], ["ledger-3", "green"], ["ledger-2", "blue"]]); await b.close();
});

test("nobody gets the name of another, also not when it is changed; a name begins without @", async () => {
	const a = await connected(() => "ok"); await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" }); await a.ask("hire", { name: "Writer", does: "writes", colour: "coral" }); const again = await a.ask("hire", { name: " @builder ", does: "", colour: "green" }); assert.equal(again.status, 400); assert.equal(again.error!.message, "There is a Bot called builder already."); assert.equal((await a.ask("change", { id: "writer", name: "OOHKI", does: "", colour: "coral" })).status, 400);
	assert.equal((await a.ask("change", { id: "writer", name: "writer", does: "writes more", colour: "coral" })).ok, true); a.oohki.bots.change("writer", { name: "Builder", role: "x" }); assert.equal((await a.ask("change", { id: "writer", name: "Builder", does: "had it before", colour: "pink" })).ok, true, "two that had one name already can still be changed otherwise"); assert.equal((await a.ask("hire", { name: "@@Ann", does: "", colour: "green" })).id, "ann"); assert.equal(a.oohki.who("ann").name, "Ann"); await a.close();
});

test("a Bot that is at work or waits for the person is not let go; what cannot be a Bot is refused", async () => {
	const a = await connected((m) => lastIsResult(m) ? "ok" : { tool: "schedule", input: { title: "One", task: "Look.", time: "09:00" } }), p = await a.page(), { id } = await a.ask("hire", { name: "Reader", does: "", colour: "violet" });
	const line = (await a.ask("say", { bot: id, text: "one" })).id, card = await until(() => p.turns.get(line)?.steps.find((s) => s.card)); assert.equal((await a.ask("dismiss", { bot: id })).ok, false); assert.equal((await a.ask("answer", { card: card.card!, yes: true })).ok, false, "a card is answered to the Bot that asks"); await a.ask("answer", { bot: id, card: card.card!, yes: false }); await ended(p, line); assert.equal((await a.ask("dismiss", { bot: id })).ok, true);
	for (const body of [{ name: " ", does: "", colour: "blue" }, { name: "A", does: "", colour: "yellow" }, { name: 5, does: "", colour: "blue" }]) assert.equal((await a.ask("hire", body as never)).status, 400); assert.equal((await a.ask("change", { id: "nobody", name: "A", does: "", colour: "blue" })).status, 404); assert.equal(a.oohki.faces().length, 1); await a.close();
});

test("what was said is found in every conversation, the newest first, as one line without marks", async () => {
	const a = await connected(() => "Two things:\n\n- **Hotel:** the small one by the harbour, three nights"), p = await a.page(), { id } = await a.ask("hire", { name: "Reader", does: "", colour: "violet" });
	const one = await a.ask("say", { text: "Which HOTEL was it?" }); await ended(p, one.id); const two = await a.ask("say", { bot: id, text: "And the food?" }); await ended(p, two.id);
	const { found } = await a.ask("find", { text: " hotel " }); assert.deepEqual(found.map((f) => [f.bot, f.line, f.byBot]), [[id, two.id, true], ["oohki", one.id, false], ["oohki", one.id, true]]); assert.equal(found[0]!.text, "Two things: - Hotel: the small one by the harbour, three nights"); assert.deepEqual((await a.ask("find", { text: "  " })).found, []); await a.close();
});

test("a Bot has a job from the start and a name that the person can change: the chief finds it by both, and it is told of both", async () => {
	const says: string[] = [], a = await connected((m) => { says.push(JSON.stringify(m)); return lastSaid(m) === "Go." && !JSON.stringify(m).includes("Given to") ? { tool: "give_task", input: { to: "Tester", title: "Try", task: "Try it." } } : "ok"; }), p = await a.page(), { id } = await a.ask("hire", { name: "", job: "Tester", does: "tries it", colour: "green" });
	assert.deepEqual([id, a.oohki.who(id).name, a.oohki.who(id).job], ["tester", "Tester", "Tester"]); assert.ok((await a.ask("change", { id, name: "Ada", does: "tries it", colour: "green" })).ok); assert.deepEqual([a.oohki.who(id).name, a.oohki.who(id).job], ["Ada", "Tester"]);
	const { id: line } = await a.ask("say", { text: "Go." }), done = await ended(p, line); assert.equal(done.steps[0]!.state, "done"); await a.oohki.bots.quiet(); assert.equal(a.oohki.bots.turns(id).length, 1);
	const { id: other } = await a.ask("hire", { name: "Bo", job: "Writer", does: "", colour: "pink" }); assert.deepEqual([other, a.oohki.who(other).name, a.oohki.who(other).job], ["writer", "Bo", "Writer"]); await ended(p, (await a.ask("say", { bot: other, text: "Hi" })).id);
	await a.ask("change", { id, name: " ", does: "tries it", colour: "green" }); assert.equal(a.oohki.who(id).name, "Tester"); assert.equal((await a.ask("hire", { name: "", does: "", colour: "pink" })).error !== undefined, true); await a.close();
});
