import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { KeysUntilExit, MacKeychain } from "../../src/app/keys.ts";
import { ModelError, placeOf } from "../../src/app/models.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, lastSaid, service } from "./page.ts";

// New every time: a fixed one would also be found in the command line of whoever wrote or searched this file.
const KEY = `sk-${randomBytes(12).toString("hex")}`, files = (dir: string): string[] => fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());

test("the key is nowhere but in the keychain: not in a file, an answer, or what Oohki prints", async (t) => {
	const printed: string[] = []; for (const way of ["log", "error", "warn"] as const) t.mock.method(console, way, (...a: unknown[]) => { printed.push(a.map(String).join(" ")); });
	const s = await service(KEY, (m) => `about ${lastSaid(m)}`), a = await app(), p = await a.page(), answers: unknown[] = [];
	answers.push(await a.ask("provide", { source: "other", address: s.at, key: `"${KEY}"\n` }), await a.ask("connect", { source: "other", address: s.at, key: ` ${KEY} `, model: "small" }));
	const { id } = await a.ask("say", { text: "keys" }); await until(() => p.turns.get(id)?.state === "done");
	s.refuse(); answers.push(await a.ask("connect", { source: "other", address: s.at, key: KEY, model: "small" }), await a.ask("say", { text: "and now it is refused" })); await until(() => [...p.turns.values()].at(-1)!.state === "failed"); s.close();
	const everything = [JSON.stringify(answers), JSON.stringify(p.events), printed.join("\n"), ...files(a.home).map((f) => fs.readFileSync(f, "latin1"))];
	assert.match(JSON.stringify(answers), /refused/); assert.ok(everything.length > 5); for (const e of everything) for (const form of [KEY, Buffer.from(KEY).toString("hex"), Buffer.from(KEY).toString("base64").slice(0, 20)]) assert.ok(!e.includes(form));
	assert.ok(s.heard.every((h) => h.key === `Bearer ${KEY}`)); await a.close();
	for (const f of ["", "page-token"]) assert.equal(fs.statSync(path.join(a.home, "oohki", f)).mode & 0o077, 0, `others on this computer can read ${f || "the folder"}`);
});

test("a refused key changes nothing: the good connection stays", async () => {
	const s = await service(KEY, () => "still here"), a = await app(); await a.ask("connect", { source: "other", address: s.at, key: KEY, model: "small" });
	const bad = await a.ask("connect", { source: "other", address: s.at, key: "sk-wrong-000", model: "small" }); assert.deepEqual([bad.status, bad.error!.code], [422, "auth"]);
	const none = await a.ask("connect", { source: "other", address: s.at, model: "imaginary" }); assert.equal(none.error!.code, "no_model");
	const p = await a.page(), { id } = await a.ask("say", { text: "hi" }); await until(() => p.turns.get(id)?.state === "done"); assert.equal(a.oohki.model!.model, "small"); await a.close(); s.close();
});

test("a key is for one place: another address is never sent it, not even by a redirect", async () => {
	const s = await service(KEY, () => ""), other = await service("something else", () => ""), a = await app(); await a.ask("connect", { source: "other", address: s.at, key: KEY, model: "small" });
	assert.equal((await a.ask("provide", { source: "other", address: other.at })).status, 422); assert.deepEqual(other.heard.map((h) => h.key), [undefined]);
	const http = await import("node:http"), away = http.createServer((_, res) => { res.writeHead(302, { location: `${other.at}/models` }).end(); }); await new Promise<void>((r) => away.listen(0, "127.0.0.1", r));
	assert.equal((await a.ask("provide", { source: "other", address: `http://127.0.0.1:${(away.address() as { port: number }).port}`, key: KEY })).error!.code, "unreachable"); assert.equal(other.heard.length, 1); away.close(); await a.close(); s.close(); other.close();
});

test("a service that wants to know which requests are one conversation is told so, by a name that says nothing; no other is", async (t) => {
	const s = await service(null, () => "ok"), real = globalThis.fetch, asked: { host: string; name: string | null }[] = [];
	t.mock.method(globalThis, "fetch", (async (to: string | URL | Request, how?: RequestInit) => {
		const url = to instanceof Request ? to.url : String(to), headers = new Headers(how?.headers ?? (to instanceof Request ? to.headers : undefined));
		if (/\/chat\/completions$/.test(url)) asked.push({ host: new URL(url).hostname, name: headers.get("CommandCode-Session-Id") });
		return real(url.replace(/^https:\/\/api\.commandcode\.ai\/provider\/v1/, s.at), how);
	}) as typeof fetch);
	const say = async (a: Awaited<ReturnType<typeof app>>, bot: string, text: string): Promise<string | null> => { const p = await a.page(), { id } = await a.ask("say", { bot, text }); await until(() => p.turns.get(id)?.state === "done"); p.close(); return asked.at(-1)!.name; };
	let a = await app(); const { home, keys } = a; assert.ok((await a.ask("connect", { source: "other", address: "https://api.commandcode.ai/provider/v1", key: KEY, model: "small" })).ok);
	const { id: other } = await a.ask("hire", { name: "Tax papers", does: "", colour: "blue" }) as { id: string }, first = await say(a, "oohki", "one");
	assert.match(first!, /^[0-9a-f]{32}$/); assert.equal(await say(a, "oohki", "two"), first); const theirs = await say(a, other, "one"); assert.match(theirs!, /^[0-9a-f]{32}$/); assert.notEqual(theirs, first);
	await a.close(); a = await app({ home, keys }); assert.equal(await say(a, "oohki", "after a restart"), first);
	assert.ok((await a.ask("connect", { source: "other", address: s.at, model: "small" })).ok); assert.equal(await say(a, "oohki", "elsewhere"), null); assert.equal(asked.at(-1)!.host, "127.0.0.1"); await a.close(); s.close();
});

test("addresses: https anywhere, plain http only at home, no key inside", () => {
	for (const good of ["https://api.example.com/v1/", "http://localhost:1234/v1", "http://192.168.1.20:11434/v1", "http://100.101.102.103:8080", "http://[::1]:9"]) assert.ok(placeOf("other", good).at);
	for (const bad of ["http://api.example.com/v1", "http://192.168.1.20.evil.example", "https://me:secret@api.example.com", "https://api.example.com/v1?key=abc", "ftp://x", "", "not an address"]) assert.throws(() => placeOf("other", bad), ModelError, bad);
	assert.equal(placeOf("other", "https://api.example.com/v1/").account, placeOf("other", " https://api.example.com/v1 ").account); assert.equal(placeOf("anthropic", "https://evil.example").at, "https://api.anthropic.com");
});

test("the Mac's keychain: a key comes back as it was, a new one replaces it, no command line shows it", { skip: process.platform !== "darwin" && "only on a Mac" }, async (t) => {
	const file = path.join(newHome(), "test.keychain-db"), before = execFileSync("security", ["list-keychains"], { encoding: "utf8" }), run = (...a: string[]) => execFileSync("security", a, { stdio: "pipe" });
	run("create-keychain", "-p", "test", file); t.after(() => run("delete-keychain", file)); run("unlock-keychain", "-p", "test", file);
	const keys = new MacKeychain(file), odd = `sk-"quoted"\\and'$(touch x)\`-;#%`; assert.equal(await keys.get("openai"), undefined);
	const seen: string[] = []; let on = true; const look = (async () => { while (on) seen.push(await new Promise<string>((r) => execFile("ps", ["-axwwo", "args"], { maxBuffer: 1 << 26 }, (_, o) => r(o)))); })();
	for (const k of [KEY, odd, KEY]) { await keys.set("openai", k); assert.equal(await keys.get("openai"), k); } await keys.set(`other https://x.example/"a b"`, odd); on = false; await look;
	assert.equal(await keys.get(`other https://x.example/"a b"`), odd); assert.equal(await keys.get("openai"), KEY); assert.ok(seen.length); assert.ok(!seen.join().includes(KEY) && !seen.join().includes(Buffer.from(KEY).toString("hex")));
	// A sign-in is longer than the tool takes at once.
	const long = randomBytes(2_600).toString("hex"), entries = (): number => execFileSync("security", ["dump-keychain", file], { encoding: "utf8" }).split("Oohki model key").length - 1, few = entries();
	await keys.set("openai", long); assert.equal(await keys.get("openai"), long); assert.ok(entries() > few); run("add-generic-password", "-U", "-s", "Oohki model key", "-a", "openai part 2", "-w", "from another time", file); assert.equal(await keys.get("openai"), undefined, "half of one is none");
	await keys.set("openai", long); await keys.set("openai", KEY); assert.equal(await keys.get("openai"), KEY); assert.equal(entries(), few, "and nothing is left of it"); await keys.remove("openai"); await keys.remove("openai"); assert.equal(await keys.get("openai"), undefined);
	assert.equal(execFileSync("security", ["list-keychains"], { encoding: "utf8" }), before, "the person's own list of keychains is as it was");
});

test("without a keychain a key is kept only while Oohki runs", async () => { const k = new KeysUntilExit(); await k.set("a", "b"); assert.equal(await k.get("a"), "b"); assert.equal(await new KeysUntilExit().get("a"), undefined); });
