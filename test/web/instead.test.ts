// Who writes while a card is open, in a real browser: the card folds away where it stood, and the words are read.
import test from "node:test";
import assert from "node:assert/strict";
import { newHome, until } from "../bot/scripted.ts";
import { lastIsResult, lastSaid } from "../app/page.ts";
import { KEY, set, talksSlowly } from "./browser.ts";

const at = (time: string) => ({ tool: "schedule", input: { title: "News", task: "Look for news.", time } }), FOLDED = "Did not schedule News. You wrote instead";

test("the card becomes one line at its place, the words are read, and a new card may come", async () => {
	const { page, a, say, end } = await set((m) => lastIsResult(m) ? "ok" : lastSaid(m).startsWith("Each day") ? at("10:00") : lastSaid(m).startsWith("Yes, but") ? at("09:00") : "Two things."), thread = page.locator(".thread"), yes = page.getByRole("button", { name: "Yes", exact: true });
	await say("Each day."); await yes.waitFor(); await say("First tell me what you found."); await thread.getByText("Two things.").waitFor(); assert.equal(await yes.count(), 0); assert.equal(await thread.getByText(/Read (as soon|when)|Waits for/).count(), 0);
	const order = async (...all: string[]) => { const text = await thread.innerText(), found = all.map((x) => text.indexOf(x)); assert.ok(found.every((n, i) => n > (found[i - 1] ?? -1)), text); }; await order("Each day.", FOLDED, "First tell me", "Two things."); await page.reload(); await thread.getByText("Two things.").waitFor(); await order("Each day.", FOLDED, "First tell me", "Two things.");
	await say("Each day, please."); await yes.waitFor(); await say("Yes, but at nine."); await thread.getByText("Every day at 09:00").waitFor(); assert.equal(await yes.count(), 1); await yes.click(); await until(() => a.oohki.bots.times.of("oohki").length === 1); assert.equal(a.oohki.bots.times.of("oohki")[0]!.time, "09:00"); await end();
});

test("in the team chat too, for as long as the Bot is at it", async () => {
	const slow = talksSlowly([{ calls: [["read_file", { path: newHome() }]] }, { says: "Not there yet." }]), { page, a, end } = await set(() => "ok", { connect: false }); await a.ask("connect", { source: "other", address: await slow.listen(), key: KEY, model: "small" }); await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" });
	await page.getByRole("button", { name: /Team chat/ }).first().click(); const box = page.getByRole("textbox", { name: "Message the team" }), say = async (x: string) => { await box.fill(x); await box.press("Enter"); await until(async () => await box.inputValue() === ""); }; await say("@Builder Look."); slow.next(); await page.getByRole("button", { name: "Yes", exact: true }).waitFor();
	await say("@Builder How far are you?"); await page.getByText("Builder has read this and goes on").waitFor(); await page.getByText(/^Did not read .+ You wrote instead$/).waitFor(); await page.getByRole("status").getByText("Thinking", { exact: true }).waitFor(); assert.equal(await page.getByRole("button", { name: "Yes", exact: true }).count(), 0); slow.next(); await page.locator(".thread").getByText("Not there yet.").waitFor(); await end(); slow.close();
});
