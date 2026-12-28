// Questions that nobody waits for, in a real browser: seen with the goal, answered there or in passing, and taken back.
import test from "node:test";
import assert from "node:assert/strict";
import { newHome, until } from "../bot/scripted.ts";
import { lastSaid } from "../app/page.ts";
import { set } from "./browser.ts";

type Said = { role: string; content: unknown }[];
const done = (m: Said): number => m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length;
const ask = (input: object) => ({ tool: "ask_person", input }), GOAL = { title: "Small games", what: "A site with small games.", done_when: ["There is one"], team: [{ name: "Builder", does: "Builds." }] };
const ASKED = [ask({ question: "Where shall the site be?", meanwhile: "Germany is near the players. Until then it stays here.", choices: ["Germany", "America"] }), ask({ question: "Another name for the lighthouse?", meanwhile: "I would keep it.", choices: ["Keep it", "Another one"] }), ask({ question: "Can you play it on a phone?", meanwhile: "The others go on, this one waits." })];
/** Builder is given this and waits for a yes: the goal is not at rest. */
const GIVEN = { tool: "give_task", input: { to: "Builder", title: "Look there", task: "Look there." } }, LOOKS = [{ tool: "read_file", input: { path: newHome() } }];
/** A goal with three questions, seen from the chief's conversation. */
async function begun(says: Record<string, object[]> = {}, ...more: object[]) {
	const s = await set((m) => { const all: typeof says = { "Go.": [{ tool: "begin_goal", input: GOAL }, ...ASKED, ...more], ...says }; return ((/Look there\./.test(lastSaid(m)) ? LOOKS : all[lastSaid(m)])?.[done(m)] as { tool: string; input: object } | undefined) ?? "I have heard you."; }), { page, say } = s;
	const goal = page.getByRole("region", { name: "Small games" }), asks = goal.getByRole("region"), thread = page.locator(".thread"), row = page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: /^Oohki/ });
	await say("Go."); await page.locator(".card.aim").getByRole("button", { name: "Yes", exact: true }).click(); await goal.getByText("3 questions").waitFor(); return { ...s, goal, asks, thread, row };
}

test("they stand first with the goal; a choice, or words of their own, answers one, and the conversation says to what", async () => {
	const { page, goal, asks, thread, row, end } = await begun(); await row.getByText("Needs you").waitFor(); assert.equal(await row.locator(".av .icon").count(), 0, "no star over the hand that it holds up"); await goal.getByText("Needs you").waitFor(); assert.equal(await thread.getByText("Asked you").count(), 0);
	await goal.locator(".fold").click(); assert.equal(await asks.count(), 3); assert.match(await asks.first().innerText(), /^Where shall the site be\?\s+Germany is near the players\. Until then it stays here\.\s+Germany\s+America\s+Reply$/);
	await asks.first().getByRole("button", { name: "Germany" }).click(); await until(async () => await asks.count() === 2); const mine = thread.locator(".me").last(); assert.match(await mine.innerText(), /^Where shall the site be\?\s*Germany$/);
	await asks.first().getByRole("button", { name: "Reply" }).click(); const field = asks.first().getByRole("textbox", { name: "Reply to: Another name for the lighthouse?" }); assert.equal(await field.evaluate((x) => x === document.activeElement), true); assert.equal(await asks.first().getByRole("button", { name: "Reply" }).count(), 0); assert.equal(await asks.first().getByRole("button", { name: "Keep it" }).count(), 1, "the choices stay");
	await field.fill("Last Light, and two more"); await goal.locator(".fold").click(); await goal.locator(".fold").click(); assert.equal(await field.inputValue(), "Last Light, and two more", "what was typed is still there"); await field.press("Enter"); await until(async () => await asks.count() === 1); assert.match(await thread.locator(".me").last().innerText(), /^Another name for the lighthouse\?\s*Last Light, and two more$/);
	await asks.getByRole("button", { name: "Reply" }).click(); await asks.getByRole("textbox").press("Escape"); assert.equal(await asks.getByRole("textbox").count(), 0); await goal.getByText("1 question", { exact: true }).waitFor(); await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".questions *")].every((x) => x.getBoundingClientRect().right <= innerWidth))); await end();
});

test("answered in passing, the conversation says what was taken from it, and one click takes that back", async () => {
	const { goal, asks, thread, row, say, end } = await begun({ "Germany it is, and go on.": [ask({ number: 1, answer: "Germany" })] }, GIVEN); await row.getByText("3 questions").waitFor(); assert.equal(await row.getByText("Needs you").count(), 0, "nothing waits for them there"); assert.equal(await row.locator(".av .icon").count(), 1); await goal.locator(".fold").click(); await asks.first().getByRole("button", { name: "Reply" }).click(); await asks.first().getByRole("textbox").fill("Or France");
	await say("Germany it is, and go on."); const line = thread.locator(".settled"); await line.waitFor(); assert.match(await line.innerText(), /^Settled: Where shall the site be\? Germany\s*Undo$/); await goal.getByText("2 questions").waitFor(); assert.equal(await goal.getByRole("textbox").inputValue(), "Or France", "their words are not taken from them");
	await line.getByRole("button", { name: "Undo" }).click(); await goal.getByText("3 questions").waitFor(); await until(async () => await line.count() === 0); await goal.getByRole("textbox").press("Enter"); await goal.getByText("2 questions").waitFor(); assert.match(await thread.locator(".me").last().innerText(), /^Where shall the site be\?\s*Or France$/); await end();
});
