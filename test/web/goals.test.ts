// A goal in a real browser: what the person reads before the yes, how they see who is on what, and how they stop it or let it go on.
import test from "node:test";
import assert from "node:assert/strict";
import { newHome, until } from "../bot/scripted.ts";
import { lastSaid, standsFor } from "../app/page.ts";
import { KEY, set } from "./browser.ts";

type Said = { role: string; content: unknown }[];
const done = (m: Said): number => m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length;
const GOAL = { title: "Small games", what: "A site with small games that people like to play.", done_when: ["There is a page with one game", "Somebody else has played it"], team: [{ name: "Builder", does: "Builds small games." }, { name: "Player", does: "Plays them and says what is wrong." }] };
/** On every system: commands are run on a Mac only. */
const ASKS = { tool: "read_file", input: { path: newHome() } };
const give = (to: string, title: string, task: string) => ({ tool: "give_task", input: { to, title, task } });

test("from the card to the end: the yes, who is on what, a question to the person, going on, and what was reached", async () => {
	const shown: string[] = [], reports: string[] = [], { page, a, say, end } = await set((m) => {
		const said = lastSaid(m), n = done(m);
		if (said === "I want a site with games.") return [{ tool: "begin_goal", input: GOAL }, give("Builder", "Make the first game", "Make it. LOOK"), give("Player", "Say what is fun", "Think.")][n] ?? "They are on it.";
		if (said.includes("LOOK")) return n ? "**One game** is there." : ASKS;
		if (/What the others say/.test(said)) { reports.push(said); return "Shall it be for children?"; }
		if (said.includes("The person lets it go on")) return n ? "There is a game now." : { tool: "end_goal", input: { goal: 1, checks: [{ met: true, how: "Player opened it." }, { met: false, how: "Nobody but us has played it." }] } };
		return "It should be short.";
	}, { app: { reveal: (f) => { shown.push(f); } } }), thread = page.locator(".thread"), card = page.locator(".card.aim"), goal = page.getByRole("region", { name: "Small games" }), row = (name: string) => page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: new RegExp(`^${name}`) });
	await say("I want a site with games."); await card.getByText("Oohki puts a goal to you").waitFor(); const text = await card.innerText(); for (const x of [/for up to 24 tasks/, /Small games\s+A site with small games that people like to play\./, /Reached when\s+There is a page with one game\s+Somebody else has played it/, /Builder\s*New\s+Builds small games\./, /Player\s*New/]) assert.match(text, x); assert.equal(await row("Builder").count(), 0, "nobody is there before the yes");
	await card.getByRole("button", { name: "Yes", exact: true }).click(); await row("Builder").waitFor(); await row("Player").waitFor(); await goal.getByText("One at work · one needs you").waitFor(); await goal.getByText("Player · Done").waitFor(); assert.match(await goal.innerText(), /Make the first game\s+Builder · Needs you/);
	await goal.getByRole("button", { name: /Make the first game/ }).click(); await thread.getByText("From Oohki · for “Small games”").waitFor(); await thread.getByText("Builder wants to look into").waitFor(); assert.equal(await page.getByRole("region").count(), 0, "the goal is with who leads it"); assert.equal(await thread.getByText("belongs to all").count(), 0); await thread.getByText("The whole task").click(); await thread.getByText("Make it. LOOK").waitFor(); await page.getByRole("button", { name: "No", exact: true }).click(); await thread.locator("strong").getByText("One game").waitFor();
	await row("Oohki").click(); await thread.getByText("Shall it be for children?").waitFor(); assert.equal(reports.length, 1); await goal.getByText("Waits for you. Answer here, or let it go on.").waitFor(); await thread.getByText("What Builder says").click(); await thread.locator("strong").getByText("One game").waitFor(); await goal.getByRole("button", { name: "Show the folder" }).click(); await until(() => shown.length === 1);
	await goal.getByRole("button", { name: "Let it go on" }).click(); await thread.getByText("You let “Small games” go on.").waitFor(); await thread.getByText("Ended, not reached").waitFor(); assert.equal(await goal.count(), 0); assert.match(await thread.innerText(), /There is a page with one game\s+Player opened it\.\s+Somebody else has played it\s+Not met: Nobody but us has played it\./);
	await page.setViewportSize({ width: 1300, height: 800 }); await page.getByRole("complementary", { name: "About Oohki" }).getByText(/^Ended, not reached · Today/).waitFor(); await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".card")].every((e) => e.getBoundingClientRect().right <= innerWidth)));
	await page.reload(); await thread.getByText("Ended, not reached").waitFor(); await a.oohki.bots.quiet(); await end();
});

test("Stop ends the goal and what is under way for it; a task of a Bot's can be taken back like a line", async () => {
	const { page, a, say, end } = await set((m) => { const said = lastSaid(m), n = done(m); return said === "Go." ? [{ tool: "begin_goal", input: GOAL }, give("Builder", "One", "LOOK"), give("Builder", "Two", "x")][n] ?? "ok" : said.includes("LOOK") && !n ? ASKS : "ok"; }), goal = page.getByRole("region", { name: "Small games" }), thread = page.locator(".thread");
	await say("Go."); await page.getByRole("button", { name: "Yes", exact: true }).click(); await goal.getByText("2 at work · one needs you").waitFor(); await goal.getByRole("button", { name: /Two/ }).click(); await thread.getByText("Waits for the lines before it").waitFor(); await page.getByRole("button", { name: "Take back" }).click(); await until(async () => await thread.getByText("Two").count() === 0);
	await page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: /^Oohki/ }).click(); await goal.getByText("Builder · Stopped").waitFor(); await goal.getByRole("button", { name: "Stop", exact: true }).click(); await until(async () => await goal.count() === 0); await a.oohki.bots.quiet(); assert.equal(a.oohki.goals()[0]!.state, "stopped"); /** And not as if the person had said it. */ await until(async () => /\nOne\b/.test(await page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: /^Builder/ }).innerText())); assert.equal(a.oohki.bots.turns("oohki").length, 1); await end();
});

test("a Bot that stopped at the limit is seen on the goal as such; the limit is changed from there, and it goes on", async (t) => {
	const { page, a, s, say, end } = await set((m) => { const said = lastSaid(m), n = done(m); return said === "Go." ? [{ tool: "begin_goal", input: GOAL }, give("Builder", "One", "LOOK")][n] ?? "ok" : said.includes("LOOK") && !n ? ASKS : /What the others say/.test(said) ? "For children?" : "ok"; }, { connect: false }), goal = page.getByRole("region", { name: "Small games" });
	s.says.lists = [{ id: "odd-one" }]; s.says.used = { prompt_tokens: 100_000, completion_tokens: 0 }; standsFor(t, "https://models.example/v1", s.at); await a.ask("connect", { source: "other", address: "https://models.example/v1", key: KEY, model: "odd-one" });
	await say("Go."); await page.getByRole("button", { name: "Yes", exact: true }).click(); await goal.getByText("One at work · one needs you").waitFor(); await until(() => a.oohki.bots.turns("oohki")[0]!.state === "done"); await a.ask("limit", { day: 1, month: null });
	const { line } = a.oohki.goals()[0]!.tasks[0]!; await a.ask("answer", { bot: "builder", card: (await until(() => a.oohki.bots.turn(line!)?.steps.find((x) => x.card))).card!, yes: false }); await goal.getByText("Builder · At your limit").waitFor(); assert.equal(await goal.getByRole("button", { name: "Try again" }).count(), 1);
	await goal.getByRole("button", { name: "Change the limit" }).click(); const day = page.getByRole("textbox", { name: "Most in a day" }); await day.fill("20"); await day.press("Enter"); await until(() => a.oohki.spending.limits.day === 20); await page.getByRole("button", { name: "Done", exact: true }).click(); await goal.getByText("Builder · Done").waitFor(); await goal.getByText("Waits for you. Answer here, or let it go on.").waitFor(); assert.equal(await goal.getByRole("button", { name: "Change the limit" }).count(), 0); await end();
});

test("a goal with a time: the card says for how long and what is open, a card that nobody answers is seen as that, and what is tried again says when", async () => {
	let ahead = 0; const { page, a, s, say, end } = await set((m) => { const said = lastSaid(m), n = done(m); return said === "Go on for three days." ? [{ tool: "begin_goal", input: { ...GOAL, hours: 72, sites: ["registry.npmjs.org"] } }, give("Builder", "One", "LOOK")][n] ?? "ok" : said.includes("LOOK") ? n ? "I did without it." : ASKS : "Nothing more."; }, { app: { now: () => Date.now() + ahead } });
	const thread = page.locator(".thread"), card = page.locator(".card.aim"), goal = page.getByRole("region", { name: "Small games" }), bots = page.getByRole("complementary", { name: "Bots" });
	await say("Go on for three days."); await card.waitFor(); const text = await card.innerText(); for (const x of [/by themselves for 3 days, or until it is reached/, /do not answer within ten minutes/, /Open without asking\s+registry\.npmjs\.org/]) assert.match(text, x);
	await card.getByRole("button", { name: "Yes", exact: true }).click(); await goal.getByText("One at work · one needs you").waitFor(); await goal.getByText(/one task so far · until /).waitFor(); a.oohki.bots.look(); ahead = 11 * 60_000; a.oohki.bots.look();
	await thread.getByText("“Small games” goes on by itself.").first().waitFor(); await goal.getByText("Waits for you. Answer here, or let it go on.").waitFor(); assert.equal(await thread.getByText("“Small games” goes on by itself.").count(), 3);
	await page.setViewportSize({ width: 1300, height: 800 }); await bots.getByRole("button", { name: /^Builder/ }).click(); await page.getByRole("complementary", { name: "About Builder" }).getByText(/You did not answer/).waitFor(); await bots.getByRole("button", { name: /^Oohki/ }).click();
	s.refuse(); await goal.getByRole("button", { name: "Let it go on" }).click(); await thread.getByText(/^It goes on by itself: Today \d\d:\d\d\.$|^It goes on by itself: Tomorrow/).waitFor(); await goal.getByText("Thinks about what comes next").waitFor(); assert.equal(await goal.getByText("Needs you").count(), 0); await end();
});
