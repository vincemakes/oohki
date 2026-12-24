// The team chat in a real browser: one sees who will be asked, who is at what, and answers a card right there.
import test from "node:test";
import assert from "node:assert/strict";
import { newHome, until } from "../bot/scripted.ts";
import { lastSaid } from "../app/page.ts";
import { set, talksSlowly } from "./browser.ts";

type Said = { role: string; content: unknown }[];
const done = (m: Said): number => m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length;
const LOOK = { tool: "read_file", input: { path: newHome() } }, SLOGAN = { tool: "give_task", input: { to: "Writer", title: "Slogan", task: "Write a slogan." } };
const does = (m: Said) => { const said = lastSaid(m), n = done(m); return said.includes("LOOK") && !n ? LOOK : said.includes("SLOGAN") && !n ? SLOGAN : said.includes("Write a slogan.") ? "**Play** now." : /What the others say/.test(said) ? "The slogan is there." : `Heard: ${said}`; };
const open = async (answer: Parameters<typeof set>[0] = does, more: Parameters<typeof set>[1] = {}) => {
	const x = await set(answer, more), { page, a } = x; await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" }); await a.ask("hire", { name: "Writer", does: "writes", colour: "coral" });
	const list = page.getByRole("complementary", { name: "Bots" }), row = (name: string) => list.getByRole("button", { name: new RegExp(`^${name}`) }), box = page.getByRole("textbox", { name: "Message the team" });
	return { ...x, list, row, box, thread: page.locator(".thread"), chip: (name: string) => page.locator(".chips").getByRole("button", { name, exact: true }), send: async (text: string) => { await box.fill(text); await box.press("Enter"); await until(async () => await box.inputValue() === ""); } };
};

test("there is one as soon as there are several Bots; whom a line is for is seen before it is sent, and each answers under its name", async () => {
	const first = await set(does); assert.equal(await first.page.getByRole("button", { name: /^Team chat/ }).count(), 0); await first.end(); const { page, a, row, box, thread, chip, send, end } = await open(), word = page.locator(".word");
	await row("Team chat").getByText("Nothing said yet").waitFor(); await row("Team chat").click(); await page.getByText("Without a name it goes to Oohki.").waitFor(); await word.getByText("Goes to Oohki. Name others with @.").waitFor(); assert.equal(await page.getByRole("complementary", { name: /^About/ }).count(), 0);
	await box.fill("Which name?"); await chip("@Builder").click(); await chip("@Writer").click(); assert.equal(await box.inputValue(), "Which name? @Builder @Writer "); await word.getByText("Goes to Builder and Writer.").waitFor(); assert.equal(await chip("@Builder").getAttribute("aria-pressed"), "true"); assert.equal(await chip("@Oohki").getAttribute("aria-pressed"), "false"); await box.press("Enter");
	for (const name of ["Builder", "Writer"]) await thread.locator(".oo", { has: page.getByRole("button", { name, exact: true }) }).getByText("Heard: Which name? @Builder @Writer").waitFor(); assert.equal(await thread.locator(".me").count(), 1); await send("And you?"); await thread.locator(".oo", { hasText: "Chief" }).getByText("Heard: And you?").waitFor(); assert.equal(a.oohki.bots.turns("oohki").length, 1);
	await row("Builder").click(); await thread.getByText("In the team chat").waitFor(); assert.equal(await thread.getByText("And you?").count(), 0); const own = page.getByRole("textbox", { name: "Message Builder" }); await own.fill("Between us."); await own.press("Enter"); await thread.getByText("Heard: Between us.").waitFor(); await row("Team chat").click(); await thread.getByText("Heard: And you?").waitFor(); assert.equal(await thread.getByText("Between us.").count(), 0);
	await page.reload(); await thread.getByText("Heard: And you?").waitFor(); assert.match(page.url(), /#\/_chat$/); await thread.getByRole("button", { name: "Writer", exact: true }).click(); await page.getByRole("textbox", { name: "Message Writer" }).waitFor(); await end();
});

test("a card is answered there, a task is seen with what came of it, and what one has not seen has a dot", async () => {
	const { page, a, row, thread, send, end } = await open(); await row("Team chat").click(); await send("@Builder LOOK"); await thread.getByText("Builder wants to look into").waitFor(); await row("Team chat").getByText("Needs you").waitFor(); await row("Builder").getByText("Needs you").waitFor(); await page.locator(".pill").getByText("Needs you").waitFor();
	await page.getByRole("button", { name: "No", exact: true }).click(); await thread.getByText("Heard: @Builder LOOK").waitFor(); await until(async () => await row("Team chat").getByText("Needs you").count() === 0); assert.equal(a.oohki.bots.turns("builder")[0]!.steps[0]!.state, "refused");
	await row("Writer").click(); await a.ask("post", { text: "SLOGAN please" }); await row("Team chat").getByLabel("New").waitFor(); await a.oohki.bots.quiet(); await until(async () => /Oohki: The slogan is there\./.test(await row("Team chat").innerText())); assert.equal(await row("Oohki").locator(".dot").count(), 0, "it is news in one place"); await row("Team chat").click(); await thread.getByText("The slogan is there.").waitFor(); assert.equal(await row("Team chat").getByLabel("New").count(), 0);
	await thread.getByRole("button", { name: "Oohki gave Writer a task: Slogan" }).waitFor(); await thread.getByText("What Writer says").click(); await thread.locator("strong").getByText("Play").waitFor(); await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".card, .t, .chip, .pill")].every((e) => e.getBoundingClientRect().right <= innerWidth)));
	await thread.getByRole("button", { name: "Oohki gave Writer a task: Slogan" }).click(); await thread.getByText("The whole task").waitFor(); await end();
});

test("who is at work is seen with a Stop, and who is at something else says that the line waits", async () => {
	const slow = talksSlowly([{ says: "never seen" }, { says: "second" }]), at = await slow.listen(), { page, a, row, thread, send, end } = await open(does, { connect: false }); await a.ask("connect", { source: "other", address: at, key: "sk-stand-in-0001", model: "small" });
	await row("Team chat").click(); await send("@Builder one"); const mine = thread.locator(".oo", { hasText: "Builder" }); await mine.getByText("Thinking").waitFor(); await page.locator(".pill").getByText("One at work").waitFor(); await send("@Builder two"); await thread.getByText("Builder reads this after what it is at now").waitFor(); await send("@Builder three"); await until(async () => await thread.getByRole("button", { name: "Take back" }).count() === 2);
	await thread.getByRole("button", { name: "Take back" }).last().click(); await until(async () => await thread.getByText("@Builder three").count() === 0); await mine.getByRole("button", { name: "Stop" }).click(); await thread.getByText("You stopped this.").waitFor(); slow.next(); slow.next(); await thread.getByText("second").waitFor(); assert.equal(await thread.getByText("Thinking").count(), 0); assert.equal(await thread.getByText("reads this after").count(), 0); await end(); slow.close();
});

test("a goal is there with all that is done for it; a line to who is in on it is for the goal unless one says otherwise", async () => {
	const goal = { tool: "begin_goal", input: { title: "Small games", what: "A site.", done_when: ["There is a page"], team: [{ name: "Builder" }] } }, { page, a, row, thread, box, send, end } = await open((m) => lastSaid(m) === "Go." && !done(m) ? goal : does(m)), card = page.getByRole("region", { name: "Small games" }), tag = page.locator(".chips").getByRole("button", { name: "For \u201cSmall games\u201d" });
	await row("Team chat").click(); await send("Go."); await thread.getByText("Oohki puts a goal to you").waitFor(); await page.getByRole("button", { name: "Yes", exact: true }).click(); await thread.getByText("Oohki began \u201cSmall games\u201d").waitFor(); await card.getByText("Waits for you.").waitFor(); await box.fill("@Writer hi"); assert.equal(await tag.count(), 0, "who is not in on it is not asked for it");
	await box.fill("@Builder make it blue"); await until(async () => await tag.getAttribute("aria-pressed") === "true"); await tag.click(); assert.equal(await tag.getAttribute("aria-pressed"), "false"); await box.press("Enter"); await thread.getByText("Heard: @Builder make it blue").waitFor(); assert.equal(a.oohki.goals()[0]!.used, 0);
	await send("@Builder and round"); await thread.getByText("Heard: @Builder and round").waitFor(); await thread.locator(".sys").getByText("For \u201cSmall games\u201d").waitFor(); await thread.getByText("The slogan is there.").waitFor(); assert.equal(a.oohki.goals()[0]!.used, 1); await card.getByRole("button", { name: "Stop", exact: true }).click(); await thread.getByText("\u201cSmall games\u201d: You stopped it").waitFor(); assert.equal(await card.count(), 0); await end();
});

test("what was put on a schedule there is answered there, under what it was; with nothing to tell there is no word and no dot", async () => {
	let says = "Two new things."; const NEWS = { title: "News", task: "Look for news.", time: "09:00" };
	const { page, a, row, thread, send, end } = await open((m) => lastSaid(m).includes("(schedule 1, ") ? says : lastSaid(m).includes("every morning") ? done(m) ? "It is set." : { tool: "schedule", input: NEWS } : does(m)), run = async (): Promise<void> => { await a.ask("time", { bot: "builder", id: 1, what: "run" }); await a.oohki.bots.quiet(); };
	await row("Team chat").click(); await send("@Builder News every morning."); await thread.getByText("Builder wants to do this on a schedule").waitFor(); await page.getByRole("button", { name: "Yes", exact: true }).click(); await thread.getByText("It is set.").waitFor();
	await row("Writer").click(); await run(); await row("Team chat").getByLabel("New").waitFor(); assert.equal(await row("Builder").locator(".dot").count(), 0); await row("Team chat").click(); await thread.getByText("News \u00b7 You wanted it now").waitFor(); await thread.getByText("Two new things.").waitFor();
	await row("Writer").click(); says = "NOTHING_NEW"; await run(); await row("Builder").click(); await thread.getByText("News \u00b7 You wanted it now \u00b7 Nothing new").waitFor(); assert.equal(await row("Team chat").getByLabel("New").count(), 0); await row("Team chat").click(); await thread.getByText("Two new things.").waitFor(); assert.equal(await thread.getByText("Nothing new").count(), 0); assert.equal(await thread.getByText("News \u00b7 You wanted it now").count(), 1); await end();
});
