// Several teams in a real browser: one makes a second, gives it Bots, talks to each in its place, and sees who waits in one that is folded.
import test from "node:test";
import assert from "node:assert/strict";
import { newHome, until } from "../bot/scripted.ts";
import { lastIsResult, lastSaid } from "../app/page.ts";
import { set } from "./browser.ts";

const does = (m: { role: string; content: unknown }[]) => lastSaid(m).includes("LOOK") && !lastIsResult(m) ? { tool: "read_file", input: { path: newHome() } } : `Heard: ${lastSaid(m)}`;
const open = async () => {
	const x = await set(does), { page, a } = x; await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" }); const list = page.getByRole("complementary", { name: "Bots" }), team = (name: string) => list.getByRole("region", { name, exact: true });
	return { ...x, list, team, row: (of: string, name: string) => team(of).getByRole("button", { name: new RegExp(`^${name}`) }), box: (name: string) => page.getByRole("textbox", { name: `Message ${name}` }), thread: page.locator(".thread"), form: page.getByRole("dialog"), said: async (to: string, text: string) => { const b = page.getByRole("textbox", { name: `Message ${to}` }); await b.fill(text); await b.press("Enter"); } };
};
const OURS = "Oohki\u2019s team";

test("a second team is made with a chief of its own and given a Bot; each has its own place, and nothing said in one is seen in the other", async () => {
	const { page, a, list, team, row, box, thread, form, said, end } = await open(); assert.equal(await list.getByRole("region").count(), 0, "one team looks as if there were no teams"); await list.getByRole("button", { name: "New team" }).click(); assert.equal(await form.getByRole("button", { name: "Create" }).isDisabled(), true);
	await form.getByLabel("What the team is for").fill("Home"); const chief = form.getByLabel("Its chief is called"); assert.equal(await chief.inputValue(), "Nest"); await chief.fill("Oohki"); await form.getByRole("button", { name: "Create" }).click(); await form.getByText("There is a Bot called Oohki already.").waitFor(); await chief.fill("Nest"); await form.getByRole("button", { name: "Create" }).click();
	await box("Nest").waitFor(); await page.locator(".pill").getByText("Home", { exact: true }).waitFor(); assert.equal(await form.count(), 0); await team(OURS).waitFor(); assert.equal(await row("Home", "Nest").getByText("Chief").count(), 1); assert.equal(await row("Home", "Team chat").count(), 0, "nobody is there to talk with yet"); assert.notEqual(a.oohki.who("nest").colour, a.oohki.who("oohki").colour);
	await said("Nest", "Hello."); await thread.getByText("Heard: Hello.").waitFor(); await list.getByRole("button", { name: "New bot for Home" }).click(); await form.getByRole("textbox").first().fill("Builder"); await form.getByRole("button", { name: "Create" }).click(); await box("Builder").waitFor(); assert.equal(a.oohki.who("builder-2").team, "nest");
	await row("Home", "Team chat").click(); await page.getByText("Without a name it goes to Nest.").waitFor(); await said("Home", "@Builder A shelf."); await thread.getByText("Heard: @Builder A shelf.").waitFor(); assert.deepEqual([a.oohki.bots.turns("builder").length, a.oohki.bots.turns("builder-2").length], [0, 1]);
	await row(OURS, "Team chat").getByText("Nothing said yet").waitFor(); await row(OURS, "Team chat").click(); await page.getByText("Without a name it goes to Oohki.").waitFor(); await said(OURS, "Good morning."); await thread.getByText("Heard: Good morning.").waitFor(); assert.equal(await thread.getByText("shelf").count(), 0); assert.equal(a.oohki.bots.turns("nest").length, 1);
	await page.reload(); await thread.getByText("Heard: Good morning.").waitFor(); await row("Home", "Team chat").click(); await thread.getByText("Heard: @Builder A shelf.").waitFor(); assert.match(page.url(), /#\/_chat-nest$/); assert.equal(await thread.getByText("Good morning.").count(), 0); await end();
});

test("a folded team stays folded and still says who waits in it; it gets another name; and all of them are seen at once", async () => {
	const { page, a, list, team, row, box, thread, form, end } = await open(); await a.ask("team", { name: "Home", chief: "Nest", colour: "green" }); await a.ask("hire", { name: "Ledger", does: "counts", colour: "orange", team: "nest" }); const fold = team("Home").getByRole("button", { expanded: true }); await fold.click(); assert.equal(await team("Home").getByRole("button", { name: /^(Nest|Ledger|Team chat)/ }).count(), 0);
	await a.ask("say", { bot: "ledger", text: "LOOK" }); await team("Home").getByText("Needs you").waitFor(); assert.equal(await team(OURS).getByText("Needs you").count(), 0); await page.reload(); await team("Home").getByText("Needs you").waitFor(); assert.equal(await row("Home", "Ledger").count(), 0);
	await list.getByRole("button", { name: `Name of this team: ${OURS}` }).click(); assert.equal(await form.getByRole("textbox").count(), 1); await form.getByRole("textbox").fill("Games"); await form.getByRole("button", { name: "Save" }).click(); await team("Games").waitFor(); assert.equal(await team(OURS).count(), 0); await list.getByRole("button", { name: `Name of this team: Games` }).click(); await form.getByRole("textbox").fill(""); await form.getByRole("button", { name: "Save" }).click(); await team(OURS).waitFor();
	await list.getByRole("button", { name: /^All teams/ }).click(); await page.locator(".pill").getByText("1 needs you").waitFor(); assert.equal(await page.locator("main").getByRole("textbox").count(), 0, "nobody is spoken to there"); assert.deepEqual(await thread.getByRole("heading").allInnerTexts(), [OURS, "Home"]); await thread.getByRole("region", { name: "Home" }).getByRole("button", { name: /Ledger/ }).click(); await box("Ledger").waitFor();
	await thread.getByRole("button", { name: "No", exact: true }).click(); await until(async () => await team("Home").getByText("Needs you").count() === 0); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await end();
});
