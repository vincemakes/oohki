import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { KeysUntilExit } from "../../src/app/keys.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, connected, ended, lastIsResult, lastSaid, open, service } from "./page.ts";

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
	const answer = (m: { role: string; content: unknown }[]) => lastIsResult(m) ? "kept" : { tool: "remember", input: { quote: said, note: "the one by the lake" } };
	const a = await connected(answer, { keys }), first = await a.page(), { id } = await a.ask("say", { text: said });
	const card = await until(() => first.turns.get(id)?.steps.find((s) => s.card)?.card); first.close();
	const again = await a.page(); assert.equal(again.turns.get(id)?.steps[0]?.card, card); assert.equal(again.turns.get(id)?.state, "waiting");
	await a.served.close(); await a.oohki.bots.close();
	const b = await app({ home: a.home, keys }); assert.equal(b.oohki.token, a.oohki.token);
	const back = await b.page(); await until(() => back.turns.get(id)?.steps[0]?.card === card);
	const both = await Promise.all([b.ask("answer", { card, yes: true }), b.ask("answer", { card, yes: true })]); assert.deepEqual(both.map((x) => x.ok).sort(), [false, true]);
	const done = await ended(back, id); assert.equal(done.steps[0]!.memory?.added, `${said} (the one by the lake)`);
	await b.close(); a.service.close();
});

test("stop, take back, and undo of what was kept, all seen on the page", async () => {
	const said = "I never fly at night.";
	const a = await connected((m) => lastSaid(m) === said ? lastIsResult(m) ? "ok" : { tool: "remember", input: { quote: said } } : lastSaid(m) === "wait" ? { tool: "remember", input: { quote: "wait", note: "ask me" } } : "ok"), p = await a.page();
	const long = await a.ask("say", { text: "wait" }), behind = await a.ask("say", { text: "not this one" }); await until(() => p.turns.get(long.id)?.state === "waiting" && p.turns.get(behind.id)?.state === "queued");
	assert.equal((await a.ask("drop", { line: behind.id })).ok, true); await until(() => !p.turns.has(behind.id));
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
	const p = await open(a.served.url, a.oohki.token), first = p.state(); assert.deepEqual([first.turns.length, first.more, first.turns.at(-1)!.said], [40, true, "line 95"]);
	const b = await a.ask("older", { before: first.turns[0]!.id }), c = await a.ask("older", { before: b.turns[0]!.id }); assert.deepEqual([b.turns.length, b.more, c.turns.length, c.more, c.turns[0]!.said], [40, true, 15, false, "line 1"]); await a.close();
});

test("what cannot be a line is refused and nothing is kept", async () => {
	const a = await app(); for (const [body, status] of [[{ text: "  " }, 400], [{ text: 5 }, 400], [{}, 400], [{ text: "x".repeat(1 << 20) }, 413], [{ text: "x".repeat(5 << 20) }, 413]] as const) assert.equal((await a.ask("say", body as never)).status, status);
	assert.equal(a.oohki.bots.turns("oohki").length, 0); await a.close();
});

test("a card about something kept shows what it is about", async () => {
	const said = "I never fly at night.", a = await connected((m) => lastIsResult(m) ? "ok" : lastSaid(m) === said ? { tool: "remember", input: { quote: said } } : { tool: "forget", input: { fact: 1 } }), p = await a.page();
	await a.ask("say", { text: said }); const { id } = await a.ask("say", { text: "What else?" }); const card = await until(() => p.turns.get(id)?.steps.find((s) => s.card)); assert.equal(card.concerns, said);
	await a.ask("answer", { card: card.card!, yes: false }); assert.equal((await ended(p, id)).steps[0]!.state, "refused"); assert.equal(a.oohki.bots.facts("oohki").length, 1); await a.close();
});

test("what a change in memory makes of older steps is seen at once: only what is still as it was left can be undone", async () => {
	const A = "Budget is 8000.", B = "Make it 9000.", a = await connected((m) => lastIsResult(m) ? "ok" : { tool: "remember", input: { quote: lastSaid(m), ...(lastSaid(m) === B ? { replaces: 1 } : {}) } }), p = await a.page(), undoable = (id: number) => p.turns.get(id)?.steps[0]?.memory?.undoable;
	const one = (await a.ask("say", { text: A })).id; await until(() => undoable(one)); const two = (await a.ask("say", { text: B })).id; await ended(p, two); await until(() => undoable(two) && undoable(one) === false);
	assert.equal((await a.ask("undo", { line: one, execution: p.turns.get(one)!.steps[0]!.execution! })).ok, false); assert.equal((await a.ask("undo", { line: two, execution: p.turns.get(two)!.steps[0]!.execution! })).ok, true); await until(() => undoable(one)); assert.deepEqual(a.oohki.bots.facts("oohki").map((f) => f.quote), [A]);
	const pause = () => new Promise((r) => setTimeout(r, 200)); await pause(); const heard = p.events.length; await pause(); assert.equal(p.events.length, heard, "it settles"); await a.close();
});

test("a step names its file as the person would; an opened folder can be closed again, and the page is told", async () => {
	const shown: string[] = [], person = fs.realpathSync(newHome()), dir = path.join(person, "Bills"); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, "a.txt"), "12");
	const calls = [{ tool: "open_folder", input: { path: dir, why: "to add them up" } }, { tool: "read_file", input: { path: path.join(dir, "a.txt") } }, { tool: "write_file", input: { path: "sum.txt", content: "12" } }]; let n = 0;
	const a = await connected(() => calls[n++] ?? "ok", { person, reveal: (p) => { shown.push(p); } }), p = await a.page(), { id } = await a.ask("say", { text: "add up" });
	const card = await until(() => p.turns.get(id)?.steps.find((s) => s.card)); assert.equal(card.place, "~/Bills"); await a.ask("answer", { card: card.card!, yes: true }); const done = await ended(p, id);
	assert.deepEqual(done.steps.map((s) => s.place), ["~/Bills", "~/Bills/a.txt", "sum.txt"]); assert.deepEqual(done.steps.map((s) => s.open), [true, undefined, undefined]);
	assert.equal((await a.ask("close", { line: id, folder: "~/Bills" })).ok, true); await until(() => p.turns.get(id)!.steps[0]!.open === false); assert.deepEqual(a.oohki.bots.opened("oohki"), []); assert.equal((await a.ask("close", { line: id, folder: "~/Bills" })).ok, false);
	assert.equal((await a.ask("files", {})).ok, true); assert.deepEqual(shown, [a.oohki.bots.filesOf("oohki")]); await a.close();
});
