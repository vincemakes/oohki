// A site with a server of its own, begun by the tool and served from the Bot's box. The page itself is tested in test/desktop.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { Trial, Tried } from "../../src/app/stage.ts";
import { textOf } from "../bot/scripted.ts";
import { connected, lastIsResult, lastSaid } from "./page.ts";

const MAC = { skip: process.platform === "darwin" ? false : "commands run on a Mac only" };
const SEEN: Tried = { title: "Shop", size: [1000, 700], ms: 500, text: "", looks: ["/x/look-1.jpg"], js: [], wrong: [], missing: [] };
const SHOP = `import http from "node:http"; import fs from "node:fs"; let n = 0; console.log("up", process.pid);
http.createServer(async (q, r) => { console.log(q.url); if (q.url !== "/reach") return r.end(String(++n)); const got = {}; for (const u of JSON.parse(fs.readFileSync("ask.json", "utf8"))) got[u] = await fetch(u, { signal: AbortSignal.timeout(3000) }).then((x) => x.status, (e) => e.cause?.code ?? e.name); r.end(JSON.stringify(got)); }).listen(Number(process.env.PORT), process.env.ON ?? "127.0.0.1");`;

async function shop() {
	const heard: string[] = [], trials: (Trial & { got: string })[] = [], a = await connected((m) => { if (!lastIsResult(m)) return { tool: "try_page", input: JSON.parse(lastSaid(m).split("\n")[0]!) as object }; heard.push(textOf(m.at(-1)!.content)); return "Seen."; }, { stage: async (trial) => { trials.push({ ...trial, got: trial.at ? await (await fetch(trial.at)).text() : "" }); return SEEN; } }), own = a.oohki.bots.placeOf("oohki").own;
	fs.mkdirSync(path.join(own, "shop"), { recursive: true }); fs.writeFileSync(path.join(own, "shop/server.mjs"), SHOP);
	return { ...a, own, trials, tried: async (input: object): Promise<string> => { await a.ask("say", { text: JSON.stringify(input) }); await a.oohki.bots.quiet(); return heard.at(-1)!; } };
}
const serve = "cd shop && node server.mjs", gone = (at: string): Promise<boolean> => fetch(at).then(() => false, () => true);

test("its server begins once, goes on between calls, says what it prints, begins again after a change, and ends with Oohki", MAC, async () => {
	const s = await shop(); assert.match(await s.tried({ path: "/", serve }), /^"Shop"[^]*The server printed:\nup \d+\n\/$/); assert.match(await s.tried({ path: "/cart?x=1", serve }), /The server printed:\n\/cart\?x=1$/);
	assert.deepEqual(s.trials.map((t) => [t.got, t.anew]), [["1", true], ["2", false]]); assert.equal(new URL(s.trials[1]!.at!).origin, new URL(s.trials[0]!.at!).origin); assert.equal(new URL(s.trials[1]!.at!).pathname, "/cart"); await s.tried({ path: "/", serve, anew: true }); assert.deepEqual([s.trials[2]!.got, s.trials[2]!.anew], ["1", true]); assert.ok(await gone(s.trials[0]!.at!), "the first one has ended");
	assert.match(await s.tried({ path: "http://example.com/", serve }), /address on your own server/); assert.equal(s.trials.length, 3); assert.match(await s.tried({ path: "/", serve: "echo no such thing >&2; exit 1" }), /ended before it could be reached\. It printed:\nno such thing/);
	await s.tried({ path: "/", serve }); const { at } = s.trials.at(-1)!; assert.equal(await gone(at!), false); await s.close(); assert.ok(await gone(at!), "nothing goes on without Oohki");
});

test("it reaches itself and nothing else, and one that others in the network could reach is ended", MAC, async (t) => {
	let asked = 0; const other = http.createServer((_, r) => { asked++; r.end("other"); }); await new Promise<void>((r) => other.listen(0, "127.0.0.1", r)); t.after(() => other.close()); const s = await shop(), there = `http://127.0.0.1:${(other.address() as { port: number }).port}/`;
	await s.tried({ path: "/", serve }); const { at } = s.trials[0]!, port = new URL(at!).port; fs.writeFileSync(path.join(s.own, "shop/ask.json"), JSON.stringify([`http://127.0.0.1:${port}/`, there, s.served.url, "http://1.1.1.1/"])); await s.tried({ path: "/reach", serve }); const got = JSON.parse(s.trials[1]!.got) as Record<string, unknown>;
	assert.equal(got[`http://127.0.0.1:${port}/`], 200); for (const u of [there, s.served.url, "http://1.1.1.1/"]) assert.equal(got[u], "EPERM", u); assert.equal(asked, 0);
	for (const on of ["0.0.0.0", "::"]) { const n = s.trials.length; assert.match(await s.tried({ path: "/", serve: `cd shop && ON=${on} node server.mjs` }), /others in the same network could have reached it\. Let it listen on 127\.0\.0\.1 only/); assert.equal(s.trials.length, n, "it is not even opened"); } await s.close();
});
