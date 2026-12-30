// A schedule in a real browser: what is read before the yes, the list beside the conversation, and a run that was slept through.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { canBox } from "../../src/bot/index.ts";
import { newHome, until } from "../bot/scripted.ts";
import { lastIsResult, lastSaid } from "../app/page.ts";
import { set } from "./browser.ts";

test("a day that it has set itself stands in the conversation and can be cancelled there", async () => {
	const on = new Date(Date.now() + 5 * 86_400_000), date = `${on.getFullYear()}-${String(on.getMonth() + 1).padStart(2, "0")}-${String(on.getDate()).padStart(2, "0")}`;
	const { page, say, end } = await set((m) => lastIsResult(m) ? "I come back to it." : { tool: "schedule", input: { title: "How the **post** went", task: "Look.", time: "09:00", date } }), step = page.locator(".thread .step").filter({ hasText: "Comes back to it" });
	await say("Post it."); await step.waitFor(); assert.match(await step.innerText(), new RegExp(`Comes back to it .*${on.getDate()}.* 09:00: .*How the \\*\\*post\\*\\* went`)); assert.equal(await page.locator(".thread .card").count(), 0);
	await step.getByRole("button", { name: "Cancel" }).click(); await step.getByText("Cancelled").waitFor(); assert.equal(await step.getByRole("button").count(), 0); await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await end();
});

test("what Oohki looks out for: the card shows the command and what it prints, and a run says that something changed", { skip: !canBox }, async () => {
	const open = fs.realpathSync(newHome()); let ahead = 0; const { page, a, say, end } = await set((m) => lastSaid(m).includes("(schedule 1") ? "It is 9 now." : lastIsResult(m) ? "It is set." : { tool: "schedule", input: { title: "The price", task: "Tell me the price.", watch: `cat ${open}/price` } }, { app: { now: () => Date.now() + ahead } });
	fs.writeFileSync(path.join(a.home, "oohki/bots/oohki/opened.json"), JSON.stringify([open])); const file = path.join(open, "price"), card = page.locator(".thread .card"), row = page.getByRole("complementary", { name: "About Oohki" }).locator("details.time"); await page.setViewportSize({ width: 1300, height: 900 }); fs.writeFileSync(file, "10");
	await say("Look out for the price."); await card.getByText("Oohki wants to look out for this").waitFor(); assert.match(await card.innerText(), /with the internet.*The price\s+Looks every 30 minutes\s+The command\s+cat \S+\/price\s+It prints now\s+10\s+When that changes\s+Tell me the price\./s);
	await page.getByRole("button", { name: "Yes", exact: true }).click(); await row.waitFor(); assert.match(await row.innerText(), /The price\s+Looks every 30 minutes/); await row.locator("summary").click(); await row.getByText("/price").waitFor();
	fs.writeFileSync(file, "9"); ahead = 1_860_000; a.oohki.bots.times.look(); await page.locator(".thread").getByText("The price \u00b7 Something changed").waitFor(); await page.locator(".thread").getByText("It is 9 now.").waitFor(); await a.oohki.bots.quiet();
	fs.rmSync(file); const { times } = a.oohki.bots; for (let n = 0; n < 3; n++) { const { upto } = times.get(1)!; ahead += 1_860_000; times.look(); await until(() => times.get(1)!.upto > upto); } await row.getByText("Could not look \u00b7 Looks every 30 minutes").waitFor(); await page.locator(".thread").getByText("The price \u00b7 Could not look").waitFor(); await a.oohki.bots.quiet();
	fs.writeFileSync(file, "9"); ahead += 3_700_000; times.look(); await until(async () => !/Could not look/.test(await row.innerText())); await a.oohki.bots.quiet(); await end();
});

test("from the card to the list: it says when, it is done now, paused, let go on and taken off", async () => {
	let says = "Two **new** things.", ahead = 0; const last = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
	const NEWS = { title: "News of the day", task: "Look for news.\nTell me only when there is some.", time: "09:00" };
	const { page, a, say, end } = await set((m) => lastSaid(m).includes("(schedule 1, ") ? says : lastIsResult(m) ? "It is set." : lastSaid(m) === "Later." ? { tool: "schedule", input: { number: 1, time: "10:30", days: ["mon", "fri"], until: last } } : { tool: "schedule", input: NEWS }, { app: { now: () => Date.now() + ahead } });
	await page.setViewportSize({ width: 1300, height: 900 }); const thread = page.locator(".thread"), card = page.locator(".thread .card"), beside = page.getByRole("complementary", { name: "About Oohki" }), row = beside.locator("details.time"), yes = page.getByRole("button", { name: "Yes", exact: true }), press = (name: string) => row.getByRole("button", { name, exact: true }).click();
	await say("Every morning at nine."); await card.getByText("Oohki wants to do this on a schedule").waitFor(); const text = await card.innerText(); for (const x of [/while this computer is awake and Oohki is open/, /News of the day\s+Every day at 09:00\s+First time: (Today|Tomorrow) 09:00/, /Look for news\.\nTell me only when there is some\./]) assert.match(text, x); assert.equal(await row.count(), 0);
	await yes.click(); await row.waitFor(); assert.match(await row.innerText(), /News of the day\s+Every day at 09:00/); await row.locator("summary").click(); await row.getByText("It has not run yet.").waitFor(); assert.match(await row.innerText(), /Next: (Today|Tomorrow) 09:00\s+Look for news\./);
	await press("Run now"); await thread.getByText("News of the day · You wanted it now").waitFor(); await thread.locator("strong").getByText("new").waitFor(); await row.getByRole("button", { name: /^Today .* · Done$/ }).waitFor();
	says = "NOTHING_NEW"; await press("Run now"); await thread.getByText("News of the day · You wanted it now · Nothing new").waitFor(); await row.getByRole("button", { name: /Nothing new$/ }).waitFor(); assert.equal(await thread.getByText("NOTHING_NEW").count(), 0);
	await say("Later."); await card.getByText("Oohki wants to change this on its schedule").waitFor(); assert.match(await card.innerText(), /Every Monday and Friday at 10:30, until \w{3}, \w{3} \d+\s+First time: [^\n]+\s+Instead of Every day at 09:00/); await yes.click(); await row.getByText("Every Monday and Friday at 10:30").waitFor();
	await press("Pause"); await row.getByText(/^Paused/).waitFor(); await press("Go on"); await until(async () => await row.getByText(/^Paused/).count() === 0);
	// An hour after the fourth time from now, whatever day and hour it is here: the next is days away.
	const { times } = a.oohki.bots; let due = Date.now(); for (let n = 0; n < 4; n++) due = times.next(times.get(1)!, due)!; says = "It is late."; ahead = due + 3_600_000 - Date.now(); times.look(); await thread.getByText("It is late.").waitFor(); assert.match(await thread.innerText(), /News of the day · Was due: \w+ \d+ 10:30 · 3 before it were missed/);
	await press("Remove"); await until(async () => await row.count() === 0); await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await a.oohki.bots.quiet(); await end();
});
