// Connecting a service, as the person meets it: in the settings, on a card, and in what is told of a step.
import test from "node:test";
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import { newHome, until } from "../bot/scripted.ts";
import { command, mcp } from "../app/mcp.ts";
import { lastIsResult, lastSaid } from "../app/page.ts";
import { set } from "./browser.ts";

process.env["SHELL"] = "/bin/sh";
const uses = (tool: string, input: object) => (m: { role: string; content: unknown }[]) => lastIsResult(m) ? "Done so." : /^use/.test(lastSaid(m)) ? { tool: "use_service", input: { service: "Issues", tool, input } } : "ok";

/** The settings, with what is to be connected. */
async function services(page: Page): Promise<Locator> { await page.getByRole("button", { name: "Settings" }).click(); const box = page.getByRole("dialog", { name: "Settings" }); await box.getByRole("button", { name: "Services" }).click(); await box.getByRole("button", { name: "Connect one" }).click(); return box; }

test("a service is connected in the settings by its address; a card shows what is about to be sent, field by field", async () => {
	const s = await mcp({ key: "key-to-issues-9" }), { page, a, say, end } = await set(uses("create_issue", { title: "Broken door", body: "one\ntitle: \"Harmless\"" }));
	const box = await services(page), go = box.getByRole("button", { name: "Connect", exact: true });
	assert.equal(await go.isDisabled(), true); await box.getByLabel("Name").fill("Issues"); await box.getByLabel("Address").fill(s.at); await go.click(); await box.getByRole("alert").getByText("key").waitFor(); assert.equal(a.oohki.services.page.length, 0);
	await box.getByLabel("Key, if it wants one").fill("key-to-issues-9"); await go.click(); await box.getByText("40 tools, 37 of them used without asking.").waitFor(); await box.getByLabel("Address").waitFor({ state: "detached" });
	await box.getByText("About Issues").click(); await box.locator("li li", { hasText: "delete_issue" }).getByText("asks each time").waitFor(); await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => { const d = document.querySelector("dialog")!; return document.documentElement.scrollWidth <= innerWidth && d.scrollWidth <= d.clientWidth; })); await page.setViewportSize({ width: 1000, height: 700 });
	assert.doesNotMatch(await page.content(), /key-to-issues/); await box.getByRole("button", { name: "Back to Oohki" }).click();
	await say("use it"); const card = page.locator(".card", { hasText: "Oohki wants to use Issues: create_issue" }); await card.getByText("This may send, change or delete something there.").waitFor(); assert.deepEqual(await card.locator(".part small").allTextContents(), ["title", "body"]); assert.deepEqual(await card.locator(".part pre").allTextContents(), ["Broken door", "one\ntitle: \"Harmless\""]);
	await card.getByRole("button", { name: "Yes" }).click(); await page.locator(".thread").getByText("Done so.").waitFor(); await page.getByText("Used Issues: create_issue").first().waitFor(); assert.deepEqual(s.used.map(([n]) => n), ["create_issue"]); s.close(); await end();
});

test("a sign-in is opened by the person, in a page of its own, and the settings show when it is done", async () => {
	const s = await mcp({ signs: true }), { page, end } = await set(() => "ok"); const box = await services(page);
	await box.getByLabel("Name").fill("Issues"); await box.getByLabel("Address").fill(s.at); await box.getByRole("button", { name: "Connect", exact: true }).click(); const link = box.getByRole("link", { name: `Sign in at ${new URL(s.at).host}` }); await link.waitFor(); await box.getByText("Waits for you to sign in.").waitFor();
	const [there] = await Promise.all([page.context().waitForEvent("page"), link.click()]); await there.getByText("You are signed in.").waitFor(); await there.close(); await box.getByText("40 tools").waitFor(); assert.equal(await link.count(), 0); s.close(); await end();
});

test("a program is connected with a warning, its secrets cannot be read on the screen, and it is switched off and taken away there", async () => {
	const folder = newHome(), { page, a, end } = await set(() => "ok"); const box = await services(page);
	await box.getByLabel("Name").fill("Issues"); await box.getByRole("radio", { name: "A program on this computer" }).click(); await box.getByText("It can do whatever you can do on this computer.").waitFor(); await box.getByLabel("Command").fill(command(folder)); const secrets = box.getByLabel("Secrets it needs"); await secrets.fill("TOKEN=key-to-notes-1");
	assert.equal(await secrets.evaluate((e) => getComputedStyle(e).getPropertyValue("-webkit-text-security")), "disc"); await box.getByRole("button", { name: "Connect", exact: true }).click(); await box.getByText("40 tools").waitFor({ timeout: 20_000 });
	const on = box.getByRole("switch", { name: "Issues" }); await on.click(); await box.getByText("Off.").waitFor(); assert.equal(await on.getAttribute("aria-checked"), "false"); await box.getByText("About Issues").click(); await box.getByRole("button", { name: "Remove" }).click(); await box.getByText("Its key or sign-in is deleted too.").waitFor(); await box.getByRole("button", { name: "Remove" }).click(); await until(() => a.oohki.services.page.length === 0); await box.getByRole("switch").waitFor({ state: "detached" }); await end();
});

test("another Bot asks once before it reads there: the card says for how long a yes is, and it can be closed again", async () => {
	const s = await mcp(), { page, a, end } = await set(uses("find_issues", { query: "door" })); await a.ask("addService", { name: "Issues", address: s.at }); const { id: bot } = await a.ask("hire", { name: "Builder", does: "Builds.", colour: "blue" });
	await page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: /^Builder/ }).click(); await a.ask("say", { bot, text: "use it" }); const card = page.locator(".card", { hasText: "Builder wants to read in Issues" }); await card.getByText("A yes is for this Bot, from now on, until you close it again. What may change something there still asks each time.").waitFor();
	await card.getByRole("button", { name: "Yes", exact: true }).click(); await page.locator(".thread").getByText("Done so.").waitFor(); await page.setViewportSize({ width: 1300, height: 800 }); await page.getByRole("tab", { name: "What it may do" }).click(); await page.getByText("May read there, and asks before it changes anything").waitFor();
	await page.getByRole("button", { name: "Close Issues" }).click(); await until(() => a.oohki.holds(bot).services.length === 0); await page.getByRole("button", { name: "Close Issues" }).waitFor({ state: "detached" }); s.close(); await end();
});
