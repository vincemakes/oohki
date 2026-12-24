// Choosing in a real browser what a Bot runs on, and what the steps and questions of Claude Code look like.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { lastSaid } from "../app/page.ts";
import { newHome, until } from "../bot/scripted.ts";
import { talker, todo } from "../harness/stand.ts";
import { set } from "./browser.ts";

test("a Bot is put on Claude Code, works with cards as any other, and is put back", async () => {
	const s = talker(), person = fs.realpathSync(newHome()), docs = path.join(person, "Docs"); fs.mkdirSync(docs);
	const { page, a, end } = await set((m) => `the model heard: ${lastSaid(m)}`, { app: { claude: s.claude, person } }); await a.ask("hire", { name: "Builder", does: "", colour: "blue" }); await page.setViewportSize({ width: 1300, height: 800 }); await page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: /^Builder/ }).click();
	const panel = page.getByRole("complementary", { name: /^About/ }), dialog = page.getByRole("dialog", { name: "What Builder runs on" }), yes = page.locator(".card").getByRole("button", { name: "Yes", exact: true }), thread = page.locator(".thread"); await panel.getByRole("tab", { name: "Name and look" }).click();
	await panel.getByRole("button", { name: /The same as the others/ }).click(); assert.equal(await dialog.getByRole("radio", { name: "The same as the others (small)" }).isChecked(), true); await dialog.getByRole("radio", { name: "Claude Code, on your own plan" }).check(); await dialog.getByText(/counts against your plan/).waitFor(); assert.equal(await dialog.getByLabel("Key").count(), 0);
	await dialog.getByRole("button", { name: "See its models" }).click(); await dialog.getByRole("radio", { name: "The one your plan comes with" }).check(); await dialog.getByRole("button", { name: "Use this model" }).click(); await panel.getByRole("button", { name: /The one your plan comes with/ }).waitFor(); assert.equal(await dialog.count(), 0);
	const box = page.getByRole("textbox", { name: "Message Builder" }); await box.fill(`Look.\n${todo({ ours: "open_folder", input: { path: docs, why: "to look" } }, { site: "made.example", at: "/up" }, { run: "rm x", loose: true }, { run: "get", net: "example.com" }, { search: "trains" }, { helper: [] }, { says: "**All** done." })}`); await box.press("Enter");
	await page.locator(".card").getByText("Builder wants to look into ~/Docs").waitFor(); await yes.click(); await page.locator(".card").getByText("Builder wants to read made.example").waitFor(); await yes.click(); await page.locator(".card").getByText("Outside its sandbox: it could do whatever you can do on this computer.").waitFor(); await page.locator(".card").getByRole("button", { name: "No", exact: true }).click();
	await page.locator(".card").getByText("Builder wants to reach example.com").waitFor(); await yes.click(); await thread.locator("strong").getByText("All").waitFor(); await panel.getByRole("tab", { name: "What it does" }).click(); const said = await panel.innerText(); for (const x of [/Did not run rm x\. You said no/, /Reached example\.com/, /Read made\.example\/up/, /Searched the web for trains/, /Had a helper: help/]) assert.match(said, x);
	fs.writeFileSync(s.at("signed-out"), ""); await box.fill("hi"); await box.press("Enter"); await thread.getByText(/Claude Code is not signed in/).waitFor(); await thread.getByRole("button", { name: "Choose a model" }).click(); await dialog.getByRole("radio", { name: /^The same as the others/ }).check(); await dialog.getByRole("button", { name: "Use the same" }).click();
	await until(async () => /the model heard: /.test(await thread.innerText())); assert.equal(a.oohki.who("builder").model, null); await end();
});
