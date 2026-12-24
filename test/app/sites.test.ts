// A site with a server that a Bot has tried: the person finds it among what was made, and a click starts it for them.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { PageMade } from "../../src/app/api.ts";
import type { Tried } from "../../src/app/stage.ts";
import { newHome, textOf, until } from "../bot/scripted.ts";
import { connected, ended, lastIsResult, lastSaid } from "./page.ts";

const MAC = { skip: process.platform === "darwin" ? false : "commands run on a Mac only" };
const SEEN = { size: [1000, 700], ms: 500, text: "", looks: ["/x/look-1.jpg"], js: [], wrong: [], missing: [] } as const;
/** Says who it is, how often it was asked since it began, and what it may not do. */
const SHOP = `import http from "node:http"; import fs from "node:fs"; let n = 0; const may = (f) => { try { fs.writeFileSync(f, "x"); return true; } catch { return false; } };
http.createServer((q, r) => r.end(JSON.stringify({ n: ++n, pid: process.pid, wrote: may("orders.db"), out: may(process.env.OUT ?? "/etc/x") }))).listen(Number(process.env.PORT), "127.0.0.1");`;
const page = (title: string): string => `<!doctype html><title>${title}</title>`, serve = "cd shop && node server.mjs", short = ({ title, path, how }: PageMade) => [title, path, how];
const put = (dir: string, files: Readonly<Record<string, string>>): void => { for (const [name, text] of Object.entries(files)) { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); } };
const gone = (at: string): Promise<boolean> => fetch(at).then(() => false, () => true), from = async (at: string) => await (await fetch(at)).json() as { n: number; pid: number; wrote: boolean; out: boolean };

/** `site`: false where there is no window. The Bot tries what it is told, as JSON, and says every other line back. */
async function shop({ home, site = true }: { home?: string; site?: boolean } = {}) {
	const heard: string[] = [], visits: { at: string; name: string; over: () => void }[] = [], shown: string[] = [], bots: string[] = []; let title = "Shop";
	const a = await connected((m) => { const said = lastSaid(m).split("\n")[0]!; if (!said.startsWith("{")) return said; const input = JSON.parse(said) as { serve?: string }; if (!lastIsResult(m)) return { tool: input.serve ? "try_page" : "read_file", input }; heard.push(textOf(m.at(-1)!.content)); return "Seen."; }, {
		...(home ? { home } : {}), stage: async ({ at }): Promise<Tried> => { bots.push(at!); return { ...SEEN, title }; },
		openers: { folder: (f) => { shown.push(f); }, ...(site ? { window: (f: string) => { shown.push(`window ${f}`); }, site: (at: string, name: string) => new Promise<void>((over) => { visits.push({ at, name, over }); }) } : {}) },
	}), own = a.oohki.bots.filesOf("oohki");
	return { ...a, own, visits, shown, bots, made: async () => (await a.ask("made", {})).made, tried: async (input: object, called = "Shop"): Promise<string> => { title = called; await a.ask("say", { text: JSON.stringify(input) }); await a.oohki.bots.quiet(); return heard.at(-1)!; } };
}

test("what a Bot has tried with its server is one thing in the list; a click starts it for the person alone, and closed it ends", MAC, async () => {
	const s = await shop(); put(s.own, { "shop/server.mjs": SHOP, "shop/public/index.html": page("Shop"), "shop/docs/help.html": page("Help"), "games/night/index.html": page("Night") }); assert.deepEqual((await s.made()).map(short).sort(), [["Help", "shop/docs/help.html", "window"], ["Night", "games/night", "window"], ["Shop", "shop/public", "window"]], "nobody has started it yet");
	assert.match(await s.tried({ path: "/", serve }), /^"Shop"/); assert.deepEqual((await s.made()).map(short).sort(), [["Help", "shop/docs/help.html", "window"], ["Night", "games/night", "window"], ["Shop", "shop", "window"]]);
	assert.equal((await s.ask("open", { path: "shop" })).ok, true); const [v] = s.visits; assert.equal(v!.name, "Shop"); assert.notEqual(new URL(v!.at).origin, new URL(s.bots[0]!).origin, "not the one that the Bot tries"); const first = await from(v!.at); assert.deepEqual([first.n, first.wrote, first.out], [1, true, false], "held as the Bot's own commands are");
	await s.tried({ path: "/", serve, anew: true }); assert.equal((await from(v!.at)).pid, first.pid, "the Bot can go on with its own"); assert.equal((await s.ask("open", { path: "shop" })).ok, true); assert.equal(s.visits[1]!.at, v!.at, "the same place, so what the page has kept is there"); const second = await from(v!.at); assert.notEqual(second.pid, first.pid, "and as the site is now");
	for (const x of s.visits) x.over(); while (!await gone(v!.at)) await new Promise((r) => setTimeout(r, 50)); assert.equal(await gone(s.bots.at(-1)!), false);
	assert.equal((await s.ask("open", { path: "shop" })).ok, true); const { id } = await s.ask("say", { text: "It is in `shop`, see shop/docs/help.html." }), names = (await ended(await s.page(), id)).names!; assert.deepEqual(names.map((n) => [n.said, n.path, n.how]), [["shop", "shop", "window"], ["shop/docs/help.html", "shop/docs/help.html", "window"]]);
	const last = s.visits.at(-1)!.at; await s.close(); assert.ok(await gone(last), "nothing goes on without Oohki");
	const again = await shop({ home: s.home }); assert.ok((await again.made()).some((m) => m.path === "shop")); const both = await Promise.all([again.oohki.open({ bot: "oohki" }, "shop"), again.oohki.open({ bot: "oohki" }, "shop/")]); assert.deepEqual(both.map((b) => b.ok), [true, true], "days later too"); assert.equal(again.visits[1]!.at, again.visits[0]!.at, "two clicks are one"); assert.equal((await from(again.visits[0]!.at)).n, 1);
	fs.writeFileSync(path.join(again.own, "shop/server.mjs"), `console.error("no such table"); process.exit(1);`); const broken = await again.ask("open", { path: "shop" }); assert.equal(broken.ok, false); assert.match(broken.wrong!, /ended before it could be reached\. It printed:\nno such table/); fs.rmSync(path.join(again.own, "shop"), { recursive: true }); assert.deepEqual(await again.ask("open", { path: "shop" }), { ok: false, status: 200 }); assert.deepEqual((await again.made()).map(short), [["Night", "games/night", "window"]]); await again.close();
});

test("it begins at its front page once the Bot was there; at the top of a folder it hides nothing; what is not in Oohki's folders is not kept", MAC, async () => {
	const s = await shop(); put(s.own, { "server.mjs": SHOP, "index.html": page("Shop"), "games/night/index.html": page("Night") }); const top = "node server.mjs", site = async () => (await s.made()).find((m) => m.path === "."), opened = async (): Promise<string> => { assert.equal((await s.ask("open", { path: "." })).ok, true); const { at } = s.visits.at(-1)!, { pathname, search } = new URL(at); return pathname + search; };
	assert.equal((await s.ask("open", { path: "." })).ok, false); await s.tried({ path: "/cart?x=1", serve: top }, "Cart"); assert.equal((await site())!.title, "Cart"); assert.equal(await opened(), "/cart?x=1"); await s.tried({ path: "/", serve: top }, "Shop &amp; more"); await s.tried({ path: "/admin", serve: top }, "Admin"); assert.equal((await site())!.title, "Shop & more"); assert.equal(await opened(), "/");
	assert.deepEqual((await s.made()).map((m) => m.path).sort(), [".", "games/night", "index.html"], "a page with another title is another page");
	const out = newHome(); put(out, { "server.mjs": SHOP }); const { id } = await s.ask("say", { text: JSON.stringify({ path: path.join(out, "server.mjs") }) }), p = await s.page(); await s.ask("answer", { card: (await until(() => p.turns.get(id)?.steps.find((x) => x.card))).card!, yes: true }); await s.oohki.bots.quiet(); const kept = fs.readFileSync(path.join(s.home, "oohki/sites.json"), "utf8"); assert.match(await s.tried({ path: "/", serve: `cd ${out} && node server.mjs` }), /^"Shop"/); assert.equal(fs.readFileSync(path.join(s.home, "oohki/sites.json"), "utf8"), kept); await s.close();
	const without = await shop({ home: s.home, site: false }); assert.deepEqual((await without.made()).find((m) => m.path === ".")!.how, "folder"); assert.equal((await without.ask("open", { path: "." })).ok, true); assert.deepEqual(without.shown, [without.own], "without a window it is shown where it is"); await without.close();
});
