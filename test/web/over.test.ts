// What of an earlier line is asked for only when somebody looks: they must not notice more of it than that it is there.
import test from "node:test";
import assert from "node:assert/strict";
import { newHome, until } from "../bot/scripted.ts";
import { KEY, set, talksSlowly } from "./browser.ts";

const LINES = Array.from({ length: 200 }, (_, i) => `row ${i}`).join("\n"), write = { tool: "write_file", input: { path: "a.txt", content: LINES } };

test("what is behind a step comes when it is opened, in the conversation and beside it, and once is enough", async () => {
	const calls = [write, { tool: "read_file", input: { path: "a.txt" } }]; let n = 0; const { page, say, end } = await set(() => calls[n++] ?? "All done."), asked: string[] = []; await page.setViewportSize({ width: 1300, height: 800 });
	page.on("request", (r) => { if (r.url().endsWith("/api/steps")) asked.push(String(r.postDataJSON().step ?? "all")); }); await say("Go."); const thread = page.locator(".thread"), beside = page.getByRole("complementary", { name: "About Oohki" });
	await thread.getByText("All done.").waitFor(); await beside.getByText("Read a.txt").waitFor(); assert.deepEqual(asked, ["all"], "only that they were"); await page.reload(); await beside.getByText("Read a.txt").waitFor(); asked.length = 0;
	const step = thread.getByText("Wrote a.txt", { exact: true }); assert.equal(await thread.locator(".step").count(), 1); await step.click(); await thread.getByText("row 199").waitFor(); await step.click(); await step.click(); await thread.getByText("row 199").waitFor(); assert.equal(asked.length, 1);
	await beside.getByText("Read a.txt").click(); await beside.getByText("row 199").waitFor(); assert.equal(asked.length, 2); await end();
});

test("whoever looks at the steps of a line when it comes to its end goes on looking at them", async () => {
	const slow = talksSlowly([{ calls: [["write_file", write.input]] }, { says: "All done." }]), { page, a, say, end } = await set(() => "", { connect: false }); await a.ask("connect", { source: "other", address: await slow.listen(), key: KEY, model: "small" });
	await say("Go."); slow.next(); const step = page.locator(".thread").getByText("Wrote a.txt", { exact: true }); await step.click(); const row = page.locator(".thread").getByText("row 199"); await row.waitFor(); await row.evaluate((e) => { (globalThis as unknown as { was: Element }).was = e; });
	const beside = page.getByRole("complementary", { name: "About Oohki" }); await page.setViewportSize({ width: 1300, height: 800 }); await beside.getByText("Wrote a.txt").waitFor();
	await beside.evaluate((e) => { const w = globalThis as unknown as { empty: number }; w.empty = 0; new MutationObserver(() => { if (!e.querySelector(".steps .step")) w.empty++; }).observe(e, { childList: true, subtree: true }); });
	slow.next(); await page.locator(".thread").getByText("All done.").waitFor(); await page.waitForTimeout(200); assert.equal(await page.evaluate(() => (globalThis as unknown as { empty: number }).empty), 0, "nor is the list beside it empty for a moment"); assert.ok(await row.evaluate((e) => e === (globalThis as unknown as { was: Element }).was), "it is not even drawn anew"); slow.close(); await end();
});

test("what was opened at the end is read from its beginning, also when it takes a while to come", async () => {
	let n = 0; const { page, a, say, end } = await set(() => n++ ? "All done." : write), view = page.locator(".thread"); await say("Go."); await view.getByText("All done.").waitFor(); await page.reload();
	await page.route("**/api/steps", async (r) => { await new Promise((go) => setTimeout(go, 400)); await r.continue(); }); const step = view.getByText("Wrote a.txt", { exact: true }); await step.click(); a.oohki.bots.tell("oohki", "work 8", "One has ended."); await view.getByText("row 199").waitFor({ state: "attached" });
	a.oohki.bots.tell("oohki", "work 9", "Another has ended."); await until(async () => await view.getByText("All done.").count() === 3); await page.waitForTimeout(150); const at = (await step.boundingBox())!, all = (await view.boundingBox())!; assert.ok(at.y >= all.y && at.y < all.y + all.height, `${at.y} in ${all.y} to ${all.y + all.height}`); await end();
});

test("earlier lines come by themselves on the way up, and at once where a few do not fill the window", async () => {
	const { page, a, end } = await set(() => "ok"), lines = page.locator(".thread [id^=line-]"), top = () => page.locator(".thread").evaluate((v) => v.scrollTop); for (let i = 1; i <= 60; i++) await a.ask("say", { text: `line ${i}` }); await a.oohki.bots.quiet();
	await page.reload(); await page.getByText("line 60", { exact: true }).waitFor(); assert.equal(await lines.count(), 12); const box = (await page.locator(".thread").boundingBox())!; await page.mouse.move(box.x + 200, box.y + 200);
	await page.mouse.wheel(0, -500); await until(async () => await lines.count() === 52); await page.waitForTimeout(200);
	const at = await top(), seen = (await page.getByText("line 54", { exact: true }).boundingBox())!; assert.ok(at > 1000 && seen.y > box.y && seen.y < box.y + box.height, `what came above moves nothing: ${at}, ${seen.y}`);
	await page.mouse.wheel(0, -90_000); await until(async () => await lines.count() === 60); assert.equal(await page.getByRole("button", { name: "Show earlier" }).count(), 0);
	await page.setViewportSize({ width: 1000, height: 3000 }); await page.reload(); await page.getByText("line 60", { exact: true }).waitFor(); await until(async () => await lines.count() > 12); assert.ok(await page.getByText("line 60", { exact: true }).isVisible()); await end();
});

test("what they said yes to is listed also when it is further back than the lines that are here", async () => {
	const folder = newHome(); let n = 0; const { page, a, say, end } = await set(() => n++ ? "ok" : { tool: "read_file", input: { path: folder } }); await say("Look."); await page.getByRole("button", { name: "Yes", exact: true }).click(); await page.locator(".thread").getByText("ok", { exact: true }).waitFor();
	for (let i = 1; i <= 20; i++) await a.ask("say", { text: `line ${i}` }); await a.oohki.bots.quiet(); await page.setViewportSize({ width: 1300, height: 800 }); await page.reload(); await page.getByRole("tab", { name: "What it may do" }).click(); await page.getByText("You said yes").waitFor(); assert.match(await page.getByRole("heading", { name: /^You said yes/ }).innerText(), /1$/); await end();
});
