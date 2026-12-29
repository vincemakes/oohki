// The limit on what is spent, as the person meets it: in the settings, and where a line has stopped at it.
import test from "node:test";
import assert from "node:assert/strict";
import { until } from "../bot/scripted.ts";
import { lastSaid, standsFor } from "../app/page.ts";
import { KEY, set } from "./browser.ts";

test("the settings hold a limit for the day and one for the month; each can be changed, or taken away", async () => {
	const { page, a, end } = await set(() => "ok"), limits = () => a.oohki.spending.limits; await page.getByRole("button", { name: "Settings" }).click(); await page.getByRole("button", { name: "Limits" }).click();
	const day = page.getByRole("textbox", { name: "Most in a day" }), month = page.getByRole("textbox", { name: "Most in a month" }); assert.deepEqual([await day.inputValue(), await month.inputValue()], ["5", "50"]); await page.getByText("$0.00 so far today").waitFor();
	await page.evaluate(() => { const seen = Object.assign(globalThis, { seen: [] as string[] }).seen, look = (): void => { const box = document.querySelector<HTMLInputElement>(".amount input"); if (!box) return; seen.push(box.value); requestAnimationFrame(look); }; look(); });
	await day.fill("2.50"); await day.press("Enter"); await until(() => limits().day === 2.5); await until(async () => await day.inputValue() === "2.5"); assert.deepEqual(limits(), { day: 2.5, month: 50 });
	assert.equal(await page.evaluate(() => { const { seen } = globalThis as unknown as { seen: string[] }; return seen.filter((v, i) => v !== seen[i - 1]).slice(1).includes("5"); }), false, "the old limit is not seen again for a moment");
	await month.fill("1,200"); await day.focus(); await until(() => limits().month === 1200); await until(async () => await month.inputValue() === "1200"); await month.fill("$ 30,5"); await month.press("Enter"); await until(() => limits().month === 30.5);
	for (const odd of ["much", "0", "-3", "999999999"]) { await month.fill(odd); await month.press("Enter"); await until(async () => await month.inputValue() === "30.5"); } assert.equal(limits().month, 30.5);
	await month.fill("7"); await month.press("Escape"); assert.equal(await month.inputValue(), "30.5"); await month.fill(""); await month.press("Enter"); await until(() => limits().month === null); assert.equal(await month.getAttribute("placeholder"), "No limit");
	await page.getByRole("button", { name: "Back to Oohki" }).click(); await end();
});

test("the settings hold how much memory and disk they may take, and say what they take now", async () => {
	const { page, a, end } = await set(() => "ok"), limits = () => a.oohki.room.limits; await page.getByRole("button", { name: "Settings" }).click(); await page.getByRole("button", { name: "Limits" }).click(); const memory = page.getByRole("textbox", { name: "Most memory" }), disk = page.getByRole("textbox", { name: "Most disk" }); assert.equal(await disk.inputValue(), "20"); assert.equal(await page.getByText(/^\d+(\.\d)? GB now$/).count(), 2); const cores = page.getByRole("textbox", { name: "Most CPU" }); assert.equal(await cores.inputValue(), String(limits().cores)); await cores.fill("4 cores"); await cores.press("Enter"); await until(() => limits().cores === 4); await page.getByText(/^\d+(\.\d)? cores? now$/).waitFor();
	await memory.fill("6 GB"); await memory.press("Enter"); await until(() => limits().memory === 6); await until(async () => await memory.inputValue() === "6"); await disk.fill(""); await disk.press("Enter"); await until(() => limits().disk === null); assert.equal(await disk.getAttribute("placeholder"), "No limit"); assert.equal(limits().memory, 6);
	await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await end();
});

test("what is typed while the amount before it is being saved stays", async () => {
	const { page, a, end } = await set(() => "ok"), limits = () => a.oohki.spending.limits; await page.getByRole("button", { name: "Settings" }).click(); await page.getByRole("button", { name: "Limits" }).click();
	const day = page.getByRole("textbox", { name: "Most in a day" }), month = page.getByRole("textbox", { name: "Most in a month" }); await month.waitFor();
	/* Typed, left and typed again before the page can hear of the first. */
	await month.evaluate(async (e) => { const box = e as HTMLInputElement, type = async (x: string): Promise<void> => { box.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, x); box.dispatchEvent(new Event("input", { bubbles: true })); for (let i = 0; i < 20; i++) await null; }; await type("1200"); box.blur(); await type("30.5"); });
	await until(() => limits().month === 1200); await a.ask("limit", { day: 7, month: 1200 }); await until(async () => await day.inputValue() === "7"); assert.equal(await month.inputValue(), "30.5"); await month.press("Enter"); await until(() => limits().month === 30.5); assert.equal(limits().day, 7); await end();
});

test("a line that has stopped at the limit says so and how much it is; the limit is changed from there, and the line goes on", async (t) => {
	const { page, a, s, say, end } = await set((m) => `about ${lastSaid(m)}`, { connect: false }); s.says.lists = [{ id: "odd-one" }]; s.says.used = { prompt_tokens: 300_000, completion_tokens: 0 }; standsFor(t, "https://models.example/v1", s.at);
	await a.ask("connect", { source: "other", address: "https://models.example/v1", key: KEY, model: "odd-one" }); await a.ask("limit", { day: 1, month: null }); await say("one"); await page.locator(".thread").getByText("about one").waitFor(); await say("two");
	const card = page.locator(".card", { hasText: "Your limit for today is reached. Your line is kept." }); await card.getByText("$1.50 of $1.00").waitFor(); await card.getByRole("button", { name: "Change the limit" }).click();
	await page.getByText("$1.50 so far today").waitFor(); await page.getByText("The price of odd-one is not known here. A million tokens are counted as $5 when read and $25 when written.").waitFor(); const day = page.getByRole("textbox", { name: "Most in a day" }); await day.fill("20"); await day.press("Enter");
	await page.locator(".thread").getByText(/about .*(two|broke)/s).waitFor(); await card.waitFor({ state: "detached" }); await page.getByText("$3.00 so far today").waitFor(); await page.getByRole("button", { name: "Back to Oohki" }).click(); await end();
});
