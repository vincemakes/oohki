// A home made by Oohki 0.1.0, which was killed in the middle of its work, and what today's Oohki makes of it. `home-0.1.0.json.gz` is
// what 0.1.0 itself wrote, with stand-ins: all in it is made up. <root>, <service> and <host> stand for where it was.
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
import type { PageTurn } from "../../src/app/api.ts";
import { KeysUntilExit } from "../../src/app/keys.ts";
import { DAY, HOUR, newHome, until } from "../bot/scripted.ts";
import { talker } from "../harness/stand.ts";
import { app, lastSaid, service, standsFor } from "./page.ts";

process.env["TZ"] = "UTC";
const ended = (state: string): boolean => ["done", "stopped", "limit"].includes(state);
interface Seen { readonly turns: Record<string, { readonly id: number; readonly at: number; readonly said: string; readonly state: string; readonly reply: string; readonly steps: readonly [string, string][] }[]>; readonly goals: readonly (readonly [number, string, string, readonly unknown[]])[]; readonly holds: Record<string, object>; readonly teams: readonly unknown[]; readonly money: { readonly month: number } }

/** Opens it so long after it went down. The model does what a line tells it to. */
async function takenUp(t: TestContext, later: number) {
	const root = fs.realpathSync(newHome()), heard: string[] = [], s = await service("sk-made-up-key-1", (m) => {
		const said = lastSaid(m), n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length, says = /^say: (.*)$/m.exec(said)?.[1] ?? "Seen.", call = JSON.parse(/^do: (\[.*\])$/m.exec(said)?.[1] ?? "[]")[n];
		heard.push(JSON.stringify(m.slice(m.findLastIndex((x) => x.role === "user")))); return call && call.tool !== "hang" ? call : says;
	});
	s.says.lists = [{ id: "small", context_length: 60_000, pricing: { prompt: "0.000001", completion: "0.000002" } }, { id: "large", context_length: 50_000 }]; standsFor(t, "https://openrouter.ai/api/v1", s.at);
	// It went down while a Bot's command for Xcode was under way, which the stand-in begins once more. Where there is an Xcode that would last.
	const { now, seen, files } = JSON.parse(gunzipSync(fs.readFileSync(path.join(import.meta.dirname, "home-0.1.0.json.gz"))).toString().replaceAll("xcode-begun.txt; sleep 600", "xcode-begun.txt").replaceAll("<root>", root).replaceAll("<service>", s.at).replaceAll("<host>", new URL(s.at).origin)) as { now: number; seen: Seen; files: Record<string, string | { base64: string }> };
	for (const [name, text] of Object.entries(files)) { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); if (name.endsWith(".sqlite")) { const db = new DatabaseSync(file, { enableForeignKeyConstraints: false }); db.exec(text as string); db.close(); } else fs.writeFileSync(file, typeof text === "string" ? text : Buffer.from(text.base64, "base64")); }
	// Claude Code's sessions have a name that depends on where the Bot works.
	const db = new DatabaseSync(path.join(root, "oohki/oohki.sqlite")), session = (bot: string): string => { const { id, at } = db.prepare("SELECT id, at FROM stretch WHERE bot = ? ORDER BY n DESC").get(bot) as { id: string; at: number }, h = createHash("sha256").update(`${id} ${at} ${path.join(root, "oohki/bots", bot, "files")}`).digest("hex"); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; }, sessions = { writer: session("writer"), painter: session("painter") }; db.close();
	fs.mkdirSync(path.join(root, "claude"), { recursive: true }); for (const id of Object.values(sessions)) fs.writeFileSync(path.join(root, "claude", `session-${id}`), "");
	fs.mkdirSync(path.join(root, "person/Photos"), { recursive: true });
	const keys = new KeysUntilExit(); for (const k of ["openrouter", `other ${s.at}`]) await keys.set(k, "sk-made-up-key-1");
	const claude = talker(path.join(root, "claude")), clock = { now: now + later }, a = await app({ home: root, keys, runners: [claude.runner], person: path.join(root, "person"), now: () => clock.now }), page = await a.page();
	const turns = (bot: string): readonly PageTurn[] => a.oohki.page(bot, 1e6).turns, turn = (bot: string, id: number): PageTurn => turns(bot).find((x) => x.id === id)!, all = (): PageTurn[] => a.oohki.bots.list().flatMap((b) => turns(b.id));
	// The page says it shorter: what the Bots were told, word for word.
	const told = (since = 0): string[] => a.oohki.bots.list().flatMap((b) => a.oohki.bots.turns(b.id).filter((x) => x.id > since).map((x) => x.said));
	/** They say no to whatever still asks. */
	const ends = () => until(async () => { for (const { id } of a.oohki.bots.list()) for (const s of turns(id).flatMap((x) => x.steps)) if (s.card) await a.ask("answer", { bot: id, card: s.card, yes: false }); return all().every((x) => ended(x.state)); }, 30_000);
	let open = true; const close = async (): Promise<void> => { if (!open) return; open = false; page.close(); await a.close(); s.close(); }; t.after(close);
	return { ...a, root, seen, sessions, heard, claude, turns, turn, all, told, ends, close };
}
const short = (t: PageTurn): string[] => t.steps.map((s) => `${s.tool} ${s.state}`);

test("a home of 0.1.0, one hour later: all of it is there, and what was under way goes on", async (t) => {
	const c = await takenUp(t, HOUR), { oohki, seen } = c;
	// What had an end is shown as it was, also with steps that Oohki no longer has.
	for (const [bot, was] of Object.entries(seen.turns)) for (const w of was) if (ended(w.state)) { const { id, at, said, state, reply, steps } = c.turn(bot, w.id); assert.deepEqual({ id, at, said, state, reply, steps: steps.map((s) => [s.tool, s.state]) }, w); }
	const old = seen.turns["tester"]!.flatMap((w) => w.steps.map(([tool]) => tool)); assert.ok(old.includes("upload"));
	assert.deepEqual(oohki.goals().filter((g) => g.state !== "open").map((g) => [g.id, g.title, g.state]), [[1, "Cards", "done"], [2, "Songs", "stopped"]]);
	assert.deepEqual(oohki.teams.map((x) => [x.id, x.name]), seen.teams.with(0, ["oohki", ""]), "Oohki leads no team, and so there is none that has a name"); for (const [bot, held] of Object.entries(seen.holds)) assert.deepEqual(JSON.parse(JSON.stringify(oohki.holds(bot))), { ...held, uploads: [], services: [] }, bot);
	assert.deepEqual(oohki.bots.facts("oohki").map((f) => f.quote), ["I prefer coffee now.", "My sister is called Ada."]); assert.equal(fs.readdirSync(path.join(c.root, "oohki/pictures/oohki")).length, 1);
	assert.deepEqual(oohki.money.limits, { day: 7, month: 70 }); assert.ok(oohki.money.month >= seen.money.month, "what was spent counts");

	// The card that waits for a yes still does, with the model that was picked on it; one for a step that is gone asks nobody.
	const party = await until(() => c.turns("nest").at(-1)!.steps.find((s) => s.card)); assert.equal(party.plan!.title, "Party");
	assert.equal((await c.ask("answer", { bot: "nest", card: party.card!, yes: true })).ok, true);
	await c.ends();
	assert.deepEqual(oohki.goals().filter((g) => g.state === "open").map((g) => g.title).sort(), ["Dinner", "Games", "Party"]);

	// What nobody knows the end of is said so, to the Bot and on the page. No task is begun anew, and the chief hears of each once.
	const page = c.turns("builder").find((x) => x.steps.some((s) => s.tool === "run"))!; assert.deepEqual(short(page), ["write_file done", "run unknown"]); assert.equal(page.reply, "Built the page."); assert.ok(c.heard.some((h) => h.includes("not known whether it happened")));
	assert.ok(c.turns("builder").some((x) => x.said === "And make it blue." || x.meanwhile?.some((m) => m.said === "And make it blue.")), "what waited was read");
	const games = oohki.goals().find((g) => g.title === "Games")!; assert.deepEqual(games.tasks.map((x) => [x.title, x.state]), [["Page", "done"], ["Words", "done"], ["Try", "done"], ["Draw", "done"]]);
	const told = c.told(Math.max(...Object.values(seen.turns).flat().map((x) => x.id))).join("\n"); assert.ok(told.includes('Goal 4, "Games"'), "the goal stands with it"); for (const title of ["Page", "Words", "Try", "Draw"]) assert.equal(told.split(`"${title}", which you gave to`).length, 2, title);

	// On Claude Code they go on with the session they had. Everybody has the model they had.
	const used = c.claude.calls().map((x) => x.args), by = (id: string) => used.find((x) => x.includes(id)); for (const id of Object.values(c.sessions)) assert.equal(by(id)?.at(-2), "--resume");
	assert.ok(by(c.sessions.writer)!.join(" ").includes("--model sonnet --effort low")); assert.ok(!by(c.sessions.painter)!.includes("--model")); assert.ok(used.some((x) => x.join(" ").includes("--model opus --effort high")), "the new Bot has the one that was picked");
	assert.deepEqual([oohki.model!.source, oohki.model!.model], ["openrouter", "small"]); const { model, models, providers } = JSON.parse(fs.readFileSync(path.join(c.root, "oohki/settings.json"), "utf8")); assert.equal(model.window, undefined); assert.equal(models.builder.model, "large"); assert.deepEqual(providers.map((p: { source: string; models: unknown[] }) => [p.source, p.models]), [["openrouter", [{ id: "small", window: 60_000, price: [1, 1, 2] }]], ["other", [{ id: "large", window: 50_000 }]]]);

	// Opened once more it is the same, and nothing is done again.
	const before = c.all().map((x) => [x.id, x.state, x.reply]); await c.close();
	const db = new DatabaseSync(path.join(c.root, "oohki/oohki.sqlite")); assert.deepEqual((db.prepare("SELECT id, state FROM line ORDER BY id").all() as { id: number; state: string }[]).filter((x) => x.state !== "done" && x.state !== "stopped"), []); assert.equal(db.prepare("SELECT count(*) AS n FROM line").get()!["n"], before.length); db.close();
});

test("a home of 0.1.0, five days later: each schedule comes once and says what it missed, and a goal whose time is over is told so", async (t) => {
	const c = await takenUp(t, 5 * DAY); await c.ends();
	const runs = c.told().filter((x) => x.includes("It is time for")).map((x) => /for "(\w+)"[^]*It was due (.*?) and could not begin then/.exec(x)?.slice(1).join(", ")); assert.deepEqual(runs.sort(), ["Backup, Mon 28 Dec, 23:00", "News, Tue 29 Dec, 07:30", "Once, Sat 26 Dec, 10:00"]);
	assert.equal(c.told().filter((x) => /^[^\n]*\nGoal 3, "Dinner"[^]*Its time is over/.test(x)).length, 1); assert.equal(c.oohki.goals().find((g) => g.title === "Games")!.state, "open");
});
