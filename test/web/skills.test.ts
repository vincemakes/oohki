// How something is done, as the person meets it: on a card with all of it, and in the settings.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { until } from "../bot/scripted.ts";
import { lastIsResult, lastSaid } from "../app/page.ts";
import { set } from "./browser.ts";

const HOW = "1. Take the numbers.\n2. Put the sum first.";
const suggests = (m: { role: string; content: unknown }[]) => lastIsResult(m) ? "Kept it." : /^keep/.test(lastSaid(m)) ? { tool: "keep_skill", input: { name: "weekly-report", when: "The report of the week is wanted.", how: HOW } } : "ok";

test("a card shows all that would be kept; in the settings it is read and removed", async () => {
	const shown: string[] = [], { page, a, say, end } = await set(suggests, { app: { reveal: (folder) => { shown.push(folder); } } }), folder = path.join(a.home, "oohki", "skills");
	await say("keep it"); const card = page.locator(".card", { hasText: "Oohki wants to keep how to do this: weekly-report" }); await card.getByText("All your Bots will do it like this, so read it.").waitFor(); assert.deepEqual(await card.locator(".part").allTextContents(), ["WhenThe report of the week is wanted.", `How${HOW}`]); assert.equal(fs.existsSync(folder), false);
	await card.getByRole("button", { name: "Yes" }).click(); await page.locator(".thread").getByText("Kept it.").waitFor(); await page.getByText("Kept how to do weekly-report").waitFor(); await say("keep it"); await page.locator(".card", { hasText: "Oohki wants to change how to do this: weekly-report" }).getByText("It takes the place of the one that is there.").waitFor(); await page.getByRole("button", { name: "No" }).click(); await until(() => page.locator(".thread").getByText("Kept it.").count().then((n) => n === 2));
	fs.mkdirSync(path.join(folder, "half")); fs.writeFileSync(path.join(folder, "half", "SKILL.md"), "no beginning"); await page.getByRole("button", { name: "Settings" }).click(); const box = page.getByRole("dialog", { name: "Settings" }); await box.getByRole("button", { name: "Skills" }).click();
	await box.getByText("The folder half cannot be used").waitFor(); await box.getByText("What weekly-report says").click(); await box.getByText("Put the sum first.").waitFor(); await box.getByRole("button", { name: "Open the folder" }).click(); await until(() => shown.length === 1); assert.equal(shown[0], folder);
	await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => { const d = document.querySelector("dialog")!; return document.documentElement.scrollWidth <= innerWidth && d.scrollWidth <= d.clientWidth; })); await box.getByRole("button", { name: "Remove weekly-report" }).click(); await box.getByText("What weekly-report says").waitFor({ state: "detached" }); assert.deepEqual(fs.readdirSync(folder), ["half"]); await end();
});
