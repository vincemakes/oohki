// What the Bots have made, in a real browser: found beside the conversation, with the goal and in what they say, and opened with one click.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newHome, until } from "../bot/scripted.ts";
import { lastSaid } from "../app/page.ts";
import { set } from "./browser.ts";

const put = (dir: string, files: Readonly<Record<string, string>>): void => { const now = Date.now() / 1000; Object.entries(files).forEach(([name, text], i) => { const f = path.join(dir, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); fs.utimesSync(f, now - i, now - i); }); };
const page = (title: string): string => `<!doctype html><title>${title}</title>`;
const opens = () => { const log: string[] = [], one = (how: string) => (file: string): void => { log.push(`${how} ${file.replace(/^.*\/(files|goals\/1)\//, "")}`); }; return { log, openers: { window: one("window"), program: one("program"), folder: one("folder") } }; };

test("beside the conversation: the newest first, the rest one click further, and what is made meanwhile comes by itself", async () => {
	const { log, openers } = opens(), { page: p, a, say, end } = await set(() => "ok", { app: { openers } }), own = a.oohki.bots.filesOf("oohki"), made = p.getByRole("region", { name: "What was made" }); await p.setViewportSize({ width: 1300, height: 800 });
	await p.getByRole("complementary", { name: "About Oohki" }).getByText("Nothing yet.").waitFor(); assert.equal(await made.count(), 0, "nothing is there and nothing is said of it"); put(own, Object.fromEntries([...Array.from({ length: 7 }, (_, i) => [`games/g${i}/index.html`, page(`Game ${i}`)]), ["plan.md", "x"]]));
	await say("Good morning"); await made.getByRole("button", { name: "Game 4" }).waitFor(); assert.match(await made.innerText(), /^What was made\s*7\s/); assert.deepEqual(await made.getByRole("button").locator("b").allInnerTexts(), ["Game 0", "Game 1", "Game 2", "Game 3", "Game 4"]); await made.getByText("2 more").click(); await made.getByRole("button", { name: "Game 6" }).waitFor(); await made.getByText("One document").click(); await made.getByRole("button", { name: "plan.md" }).waitFor();
	await made.getByRole("button", { name: "Game 1" }).click(); await made.getByRole("button", { name: "plan.md" }).click(); await until(() => log.length === 2); assert.deepEqual(log, ["window games/g1/index.html", "program plan.md"]);
	fs.rmSync(path.join(own, "games/g2"), { recursive: true }); await made.getByRole("button", { name: "Game 2" }).click(); await made.getByText("It is not there any more").waitFor(); assert.equal(log.length, 2);
	await say("And now?"); await until(async () => await made.getByText("Game 2").count() === 0, 8_000); await end();
});

test("a file that a Bot names can be clicked where it is named, and what is not there is only a word", async () => {
	const { log, openers } = opens(), { page: p, a, say, end } = await set((m) => lastSaid(m) === "One" ? "I made [the game](games/night/index.html), wrote `plan.md` and **src/a.ts**. Not there: `gone.md`, gone/too.md." : "See [Oohki](https://example.com/plan.md).", { app: { openers } }), thread = p.locator(".thread"); put(a.oohki.bots.filesOf("oohki"), { "games/night/index.html": page("Night"), "plan.md": "x", "src/a.ts": "x" });
	await say("One"); for (const name of ["the game", "plan.md", "src/a.ts"]) await thread.getByRole("button", { name, exact: true }).click(); await until(() => log.length === 3); assert.deepEqual(log, ["window games/night/index.html", "program plan.md", "folder src/a.ts"]); assert.equal(await thread.locator(".t").getByRole("button").count(), 4, "these three, and the one that copies"); assert.match(await thread.innerText(), /I made the game, wrote plan\.md and src\/a\.ts\. Not there: gone\.md, gone\/too\.md\./);
	await thread.getByRole("button", { name: "plan.md", exact: true }).focus(); await p.keyboard.press("Enter"); await until(() => log.length === 4); assert.equal(log[3], "program plan.md", "with the keys too");
	await say("Two"); await thread.getByRole("link", { name: "Oohki" }).waitFor(); assert.equal(await thread.getByRole("button", { name: "Oohki" }).count(), 0, "an address on the web stays one"); fs.rmSync(path.join(a.oohki.bots.filesOf("oohki"), "plan.md")); await thread.getByRole("button", { name: "plan.md" }).click(); await until(async () => await thread.getByRole("button", { name: "plan.md" }).count() === 0); assert.equal(await thread.getByText("plan.md", { exact: true }).getAttribute("title") ?? await thread.getByTitle("It is not there any more").innerText(), "plan.md");
	await p.setViewportSize({ width: 360, height: 640 }); await until(() => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await end();
});

const GOAL = { title: "Small games", what: "A site with small games.", done_when: ["There is one", "It was played"], team: [{ name: "Builder", does: "Builds small games." }] };
test("with the goal: three of them on its card, in the team chat too, and still there when it has ended", async () => {
	const { log, openers } = opens(), { page: p, a, say, end } = await set((m) => { const said = lastSaid(m), n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length; return said === "Go." ? [{ tool: "begin_goal", input: GOAL }, { tool: "give_task", input: { to: "Builder", title: "One", task: "Make it." } }][n] ?? "ok" : said.includes("goes on") || said.includes("lets it go on") ? n ? "That was it." : { tool: "end_goal", input: { goal: 1, checks: [{ met: true, how: "See", file: `${a.oohki.bots.team!.folder(1)}/played.md` }, { met: true, how: "I did." }] } } : said.includes("Make it.") ? "It is in `games/night`." : "Shall it go on?"; }, { app: { openers } });
	const goal = p.getByRole("region", { name: "Small games" }), made = p.getByRole("region", { name: "What was made" }); await say("Go."); const yes = p.getByRole("button", { name: "Yes", exact: true }); await yes.waitFor(); put(a.oohki.bots.team!.folder(1), { "played.md": "x", "games/night/index.html": page("Night"), "games/tide/index.html": page("Tide"), "games/rain/index.html": page("Rain") }); await yes.click();
	await goal.locator(".fold").click(); await goal.getByText("What was made · 3").waitFor(); assert.deepEqual(await goal.locator(".made > button b").allInnerTexts(), ["Night", "Tide", "Rain"]); await goal.getByRole("button", { name: "Tide" }).click(); await until(() => log.length === 1); assert.equal(log[0], "window games/tide/index.html");
	await p.getByText("What Builder says").click(); await p.getByRole("button", { name: "games/night", exact: true }).click(); await until(() => log.length === 2); await p.getByRole("button", { name: /^Team chat/ }).click(); await made.getByRole("button", { name: "Night" }).waitFor(); await p.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: /^Oohki/ }).click();
	await goal.getByRole("button", { name: "Let it go on", exact: true }).click(); await p.getByText("Reached", { exact: true }).waitFor(); assert.equal(await goal.count(), 0); await p.locator(".thread").getByRole("button", { name: "played.md" }).first().click(); await until(() => log.length === 3); assert.equal(log[2], "program played.md"); await made.first().getByRole("button", { name: "Rain" }).waitFor(); await end();
});

test("a site takes its time to open, and says when it could not be started", { skip: process.platform === "darwin" ? false : "commands run on a Mac only" }, async () => {
	const visits: string[] = [], home = newHome(), own = path.join(home, "oohki/bots/oohki/files"); put(own, { "shop/server.mjs": `import http from "node:http"; setTimeout(() => http.createServer((q, r) => r.end("x")).listen(Number(process.env.PORT), "127.0.0.1"), 1_500);` }); fs.writeFileSync(path.join(home, "oohki/sites.json"), JSON.stringify([{ folder: path.join(fs.realpathSync(own), "shop"), bot: "oohki", command: "cd shop && node server.mjs", path: "/", title: "Shop" }]));
	const { page: p, say, end } = await set(() => "ok", { app: { home, openers: { window: () => {}, folder: () => {}, site: async (at) => { visits.push(at); await new Promise(() => {}); } } } }), shop = p.getByRole("region", { name: "What was made" }).getByRole("button", { name: "Shop" });
	await p.setViewportSize({ width: 1300, height: 800 }); await say("Good morning"); await shop.click(); await shop.getByText("Opening\u2026").waitFor(); assert.equal(visits.length, 0); await until(() => visits.length === 1, 10_000); await until(async () => /shop$/.test(await shop.innerText())); put(own, { "shop/server.mjs": `console.error("no such table"); process.exit(1);` });
	await shop.click(); await shop.getByText("It did not start. Tell the bot.").waitFor(); assert.match((await shop.getAttribute("title"))!, /It printed:\s*no such table/); await end();
});
