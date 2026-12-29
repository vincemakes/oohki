// The conversation in a real browser: what is said arrives once, and nobody else gets in.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { KeysUntilExit } from "../../src/app/keys.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, lastIsResult, lastSaid, service } from "../app/page.ts";
import { choose, assets, browser, KEY, runOn, set, talksSlowly } from "./browser.ts";

test("from nothing to an answer: the line waits, a wrong key is refused, the right one lets it go on", async () => {
	const { page, a, s, say, end } = await set((m) => `I heard: ${lastSaid(m)}`, { connect: false });
	assert.ok(!page.url().includes(a.oohki.token), "the token is out of the address"); await say("Good morning"); await page.getByText("Your line is kept").waitFor();
	await page.locator(".card").getByRole("button", { name: "Choose a model" }).click(); const it = page.getByRole("dialog", { name: "Settings" }), mine = it.getByRole("button", { name: /^What Default runs on/ }); assert.equal(await mine.innerText(), "Choose a model", "none is chosen for the person");
	await mine.click(); await it.getByText("No model is connected yet.").waitFor(); await page.keyboard.press("Escape"); await choose(it, "Connect a provider", "Another address"); await it.getByLabel("Address").fill(s.at); const key = it.getByLabel("Key, if it wants one"); assert.equal(await key.getAttribute("type"), "password");
	await key.fill("sk-wrong-00000"); await key.press("Enter"); await it.getByText("This key was refused.").waitFor(); await key.fill(KEY); await key.press("Enter"); await key.waitFor({ state: "detached" }); await it.getByText("Your own address \u00b7 2 models").waitFor(); assert.equal(a.oohki.model, null);
	await runOn(it, "Default", "small"); await until(() => a.oohki.model?.model === "small"); await it.getByRole("button", { name: "Back to Oohki" }).click(); await page.getByText("I heard: Good morning").waitFor();
	assert.ok(!(await page.content()).includes(KEY) && !(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes(KEY)); await end();
});

test("a card survives a reload and a restart of Oohki, and the page finds its way back by itself", async () => {
	const said = "Book the small hotel.", keys = new KeysUntilExit(), s = await service(KEY, (m) => lastIsResult(m) ? "It is noted." : lastSaid(m) === said ? "Which one?" : { tool: "remember", input: { quote: said, note: "by the lake" } });
	let a = await app({ assets, keys }); await a.ask("connect", { source: "other", address: s.at, key: KEY, model: "small" }); const page = await (await browser.newContext()).newPage(), port = Number(new URL(a.served.url).port);
	page.setDefaultTimeout(6000); await page.goto(`${a.served.url}#${a.oohki.token}`); await a.ask("say", { text: said }); await a.ask("say", { text: "You know it." }); const yes = page.getByRole("button", { name: "Yes" }); await yes.waitFor(); await page.getByText(/You did not say this just now/).waitFor(); await page.reload(); await yes.waitFor(); await page.getByText("by the lake").waitFor();
	await a.close(); await page.getByText("Oohki is not running.").waitFor(); a = await app({ assets, keys, home: a.home, port }); await page.getByText("Oohki is not running.").waitFor({ state: "detached" });
	await yes.click(); await page.getByText("It is noted.").waitFor(); await page.getByRole("button", { name: "Undo" }).click(); await page.getByText("Undone").waitFor(); assert.equal(a.oohki.bots.facts("oohki").length, 0); await page.context().close(); await a.close(); s.close();
});

test("what a model writes cannot run, load or look like a button of ours", async () => {
	// Each in its own paragraph: in one line the first would swallow the rest.
	const evil = ["plain", "<button>Yes</button>", "word <button>Yes</button> word", `<img src=x onerror="document.title='owned'">`, "<iframe src='https://evil.example'></iframe>", `<a href="javascript:document.title='owned'">a</a>`, "![p](https://evil.example/p.png)", "[the whole plan](#plan-for-the-trip-to-kobe-in-may-and-so-on-x)",
		"[go](javascript:document.title='owned')", "<div style='position:fixed;inset:0'>over everything</div>", "<form action='https://evil.example'><input name='key'></form>", `<script>document.title="owned"</script>`, "**the end**"].join("\n\n");
	const { page, say, end } = await set(() => evil), asked: string[] = []; page.on("request", (r) => { if (!r.url().startsWith("http://127.0.0.1")) asked.push(r.url()); });
	await say("hi"); await page.locator(".t").getByText("the end").waitFor(); assert.equal(await page.title(), "Oohki"); assert.equal(await page.locator(".t").locator("script, img, iframe, button:not(.copy > *), form, input, [style]").count(), 0); assert.equal(await page.locator(".t .copy").count(), 1, "the one that is ours");
	for (const href of await page.locator(".t a").evaluateAll((as) => as.map((x) => x.getAttribute("href")!))) assert.match(href, /^https:/); assert.deepEqual(asked, []); await end();
});

test("Enter sends, but not while an input method is at work, and never twice", async () => {
	const { page, a, end } = await set(() => "ok"), box = page.getByRole("textbox", { name: "Message Oohki" }); await box.fill("ni hao");
	await box.dispatchEvent("keydown", { key: "Enter", isComposing: true }); await box.dispatchEvent("keydown", { key: "Enter", keyCode: 229 }); await box.press("Shift+Enter"); assert.equal(await box.inputValue(), "ni hao\n"); assert.equal(a.oohki.bots.turns("oohki").length, 0);
	await box.evaluate((b) => { for (let i = 0; i < 3; i++) b.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }); await page.getByText("ok", { exact: true }).waitFor(); assert.equal(a.oohki.bots.turns("oohki").length, 1); await end();
});

test("Enter at the moment a line has arrived does not send it again", async () => {
	const { page, a, end } = await set(() => "ok"), box = page.getByRole("textbox", { name: "Message Oohki" }); await box.fill("only once");
	/* Pressed again and again from when the answer is here until the page has drawn the empty box. */
	await box.evaluate((b) => { const real = window.fetch; window.fetch = async (...of) => {
		const res = await real(...of); if (!String(of[0]).endsWith("/api/say")) return res;
		window.fetch = real; const json = res.json.bind(res);
		res.json = async () => { const said = await json() as unknown; void (async () => { for (let i = 0; i < 50; i++) { await null; b.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); } })(); return said; }; return res;
	}; });
	await box.press("Enter"); await until(async () => await box.inputValue() === ""); await page.getByText("ok", { exact: true }).first().waitFor(); await a.oohki.bots.quiet(); assert.equal(a.oohki.bots.turns("oohki").length, 1); await end();
});

test("what is said while it works says when it is read, and then stands where it was read", async () => {
	const slow = talksSlowly([{ calls: [["read_file", { path: newHome() }]] }, { says: "Blue it is." }]), at = await slow.listen(), { page, a, say, end } = await set(() => "ok", { connect: false }); await a.ask("connect", { source: "other", address: at, key: KEY, model: "small" }); const thread = page.locator(".thread");
	await say("Build it."); await say("Too early."); await thread.getByText("Waits for the lines before it").waitFor(); slow.next(); await thread.getByText("Read when you have answered the card").waitFor(); assert.equal(await thread.getByText("Waits for the lines before it").count(), 0); await say("Make it blue.");
	await thread.getByRole("button", { name: "Take back" }).first().click(); await thread.getByText("Too early.").waitFor({ state: "detached" }); await page.getByRole("button", { name: "No", exact: true }).click(); await until(async () => await thread.getByRole("button", { name: "Take back" }).count() === 0); assert.deepEqual(await thread.locator(".me").allInnerTexts(), ["Build it.", "Make it blue."]); await thread.getByRole("img", { name: "Working", exact: true }).waitFor();
	slow.next(); await thread.getByText("Blue it is.").waitFor(); const all = await thread.innerText(), order = ["Build it.", "Make it blue.", "Blue it is."].map((x) => all.indexOf(x)); assert.ok(order.every((n, i) => n > (order[i - 1] ?? -1)), all);
	await page.reload(); await thread.getByText("Make it blue.").waitFor(); assert.deepEqual(await thread.locator(".me").allInnerTexts(), ["Build it.", "Make it blue."]); await end(); slow.close();
});

test("lines behind a card can be taken back, and Stop stops what is under way", async () => {
	const { page, a, say, end } = await set((m) => lastIsResult(m) ? "ok" : { tool: "schedule", input: { title: "First", task: "Look.", time: "09:00" } }); await say("first"); await page.getByRole("button", { name: "Yes" }).waitFor(); await say("second");
	await page.getByRole("button", { name: "Take back" }).click(); await page.getByText("second").waitFor({ state: "detached" }); await page.getByRole("button", { name: "Stop" }).click(); await page.getByText("You stopped this.").waitFor();
	assert.equal(await page.getByRole("button", { name: "Yes" }).count(), 0); assert.deepEqual(a.oohki.bots.turns("oohki").map((t) => t.state), ["stopped"]); await end();
});

test("Escape stops it as Stop does, and is seen to; it is not taken from what else it closes", async () => {
	const slow = talksSlowly([{ says: "One." }, { says: "Two." }]), at = await slow.listen(), { page, a, say, end } = await set(() => "ok", { connect: false }); await a.ask("connect", { source: "other", address: at, key: KEY, model: "small" });
	const state = () => a.oohki.bots.turns("oohki").map((t) => t.state).join(), halt = page.getByRole("button", { name: "Stop" }), box = page.getByRole("textbox", { name: "Message Oohki" }); await say("Build it."); await halt.waitFor(); await until(() => state() === "working");
	await page.getByRole("button", { name: "Settings" }).click(); await page.getByRole("dialog", { name: "Settings" }).waitFor(); await page.keyboard.press("Escape"); await page.getByRole("dialog", { name: "Settings" }).waitFor({ state: "detached" });
	await page.getByRole("button", { name: /^What Oohki runs on/ }).click(); const pop = page.getByRole("dialog", { name: "What Oohki runs on" }); await pop.getByRole("option").first().waitFor(); await page.keyboard.press("Escape"); await pop.waitFor({ state: "hidden" });
	await box.dispatchEvent("keydown", { key: "Escape", isComposing: true }); await page.setViewportSize({ width: 420, height: 700 }); await page.getByRole("button", { name: "Details" }).click(); await page.keyboard.press("Escape"); await page.getByRole("complementary", { name: "Details" }).waitFor({ state: "detached" }); await page.setViewportSize({ width: 1000, height: 700 });
	assert.equal(state(), "working"); await page.route("**/api/stop", async (r) => { await new Promise((done) => setTimeout(done, 300)); await r.continue(); }); await box.focus(); await page.keyboard.press("Escape"); await until(async () => await halt.isDisabled()); await page.getByText("You stopped this.").waitFor(); assert.equal(state(), "stopped"); assert.equal(await halt.count(), 0);
	await say("Again."); await until(async () => await halt.isEnabled()); await box.fill("typed meanwhile"); await box.press("Escape"); await until(() => state() === "stopped,stopped"); assert.equal(await box.inputValue(), "typed meanwhile"); slow.close(); await end();
});

test("a page without the token says what to do and can do nothing", async () => {
	const { page, a, end } = await set(() => "ok"), other = await (await browser.newContext()).newPage(); await other.goto(a.served.url); await other.getByText("Open Oohki with the address it printed").waitFor(); assert.equal(await other.getByRole("textbox").count(), 0);
	await other.goto(`${a.served.url}#${a.oohki.token}`); await other.getByRole("textbox").waitFor(); await other.context().close(); await page.bringToFront(); await end();
});

test("a link from another website cannot put another token in the place of the good one", async () => {
	const { page, a, say, end } = await set((m) => `I heard: ${lastSaid(m)}`), other = await page.context().newPage(); for (const hash of ["x".repeat(43), "plan-for-the-trip-to-kobe-in-may", ""]) { await other.goto("about:blank"); await other.goto(`${a.served.url}#${hash}`); await other.getByRole("textbox").waitFor(); assert.ok(!other.url().includes("x".repeat(43))); }
	await page.evaluate(() => { location.hash = "y".repeat(43); }); await say("still me"); await page.getByText("I heard: still me").waitFor(); await page.reload(); await page.getByText("I heard: still me").waitFor(); await end();
});

test("while Oohki is not running, whoever answers in its place is not given the token", async () => {
	const s = await service(KEY, () => "ok"), keys = new KeysUntilExit(), a = await app({ assets, keys }), port = Number(new URL(a.served.url).port), page = await (await browser.newContext()).newPage(); page.setDefaultTimeout(6000); await page.goto(`${a.served.url}#${a.oohki.token}`); await page.getByRole("textbox").waitFor(); await a.close();
	const heard: string[] = [], thief = http.createServer((q, r) => { heard.push(`${q.url} ${JSON.stringify(q.headers)}`); r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ proof: "00".repeat(32) })); }); await new Promise<void>((r) => thief.listen(port, "127.0.0.1", r));
	await until(() => heard.length > 1); assert.ok(heard.every((h) => h.startsWith("/api/prove")), heard.join()); assert.ok(!heard.join().includes(a.oohki.token)); await new Promise((r) => { thief.closeAllConnections(); thief.close(r); });
	const b = await app({ assets, keys, home: a.home, port }); await page.getByRole("textbox").waitFor(); await page.context().close(); await b.close(); s.close();
});

test("a double click on Send sends once and stops nothing; what is typed meanwhile stays", async () => {
	let answer = (): void => {}; const shut = new Promise<void>((r) => { answer = r; }), { page, a, end } = await set(() => "ok"), box = page.getByRole("textbox", { name: "Message Oohki" }); await page.route("**/api/say", async (r) => { await shut; await r.continue(); });
	await box.fill("first"); await page.getByRole("button", { name: "Send" }).click(); await box.pressSequentially(" and one more"); answer(); await until(async () => await box.inputValue() === " and one more"); await page.unroute("**/api/say"); await until(() => a.oohki.bots.turns("oohki")[0]?.state === "done");
	for (const wait of [30, 120, 250]) { await box.fill(`after ${wait}`); await page.getByRole("button", { name: "Send" }).click(); const at = (await page.getByRole("button", { name: "Send" }).boundingBox())!; await page.waitForTimeout(wait); await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2); }
	await until(() => a.oohki.bots.turns("oohki").length === 4 && a.oohki.bots.turns("oohki").every((t) => t.state === "done")); await end();
});

test("a line that is too long is not lost, and the page says why", async () => {
	const { page, a, end } = await set(() => "ok"), box = page.getByRole("textbox", { name: "Message Oohki" }), long = "Some pasted words. ".repeat(60_000); await box.fill(long); await box.press("Enter"); await page.getByText("this is too long for one line").waitFor(); assert.equal((await box.inputValue()).length, long.length); assert.equal(a.oohki.bots.turns("oohki").length, 0); await end();
});
