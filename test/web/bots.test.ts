// The list of Bots, what stands beside the conversation, and search.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newHome, until } from "../bot/scripted.ts";
import { lastIsResult, lastSaid } from "../app/page.ts";
import { set } from "./browser.ts";

test("beside the conversation: what it does, what it may, what it remembers; it can be put away, and stays away", async () => {
	const person = fs.realpathSync(newHome()), dir = path.join(person, "Bills"); fs.mkdirSync(dir);
	const { page, say, a, end } = await set((m) => lastIsResult(m) ? "Noted." : lastSaid(m) === "Look." ? { tool: "read_file", input: { path: dir } } : { tool: "remember", input: { quote: lastSaid(m) } }, { app: { person } }), panel = page.getByRole("complementary", { name: "About Oohki" }), tab = (name: string) => panel.getByRole("tab", { name }).click();
	await page.getByRole("button", { name: "Remember that I like short answers" }).click(); assert.equal(await page.getByRole("textbox", { name: "Message Oohki" }).inputValue(), "Remember that I like short answers"); assert.equal(a.oohki.bots.turns("oohki").length, 0, "an example is only put into the box");
	assert.equal(await panel.count(), 0, "no room for it in a small window"); await page.setViewportSize({ width: 1300, height: 800 }); await tab("What it remembers"); await panel.locator(".inside").getByText("Nothing yet.").waitFor();
	await say("I like short answers."); await panel.locator(".inside").getByText("I like short answers.").waitFor(); await page.getByRole("button", { name: "Undo" }).click(); await panel.locator(".inside").getByText("Nothing yet.").waitFor();
	await say("Look."); await tab("What it may do"); await panel.locator(".inside").getByText("Wants to look into ~/Bills").waitFor(); await page.getByRole("button", { name: "Yes", exact: true }).click(); await panel.getByRole("button", { name: "Close ~/Bills" }).click(); await panel.locator(".inside").getByText("None. It asks").waitFor(); assert.deepEqual(a.oohki.bots.opened("oohki"), []);
	await panel.getByRole("button", { name: "Close", exact: true }).click(); assert.equal(await panel.count(), 0); await page.reload(); await page.locator(".pill").getByText("Ready").waitFor(); assert.equal(await panel.count(), 0); await page.getByRole("button", { name: "Details" }).click(); await panel.waitFor();
	await page.setViewportSize({ width: 420, height: 700 }); await panel.waitFor({ state: "detached" }); await page.getByRole("button", { name: "Details" }).click(); await panel.waitFor(); await page.keyboard.press("Escape"); await panel.waitFor({ state: "detached" }); await end();
});

test("what it remembers can be put in other words, dropped, and wanted again, right where it is shown", async () => {
	const { page, say, a, end } = await set((m) => lastIsResult(m) ? "Noted." : { tool: "remember", input: { quote: lastSaid(m) } }), panel = page.getByRole("complementary", { name: "About Oohki" }), kept = () => a.oohki.bots.facts("oohki").map((f) => f.quote), press = (name: string) => panel.getByRole("button", { name }).click(), box = panel.getByRole("textbox", { name: "In your words" });
	await page.setViewportSize({ width: 420, height: 700 }); await say("I like short answers."); await say("I sleep late."); await until(() => kept().length === 2); await page.getByRole("button", { name: "Details" }).click(); await panel.getByRole("tab", { name: "What it remembers" }).click();
	await press("Change \u201cI sleep late.\u201d"); assert.equal(await box.inputValue(), "I sleep late."); await box.fill("nothing"); await box.press("Escape"); await box.waitFor({ state: "detached" }); assert.equal(await panel.count(), 1, "only the writing is left"); assert.deepEqual(kept(), ["I like short answers.", "I sleep late."]);
	await press("Change \u201cI sleep late.\u201d"); await box.fill("   "); assert.equal(await panel.getByRole("button", { name: "Save" }).isDisabled(), true); await box.fill("I get up at six.");
	await page.evaluate(() => { const seen = Object.assign(globalThis, { seen: [] as string[] }).seen; new MutationObserver(() => { for (const q of document.querySelectorAll(".kept q")) seen.push(q.textContent!); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
	await box.press("Enter"); await panel.locator("q").getByText("I get up at six.").waitFor(); assert.equal(await panel.locator(".inside").getByText("I sleep late.").count(), 0); assert.equal(await page.evaluate(() => (globalThis as unknown as { seen: string[] }).seen.includes("I sleep late.")), false, "the old words are not seen again for a moment");
	await press("Change \u201cI get up at six.\u201d"); await box.fill(" I get  up at six. "); await box.press("Enter"); await box.waitFor({ state: "detached" }); assert.deepEqual(kept(), ["I like short answers.", "I get up at six."]);
	await press("Drop \u201cI like short answers.\u201d"); await panel.locator(".inside").getByText("No longer kept").waitFor(); assert.deepEqual(kept(), ["I get up at six."]); await press("Undo"); await panel.locator(".inside").getByText("No longer kept").waitFor({ state: "detached" }); await panel.locator(".inside").getByText("I like short answers.").waitFor(); assert.deepEqual(kept(), ["I like short answers.", "I get up at six."]); await end();
});

test("a new Bot is one form away; each has its own conversation; who needs the person and who has something new is seen in the list", async () => {
	const { page, a, say, end } = await set((m) => lastIsResult(m) ? "Noted." : lastSaid(m).startsWith("Keep") ? { tool: "remember", input: { quote: lastSaid(m), note: "n" } } : `I heard: ${lastSaid(m)}`), side = page.getByRole("complementary", { name: "Bots" }), row = (name: string) => side.getByRole("button", { name: new RegExp(`^${name}`) });
	await say("Good morning"); await page.getByText("I heard: Good morning").last().waitFor(); await side.getByRole("button", { name: "New bot" }).last().click(); const form = page.getByRole("dialog", { name: "New bot" }); assert.equal(await form.getByRole("button", { name: "Create" }).isDisabled(), true);
	await form.getByRole("button", { name: "Ledger" }).click(); assert.equal(await form.getByLabel("Name").inputValue(), "Ledger"); await form.getByRole("radio", { name: "Pink" }).click(); await form.getByRole("button", { name: "Create" }).click(); const box = page.getByRole("textbox", { name: "Message Ledger" }); await box.waitFor(); assert.equal(a.oohki.faces()[1]!.colour, "pink");
	await box.fill("Keep the receipts."); await box.press("Enter"); await page.getByRole("button", { name: "Yes", exact: true }).waitFor(); assert.equal(await page.locator(".thread").getByText("Good morning").count(), 0, "nothing of the other conversation"); await box.fill("half a thought");
	await row("Oohki").click(); await page.locator(".thread").getByText("I heard: Good morning").waitFor(); await row("Ledger").getByText("Needs you").waitFor(); const card = a.oohki.bots.turns("ledger")[0]!.steps[0]!.card!; await a.ask("answer", { bot: "ledger", card, yes: true }); await row("Ledger").getByLabel("New").waitFor();
	await row("Ledger").click(); await page.locator(".thread").getByText("Noted.").waitFor(); assert.equal(await box.inputValue(), "half a thought", "what was typed waits where it was typed"); await row("Ledger").getByLabel("New").waitFor({ state: "detached" }); await end();
});

test("a Bot can be given another name and look, and be let go after asking twice", async () => {
	const { page, a, end } = await set(() => "ok"); await a.ask("hire", { name: "Reader", does: "Reads.", colour: "violet" }); await page.setViewportSize({ width: 1300, height: 800 }); await page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: /^Reader/ }).click(); const panel = page.getByRole("complementary", { name: /^About/ }); await panel.getByRole("tab", { name: "Name and look" }).click();
	await panel.getByLabel("Name", { exact: true }).fill("Scout"); await panel.getByLabel("Name", { exact: true }).press("Enter"); await page.getByRole("textbox", { name: "Message Scout" }).waitFor(); await panel.getByRole("radio", { name: "Orange" }).click(); await until(() => a.oohki.faces()[1]!.colour === "orange"); assert.deepEqual(a.oohki.faces()[1], { id: "reader", name: "Scout", does: "Reads.", colour: "orange", model: null });
	await panel.getByRole("button", { name: "Let go" }).click(); assert.equal(a.oohki.faces().length, 2); await panel.locator(".inside").getByText("put aside, not deleted").waitFor(); await panel.getByRole("button", { name: "Let go" }).click(); await page.getByRole("textbox", { name: "Message Oohki" }).waitFor(); assert.equal(a.oohki.faces().length, 1); await end();
});

test("the address says whose conversation it is, and leads to one, down to the line; the token never stays in it", async () => {
	const { page, a, end } = await set((m) => `I heard: ${lastSaid(m)}`), { id } = await a.ask("hire", { name: "Ledger", does: "", colour: "green" }), pill = page.locator(".pill"), first = new URL(page.url()).hash; assert.equal(first, "");
	const { id: line } = await a.ask("say", { bot: id, text: "the first of many" }); for (let n = 0; n < 45; n++) await a.ask("say", { bot: id, text: `line ${n}` }); await page.getByRole("button", { name: /^Ledger/ }).click(); await until(() => new URL(page.url()).hash === "#/ledger");
	await page.reload(); await pill.getByText("Ledger").waitFor(); await page.goto(`${a.served.url}#/oohki`); await pill.getByText("Oohki").waitFor(); await until(() => new URL(page.url()).hash === "");
	await page.goto(`${a.served.url}#${a.oohki.token}/${id}/${line}`); await pill.getByText("Ledger").waitFor(); await page.locator(".thread").getByText("the first of many", { exact: true }).waitFor(); await until(() => page.url().endsWith("#/ledger")); await page.goto(`${a.served.url}#/nobody`); await pill.getByText("Oohki").waitFor(); await end();
});

test("search leads to the line, however far back; light and dark can be chosen and stay", async () => {
	const { page, a, end } = await set((m) => `I heard: ${lastSaid(m)}`); for (let i = 1; i <= 95; i++) a.oohki.bots.say("oohki", i === 3 ? "the small harbour hotel" : `line ${i}`); await a.oohki.bots.quiet(); await a.ask("hire", { name: "Reader", does: "", colour: "violet" }); await page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: /^Reader/ }).click();
	await page.getByRole("searchbox", { name: "Search" }).fill("harbour"); await page.getByRole("button", { name: /You, to Oohki/ }).click(); const line = page.locator(".me").getByText("the small harbour hotel"); await line.waitFor(); await until(() => line.evaluate((e) => { const { top, bottom } = e.getBoundingClientRect(); return top > 0 && bottom < innerHeight; }));
	const back = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor), light = await back(), pick = async (name: string) => { await page.getByRole("button", { name: "Settings" }).click(); await page.getByRole("radio", { name }).click(); await page.getByRole("button", { name: "Done" }).click(); assert.equal(await page.getByRole("dialog").count(), 0); };
	await pick("Dark"); assert.notEqual(await back(), light); await page.reload(); await page.locator(".pill").waitFor(); assert.notEqual(await back(), light); await pick("System"); assert.equal(await back(), light);
	await page.getByRole("button", { name: "Settings" }).click(); await page.getByRole("dialog", { name: "Settings" }).getByText("small").waitFor(); assert.equal(await page.getByRole("switch").count(), 0, "a browser cannot open Oohki at login"); await page.getByRole("button", { name: "Change" }).click(); await page.getByRole("dialog", { name: "Choose a model" }).waitFor(); assert.equal(await page.getByRole("dialog").count(), 1); await end();
});
