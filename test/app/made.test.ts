// What the Bots have made, as the person finds it and opens it: a game is one thing, and nothing leads out of the folder it is in.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { PageFile, PageMade } from "../../src/app/api.ts";
import type { Openers } from "../../src/app/made.ts";
import { newHome, until } from "../bot/scripted.ts";
import { connected, ended, lastSaid } from "./page.ts";

/** Writes these, each a minute older than the one before it, and says what was opened. */
function put(dir: string, files: Readonly<Record<string, string>>): void {
	const now = Date.now() / 1000;
	Object.entries(files).forEach(([name, text], i) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.utimesSync(f, now - i * 60, now - i * 60); });
}
const opened = (): { log: [how: string, file: string][]; openers: Openers } => { const log: [string, string][] = [], one = (how: string) => (file: string): void => { log.push([how, file]); }; return { log, openers: { window: one("window"), program: one("program"), folder: one("folder") } }; };
const own = (home: string, bot = "oohki"): string => path.join(fs.realpathSync(home), "oohki/bots", bot, "files");
const page = (title: string): string => `<!doctype html><title>${title}</title>`;
const short = ({ title, path, how }: PageMade) => [title, path, how];

test("what was made is listed as a person would name it: a game is one thing, the newest first, the papers beside it, and no sources", async () => {
	const { openers } = opened(), a = await connected(() => "ok", { openers }), dir = own(a.home);
	put(dir, {
		"plan.md": "# Plan", "games/night/js/game.js": "1", "games/tide/index.html": page("Tide &amp; Time"), "games/night/index.html": page("Night\n Kitchen"), "games/night/about.html": page("About"), "games/night/art/cat.png": "x",
		"built/index.html": `<script type=module src=/src/main.ts></script>`, "built/dist/index.html": page("Built"), "built/src/main.ts": "1", "built/package.json": "{}", "built/node_modules/x/index.html": page("Not mine"), "docs/research.pdf": "x", "docs/shot.png": "x", "poster.png": "x", "notes/page.html": page(""), "tool.sh": "x", "src/a.ts": "x", ".cache/index.html": page("Hidden"), "node_modules/y/index.html": page("Nor this"),
	});
	fs.symlinkSync(newHome(), path.join(dir, "out"));
	const { made, papers, more } = await a.ask("made", {}); assert.deepEqual(more, { made: 0, papers: 0 });
	assert.deepEqual(made.map(short), [["Night Kitchen", "games/night", "window"], ["Tide & Time", "games/tide", "window"], ["Built", "built", "window"]]);
	assert.deepEqual(papers.map(short), [["plan.md", "plan.md", "program"], ["research.pdf", "docs/research.pdf", "program"], ["poster.png", "poster.png", "program"], ["page.html", "notes/page.html", "window"]], "a page without a name is one of them");
	assert.ok(Math.abs(made[0]!.at - (Date.now() - 60_000)) < 10_000, "as new as the newest file in it"); await a.close();
});

test("two hundred games are two hundred entries, the newest first, and the rest is counted", async () => {
	const a = await connected(() => "ok", { openers: opened().openers }), dir = own(a.home); put(dir, Object.fromEntries(Array.from({ length: 205 }, (_, i) => [`games/g${i}/index.html`, page(`Game ${i}`)])));
	put(dir, { "games/g7/src/game.js": "x" }); const { made, more } = await a.ask("made", {}); assert.equal(made[0]!.title, "Game 7", "a file deep in it is the newest"); assert.deepEqual([made.length, more.made], [200, 5]); assert.equal(new Set(made.map((x) => x.path)).size, 200); await a.close();
});

test("a page that only helps with something is one of the papers, and a copy of something is not listed", async () => {
	const a = await connected(() => "ok", { openers: opened().openers }); put(own(a.home), {
		"reviews/before/night-2/index.html": page("Night"), "games/night/index.html": page("Night"), "site/preview/public/index.html": page("All games"), "site/public/index.html": page("All games"), "reviews/tools/frame.html": page("Frame"), "money/month.html": page("The first month"), "site/page.html": page("{{title}}"),
		"games/one/index.html": page("App"), "games/two/index.html": page("App"), "reviews/tools/walk/index.html": "",
	});
	const { made, papers } = await a.ask("made", {}); assert.deepEqual(made.map((x) => `${x.title}: ${x.path}`), ["Night: games/night", "All games: site/public", "The first month: money/month.html", "App: games/one", "App: games/two", "walk: reviews/tools/walk"], "two that lie side by side are two things"); assert.deepEqual(papers.map((x) => x.path), ["reviews/tools/frame.html", "site/page.html"]); await a.close();
});

const GOAL = { title: "Games", what: "Small games.", done_when: ["There is one"], team: [{ name: "Builder", does: "builds" }] };
test("a goal's folder: listed with the goal and with each Bot that is in on it; what a report and the chat name in it can be opened", async () => {
	const { log, openers } = opened(), a = await connected((m) => { const said = lastSaid(m), n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length; return said.startsWith("Go.") ? [{ tool: "begin_goal", input: GOAL }, { tool: "give_task", input: { to: "Builder", title: "One", task: "Make it." } }][n] ?? "They are on it." : said.includes("Make it.") ? "It is in games/night, and the plan is README.md." : "All is well."; }, { openers }), p = await a.page(), goal = path.join(fs.realpathSync(a.home), "oohki/goals/1");
	put(goal, { "games/night/index.html": page("Night"), "README.md": "of the goal" }); const { id } = await a.ask("say", { text: "Go." }); await a.ask("answer", { card: (await until(() => p.turns.get(id)?.steps.find((s) => s.card))).card!, yes: true }); await a.oohki.bots.quiet(); put(own(a.home, "builder"), { "README.md": "its own", "own.md": "x" });
	const its = await a.ask("made", { goal: 1 }); assert.deepEqual([its.made.map(short), its.papers.map(short)], [[["Night", "games/night", "window"]], [["README.md", "README.md", "program"]]]); assert.deepEqual((await a.ask("made", { goal: 9 })).made, []);
	const all = async (what: object) => { const { made, papers } = await a.ask("made", what); return [...made, ...papers]; }, of = await all({ bot: "builder" }); assert.deepEqual(of.map((x) => `${x.title} ${x.goal ?? x.bot}`).sort(), ["Night 1", "README.md 1", "README.md builder", "own.md builder"]); assert.equal((await all({})).length, 2, "the chief leads it");
	const wanted = [{ said: "games/night", goal: 1, path: "games/night", how: "window" }, { said: "README.md", goal: 1, path: "README.md", how: "program" }], later = await a.page(), turns = [...later.turns.values()]; assert.deepEqual(turns.find((t) => t.given)!.names, wanted, "what is made for the goal comes before its own"); assert.deepEqual(turns.find((t) => t.back)!.back![0]!.names, wanted);
	const report = a.oohki.chat(40).posts.find((x) => x.kind === "report")!; assert.deepEqual("task" in report && report.task.names, wanted);
	for (const f of of) assert.equal((await a.ask("open", f)).ok, true); assert.deepEqual(log.map(([how, f]) => `${how} ${path.relative(fs.realpathSync(a.home), f)}`).sort(), ["program oohki/bots/builder/files/README.md", "program oohki/bots/builder/files/own.md", "program oohki/goals/1/README.md", "window oohki/goals/1/games/night/index.html"]); assert.equal((await a.ask("open", { goal: 9, path: "README.md" })).ok, false); await a.close();
});

test("a name in an answer can be clicked when the file is there: in code, in a link, in plain words, in full", async () => {
	let says = ""; const a = await connected(() => says, { openers: opened().openers }), dir = own(a.home), p = await a.page(); put(dir, { "report.md": "x", "my page.html": page("Mine"), "games/night/index.html": page("Night"), "src/a.ts": "x", "a b/c.txt": "x" });
	const names = async (text: string): Promise<unknown[]> => { says = text; const { id } = await a.ask("say", { text: "?" }); return ((await ended(p, id)).names ?? []).map((n) => [n.said, n.path, n.how]); };
	assert.deepEqual(await names("I saved report.md, and `my page.html`. See [it](games/night/index.html) or [that](<my page.html>) or [this](a%20b/c.txt)."), [["my page.html", "my page.html", "window"], ["games/night/index.html", "games/night/index.html", "window"], ["a%20b/c.txt", "a b/c.txt", "program"], ["report.md", "report.md", "program"]]);
	assert.deepEqual(await names(`Look at ${dir}/games/night/ (or \`src\`, src/a.ts), not at gone.md, ../../x, /etc/hosts, https://example.com/report.md, e.g. 3.5 or .`), [["src", "src", "folder"], [`${dir}/games/night/`, "games/night", "window"], ["src/a.ts", "src/a.ts", "folder"]]);
	assert.deepEqual(await names("Nothing here."), []); await a.close();
});

test("only what lies in the folder is opened, by its real path; programs, scripts and links that lead out are shown and not opened", async () => {
	const { log, openers } = opened(), a = await connected(() => "ok", { openers }), dir = own(a.home), out = newHome(); put(out, { "secret.md": "x", "index.html": page("Theirs") });
	put(dir, { "ok.md": "x", "run.command": "x", "x.sh": "x", "x.app/Contents/run": "x", "web/index.html": page("Source"), "web/dist/index.html": page("Built"), "deep/ok.txt": "x", "page.webloc": "x" }); fs.symlinkSync(path.join(out, "secret.md"), path.join(dir, "link.md")); fs.symlinkSync(out, path.join(dir, "outside")); fs.symlinkSync(path.join(dir, "deep/ok.txt"), path.join(dir, "inside.txt")); fs.symlinkSync(path.join(dir, "gone"), path.join(dir, "nowhere.md")); fs.mkdirSync(path.join(dir, "folder.md"));
	const does = async (path: string): Promise<unknown> => { log.length = 0; const { ok } = await a.ask("open", { path }); return ok ? [log[0]![0], log[0]![1].replace(`${dir}/`, "")] : false; };
	for (const [name, wanted] of [["ok.md", ["program", "ok.md"]], ["run.command", ["folder", "run.command"]], ["x.sh", ["folder", "x.sh"]], ["page.webloc", ["folder", "page.webloc"]], ["x.app", ["folder", "x.app"]], ["web", ["window", "web/dist/index.html"]], ["web/index.html", ["window", "web/dist/index.html"]], ["folder.md", ["folder", "folder.md"]], ["inside.txt", ["program", "deep/ok.txt"]], ["link.md", ["folder", "link.md"]], ["outside", ["folder", "outside"]], ["outside/secret.md", false], ["outside/index.html", false], ["nowhere.md", false], ["../memory", false], [path.join(out, "secret.md"), false], ["/etc/hosts", false], [".", false], ["", false], ["none.md", false], ["ok.md\0", false]] as const) assert.deepEqual(await does(name), wanted, name);
	assert.equal((await a.ask("open", { bot: "nobody", path: "ok.md" })).status, 404); assert.equal((await a.ask("open", { path: 3 as never })).status, 400); assert.equal((await a.ask("open", { goal: "1" as never, path: "ok.md" })).status, 400); await a.close();
});

test("without a window a page is shown where it is and not opened; where nothing can be opened nothing can be clicked", async () => {
	const { log, openers: { folder } } = opened(), a = await connected(() => "It is in `p.html`.", { openers: { folder } }), file: PageFile = { path: "p.html" }; put(own(a.home), { "p.html": page("P"), "d.md": "x" });
	const { made, papers } = await a.ask("made", {}); assert.deepEqual([...made, ...papers].map(short), [["P", "p.html", "folder"], ["d.md", "d.md", "folder"]]); await a.ask("open", file); assert.deepEqual(log, [["folder", path.join(own(a.home), "p.html")]]); await a.close();
	const b = await connected(() => "It is in `p.html`.", { openers: {} }), p = await b.page(); put(own(b.home), { "p.html": page("P") }); assert.deepEqual((await b.ask("made", {})).made.map(short), [["P", "p.html", undefined]]); assert.equal((await b.ask("open", file)).ok, false); assert.equal((await ended(p, (await b.ask("say", { text: "?" })).id)).names, undefined); await b.close();
});

test("the program is chosen by the kind of file, whatever the file itself asks for", { skip: process.platform !== "darwin" }, async () => {
	const { programFor } = await import("../../src/app/made.ts"), app = await programFor("a.txt"); assert.match(app ?? "", /\.app$/); assert.equal(await programFor("a.none-such-ending"), undefined);
});
