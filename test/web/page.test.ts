// The conversation in a real browser.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { KeysUntilExit } from "../../src/app/keys.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, lastIsResult, lastSaid, service } from "../app/page.ts";
import { choose, assets, browser, KEY, set, talksSlowly } from "./browser.ts";

test("from nothing to an answer: the line waits, a wrong key is refused, the right one lets it go on", async () => {
	const { page, a, s, say, end } = await set((m) => `I heard: ${lastSaid(m)}`, { connect: false });
	assert.ok(!page.url().includes(a.oohki.token), "the token is out of the address"); await say("Good morning"); await page.getByText("Your line is kept").waitFor();
	await page.locator(".card").getByRole("button", { name: "Choose a model" }).click(); const dialog = page.getByRole("dialog"); assert.equal(await dialog.getByRole("combobox", { name: "Provider" }).innerText(), "Choose\u2026", "none is chosen for the person");
	await choose(dialog, "Provider", "Another service that speaks OpenAI's API"); await dialog.getByLabel("Address").fill(s.at); const key = dialog.getByLabel("Key, if it wants one"); assert.equal(await key.getAttribute("type"), "password");
	await key.fill("sk-wrong-00000"); await key.press("Enter"); await dialog.getByText("This key was refused.").waitFor(); await key.fill(KEY); await key.press("Enter");
	await choose(dialog, "Model", "small"); await page.getByText("I heard: Good morning").waitFor(); await until(async () => await key.inputValue() === ""); await dialog.getByRole("button", { name: "Done" }).click(); assert.equal(await dialog.count(), 0);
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
	await say("hi"); await page.locator(".t").getByText("the end").waitFor(); assert.equal(await page.title(), "Oohki"); assert.equal(await page.locator(".t").locator("script, img, iframe, button, form, input, [style]").count(), 0);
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

test("the end stays in view while it grows; earlier lines load above without a jump; nothing is wider than a phone", async () => {
	const { page, a, say, end } = await set((m) => `${lastSaid(m)}: ${"word ".repeat(120)}${"x".repeat(300)}`); for (let i = 1; i <= 45; i++) a.oohki.bots.say("oohki", `line ${i}`); await a.oohki.bots.quiet(); await page.reload(); await page.getByText("line 45", { exact: true }).waitFor();
	const gap = () => page.locator(".thread").evaluate((v) => v.scrollHeight - v.scrollTop - v.clientHeight); await say("the last"); await until(() => a.oohki.bots.turns("oohki").at(-1)!.state === "done"); await until(async () => Math.abs(await gap()) < 3);
	// It ends narrower than it began: what was measured before the window changed no longer holds.
	for (const width of [1200, 360]) { await page.setViewportSize({ width, height: 640 }); await page.waitForTimeout(150); assert.ok(Math.abs(await gap()) < 3, `still at the end when the window is ${width} wide`); }
	assert.equal(await page.getByText("line 2", { exact: true }).count(), 0); const first = page.getByText("line 7", { exact: true }); await page.locator(".thread").evaluate((v) => { v.scrollTop = 0; }); const at = (await first.boundingBox())!.y;
	await page.getByRole("button", { name: "Show earlier" }).click(); await page.getByText("line 2", { exact: true }).waitFor({ state: "attached" }); const moved = Math.round((await first.boundingBox())!.y - at); assert.ok(Math.abs(moved) < 60, `moved ${moved} px`);
	assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".oo, .me")].every((e) => e.getBoundingClientRect().right <= innerWidth))); await end();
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

test("Undo is offered only where it does something: at the newest of two changes, then at the one before", async () => {
	const { page, a, say, end } = await set((m) => lastIsResult(m) ? "It is noted." : { tool: "remember", input: { quote: lastSaid(m), ...(lastSaid(m) === "Make it 9000." ? { replaces: 1 } : {}) } }), undo = page.getByRole("button", { name: "Undo" });
	await say("Budget is 8000."); await undo.waitFor(); await say("Make it 9000."); await until(async () => await page.getByText("It is noted.").count() === 2 && await undo.count() === 1); await undo.click(); await page.getByText("Undone").waitFor(); await until(async () => await undo.count() === 1); assert.deepEqual(a.oohki.bots.facts("oohki").map((f) => f.quote), ["Budget is 8000."]);
	await undo.click(); await until(async () => await page.getByText("Undone").count() === 2 && await undo.count() === 0); assert.deepEqual(a.oohki.bots.facts("oohki"), []); await end();
});

test("a card shows what a text would hide: marks that turn the reading order, and lines far below", async () => {
	const person = fs.realpathSync(newHome()), dir = path.join(person, "Bills"); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, "a.txt"), "old"); let n = 0;
	const calls = [{ tool: "read_file", input: { path: dir } }, { tool: "read_file", input: { path: `${dir}/a.txt` } }, { tool: "write_file", input: { path: `${dir}/a.txt`, content: `echo "\u202emoc.elpmaxe\u202c" \u0007${"\n".repeat(90)}the end` } }];
	const { page, say, end } = await set(() => calls[n++] ?? "ok", { app: { person } }), card = page.locator(".card"); await say("hello"); await card.getByRole("button", { name: "Yes", exact: true }).click(); await card.getByText("Oohki wants to replace ~/Bills/a.txt").waitFor();
	const said = await card.innerText(); assert.ok(said.includes("\\u202emoc.elpmaxe\\u202c"), said.slice(0, 200)); assert.ok(said.includes("\\u0007")); assert.ok(await card.locator("pre").evaluate((e) => e.scrollHeight <= e.clientHeight + 1) || await card.getByText("91 lines").count() === 1, "it says that there is more than one sees");
	await card.getByRole("button", { name: "No", exact: true }).click(); await page.getByText("ok", { exact: true }).waitFor(); await end();
});

test("a card says in plain words what would happen; what was opened can be closed; its files are one click away", async () => {
	const person = fs.realpathSync(newHome()), dir = path.join(person, "Bills"), shown: string[] = []; fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, "a.txt"), "12 euro");
	const calls = [{ tool: "read_file", input: { path: `${dir}/a.txt` } }, { tool: "edit_file", input: { path: `${dir}/a.txt`, edits: [{ oldText: "12 euro", newText: "13 euro" }] } }, { tool: "write_file", input: { path: `${dir}/sum.txt`, content: "13 in all" } }, ...(process.platform === "darwin" ? [{ tool: "run", input: { command: "rm a.txt", changes: [dir], network: true, why: "it is a copy" } }] : [])]; let n = 0;
	const { page, a, say, end } = await set(() => calls[n++] ?? "All done.", { app: { person, reveal: (p) => { shown.push(p); } } }), card = page.locator(".card"), answer = (name: string) => card.getByRole("button", { name, exact: true }).click(); await say("Add up my bills");
	await card.getByText("Oohki wants to look into ~/Bills").waitFor(); assert.match(await card.innerText(), /~\/Bills\/a\.txt/, "what it begins with"); assert.match(await card.innerText(), /until you close it/); await answer("Yes");
	await card.getByText("Oohki wants to change ~/Bills/a.txt").waitFor(); assert.match(await card.innerText(), /12 euro[^]*13 euro/); await answer("Yes"); await card.getByText("Oohki wants to write ~/Bills/sum.txt").waitFor(); assert.match(await card.innerText(), /13 in all/); await answer("No");
	if (process.platform === "darwin") { await card.getByText("Oohki wants to run a command").waitFor(); const said = await card.innerText(); assert.match(said, /delete what is in ~\/Bills/); assert.match(said, /internet/); assert.match(said, /it is a copy/); assert.match(said, /rm a\.txt/); await answer("No"); }
	const thread = page.locator(".thread"); await thread.getByText("All done.").waitFor(); await thread.getByText("Changed ~/Bills/a.txt").waitFor(); assert.doesNotMatch(await thread.innerText(), /a\.txt[^]*a\.txt|sum\.txt|You said no/, "only what has come of it"); assert.equal(fs.readFileSync(path.join(dir, "a.txt"), "utf8"), "13 euro");
	await page.getByRole("button", { name: "Details" }).click(); await page.getByText("Read ~/Bills/a.txt").waitFor(); await page.getByText("Did not write ~/Bills/sum.txt. You said no").waitFor(); await page.getByRole("tab", { name: "What it may do" }).click(); await page.getByRole("button", { name: "Close ~/Bills" }).click(); await until(() => !a.oohki.bots.opened("oohki").length); await page.getByRole("tab", { name: "What it does" }).click(); await page.getByRole("button", { name: /Open its folder/ }).click(); await until(() => shown.length); assert.deepEqual(shown, [a.oohki.bots.filesOf("oohki")]); await end();
});

test("while it works the conversation shows only that it does; what it is at stands beside its name, and the way there is kept beside it", async () => {
	const person = fs.realpathSync(newHome()), dir = path.join(person, "Offers"); fs.mkdirSync(dir); for (const f of ["north", "mill"]) fs.writeFileSync(path.join(dir, `${f}.txt`), f);
	const slow = talksSlowly([
		{ says: "I'll read **both** offers first.", calls: [["read_file", { path: `${dir}/north.txt` }], ["read_file", { path: `${dir}/mill.txt` }]] }, { calls: [["read_file", { path: `${dir}/none.txt` }]] },
		{ says: "The mill is cheaper: 9,100 euro, and it is done in five weeks. That is before April, as you wanted it. The other one takes eight weeks, and costs a little more than that.", calls: [["remember", { quote: "Compare my two offers." }]] }, { says: "Good luck with it." },
	]), { page, a, end } = await set(() => "", { connect: false, app: { person } }), at = await slow.listen(), thread = page.locator(".thread"), panel = page.getByRole("complementary", { name: "About Oohki" }), beside = panel.locator(".stat"), pill = page.locator(".pill .stat"); await a.ask("connect", { source: "other", address: at, model: "small" } as never); await page.setViewportSize({ width: 1300, height: 800 });
	const box = page.getByRole("textbox", { name: "Message Oohki" }); await box.fill("Compare my two offers."); await box.press("Enter"); await beside.getByText("Thinking").waitFor(); assert.equal((await thread.innerText()).trim().split("\n").at(-1), "Compare my two offers."); await thread.getByRole("img", { name: "Working" }).waitFor(); slow.next();
	await beside.getByText("Wants to look into ~/Offers").waitFor(); await panel.getByText("Will read ~/Offers/mill.txt").waitFor(); assert.doesNotMatch(await thread.innerText(), /Reading|mill|both/, "it does not say that it reads what it may not yet"); await page.getByRole("button", { name: "Yes", exact: true }).click();
	await beside.getByText("I'll read both offers first", { exact: true }).waitFor(); assert.doesNotMatch(await thread.innerText(), /both|north/); await panel.getByText("Read ~/Offers/mill.txt").waitFor(); assert.equal(await pill.innerText(), "Working"); await page.getByRole("button", { name: "Details" }).click(); await pill.getByText("I'll read both offers first", { exact: true }).waitFor();
	await page.setViewportSize({ width: 400, height: 800 }); await until(() => page.locator(".pill b").evaluate((name) => name.scrollWidth <= name.clientWidth)); // It is whole, as soon as the lists beside it have made room.
	await page.locator(".pill").getByText(/^I'll read both/).waitFor(); await page.setViewportSize({ width: 1300, height: 800 }); await page.getByRole("button", { name: "Details" }).click(); slow.next();
	await beside.getByText("Reading none.txt").waitFor(); slow.next(); await thread.getByText(/^The mill is cheaper/).waitFor(); await thread.getByText("Compare my two offers.").nth(1).waitFor(); slow.next(); await thread.getByText("Good luck with it.").waitFor(); await beside.getByText("Ready").waitFor();
	const said = await thread.innerText(); assert.match(said, /The mill is cheaper[^]*Kept[^]*Good luck/, "an answer that came before the last step is not lost"); assert.doesNotMatch(said, /both|none\.txt/); assert.match(await panel.innerText(), /I'll read both offers first\.[^]*Read ~\/Offers\/north\.txt[^]*Tried to read ~\/Offers\/none\.txt\. Did not work/); slow.close(); await end();
});

test("the steps of an earlier line are seen when it is chosen; a line without a model is not one that failed", async () => {
	let n = 0; const { page, a, s, say, end } = await set((m) => lastIsResult(m) ? `done ${n}` : { tool: "recall", input: { query: `word ${++n}` } }, { connect: false }), panel = page.getByRole("complementary", { name: "About Oohki" }); await page.setViewportSize({ width: 1300, height: 800 });
	await say("one"); await panel.getByText("Waits for a model").waitFor(); assert.equal(await panel.getByText("Did not work").count(), 0); await a.ask("connect", { source: "other", address: s.at, key: KEY, model: "small" }); await page.getByText("done 1").waitFor(); await say("two"); await page.getByText("done 2").waitFor();
	await panel.getByText("Looked back for “word 2”").waitFor(); assert.equal(await panel.getByText("Looked back for “word 1”").count(), 0); const one = panel.getByRole("button", { name: /^one/ }); await one.click(); await panel.getByText("Looked back for “word 1”").waitFor(); assert.equal(await panel.getByText("Looked back for “word 2”").count(), 0); await one.click(); assert.equal(await panel.getByText(/^Looked back/).count(), 0); await end();
});

test("what is written has the whole line once it is long, and what one can do goes below it", async () => {
	const { page, end } = await set(() => "ok"), box = page.getByRole("textbox", { name: "Message Oohki" }), at = () => page.evaluate(() => ["form.box textarea", "form.box .send:not(.stop)", "form.box"].map((x) => document.querySelector(x)!.getBoundingClientRect().toJSON() as DOMRect) as [DOMRect, DOMRect, DOMRect]); await page.setViewportSize({ width: 1300, height: 800 });
	await box.fill("Good morning"); let [t, s, f] = await at(); // All in one go: the page may still be on its way to its new width.
	assert.ok(f.height < 56 && s.x > t.x + t.width - 1, "one line, and what one can do beside it");
	await box.fill("\u4e2d\u56fd ".repeat(40)); [t, s, f] = await at(); assert.ok(t.width > f.width - 34, `${t.width} px of ${f.width}`); assert.ok(s.y >= t.y + t.height, "below it"); assert.ok(s.x + s.width > f.x + f.width - 16, "at the right");
	await box.fill("line\n".repeat(40)); assert.ok((await at())[0].height <= 220); await box.fill("Good morning"); assert.ok((await at())[2].height < 56); await end();
});

test("the list goes away whole; its button stays where it is, and gets a dot when there is something new", async () => {
	const { page, a, end } = await set(() => "ok"); await page.setViewportSize({ width: 1300, height: 800 }); const { id } = await a.ask("hire", { name: "Ledger", does: "", colour: "green" }), list = page.getByRole("complementary", { name: "Bots" }), hide = page.getByRole("button", { name: "Hide the list" }), show = page.getByRole("button", { name: /^Show the list/ });
	const at = await hide.boundingBox(); await hide.click(); await list.waitFor({ state: "detached" }); assert.deepEqual(await show.boundingBox(), at); assert.equal((await page.locator("main").boundingBox())!.x, 0); assert.equal(await show.locator(".dot").count(), 0);
	await a.ask("say", { bot: id, text: "Good morning" }); await page.getByRole("button", { name: "Show the list: something is new" }).waitFor(); assert.ok(await show.locator(".dot.green").isVisible());
	await page.reload(); await show.locator(".dot").waitFor(); assert.equal(await list.count(), 0, "it stays away"); await show.click(); await list.getByRole("button", { name: /^Ledger/ }).click(); await hide.click(); await page.getByRole("textbox", { name: "Message Ledger" }).waitFor(); assert.equal(await show.locator(".dot").count(), 0); await end();
});

test("the chief has a star and a dot for what is new, each in a place of its own", async () => {
	const { page, a, end } = await set(() => "ok"); await page.setViewportSize({ width: 1300, height: 800 }); await a.ask("hire", { name: "Ledger", does: "", colour: "green" }); await page.getByRole("button", { name: /^Ledger/ }).first().click(); await page.getByRole("textbox", { name: "Message Ledger" }).waitFor();
	await a.ask("say", { text: "Good morning" }); const chief = page.locator(".side .chief"); await chief.locator(".dot").waitFor();
	const [star, dot, all] = await chief.evaluate((e) => [e.querySelector(".icon")!, e.querySelector(".dot")!, e].map((x) => x.getBoundingClientRect().toJSON() as DOMRect) as [DOMRect, DOMRect, DOMRect]); assert.ok(star.right <= dot.left || dot.right <= star.left || star.bottom <= dot.top || dot.bottom <= star.top, JSON.stringify({ star, dot })); assert.ok(star.left >= all.left && dot.right <= all.right, JSON.stringify({ star, dot, all })); await end();
});

test("a list to choose from works with the keys, and only it closes with Escape", async () => {
	const { page, a, end } = await set(() => "ok"); await page.getByRole("button", { name: "Settings" }).click(); const it = page.getByRole("dialog", { name: "Settings" }), which = it.getByRole("combobox", { name: "Model" }), focused = () => page.evaluate(() => document.activeElement!.getAttribute("role") === "option" && document.activeElement!.textContent); await it.getByRole("button", { name: "Models" }).click();
	await which.focus(); await page.keyboard.press("ArrowDown"); await it.getByRole("option", { name: "small", selected: true }).waitFor(); await until(async () => await focused() === "small"); await page.keyboard.press("Escape"); await it.getByRole("option").first().waitFor({ state: "detached" }); assert.ok(await it.isVisible()); assert.ok(await which.evaluate((e) => e === document.activeElement));
	await page.keyboard.press("ArrowDown"); await until(async () => await focused() === "small"); await page.keyboard.press("l"); assert.equal(await focused(), "large"); await page.keyboard.press("Home"); assert.equal(await focused(), "small"); await page.keyboard.press("End"); await page.keyboard.press("Enter"); await until(() => a.oohki.model?.model === "large"); await which.getByText("large").waitFor(); await page.keyboard.press("Escape"); await it.waitFor({ state: "detached" }); await end();
});

test("many steps that went well are one line; one that did not is never hidden in it", async () => {
	const person = fs.realpathSync(newHome()), dir = path.join(person, "Bills"); fs.mkdirSync(dir); for (const f of ["a", "b", "c"]) fs.writeFileSync(path.join(dir, `${f}.txt`), f);
	const read = (f: string) => ({ tool: "read_file", input: { path: `${dir}/${f}.txt` } }), calls = [{ tool: "read_file", input: { path: dir } }, read("a"), read("b"), read("b"), read("c"), read("gone"), read("a"), read("c")]; let n = 0;
	const { page, say, end } = await set(() => calls[n++] ?? "All read.", { app: { person } }); await say("Read my bills"); await page.getByRole("button", { name: "Yes", exact: true }).click(); await page.getByText("All read.").waitFor(); assert.equal(await page.locator(".thread .step").count(), 0, "the way there is not in the conversation"); await page.getByRole("button", { name: "Details" }).click();
	const one = page.getByText("Read 3 files", { exact: true }); assert.equal(await one.count(), 1); await page.getByText("Tried to read ~/Bills/gone.txt. Did not work").waitFor(); assert.equal(await page.getByText("Read ~/Bills/b.txt").first().isVisible(), false);
	await one.click(); assert.equal(await page.getByText("Read ~/Bills/b.txt").first().isVisible(), true); await end();
});

test("the figure stands at the first line of a long answer, not at its foot nor beside a step told above it; in the team chat at the name", async () => {
	const { page, a, say, end } = await set((m) => lastIsResult(m) ? "Much was done.\n\n".repeat(60) : lastSaid(m).startsWith("short") ? "Yes." : { tool: "write_file", input: { path: "a.txt", content: "x" } }), line = (what: string): Promise<[below: number, before: number]> => page.evaluate((w) => { const [f, t] = [".oo > oohki-avatar", w].map((x) => [...document.querySelectorAll(x)].at(-1)!.getBoundingClientRect()) as [DOMRect, DOMRect]; return [f.y + f.height / 2 - t.y, t.x - f.right]; }, what);
	await say("go"); await page.locator(".stack > .t").waitFor(); await page.locator(".stack .step").waitFor(); const [at, before] = await line(".stack > .t"); assert.ok(at > 12 && at < 32, `${at} px below the top of the answer`); assert.ok(before >= 0, "beside it, not over it");
	await a.ask("hire", { name: "Reader", does: "", colour: "blue" }); await a.ask("post", { text: "short, please" }); await page.getByRole("button", { name: /Team chat/ }).first().click(); await page.locator(".by").waitFor(); const [by] = await line(".by"); assert.ok(by > 2 && by < 18, `${by} px below the top of the name`); await end();
});

test("one yes to any site ends the cards for sites, and only those; it is seen where it may what, and the settings take it back", async () => {
	const calls = [{ tool: "read_page", input: { url: "http://ferry.example/a", why: "x" } }, { tool: "read_page", input: { url: "http://train.example/b", why: "x" } }, { tool: "schedule", input: { title: "Look", task: "Look.", time: "09:00" } }]; let n = 0;
	const { page, a, say, end } = await set(() => calls[n++] ?? "There.", { shut: true, app: { hosts: { "ferry.example": "127.0.0.1:9", "train.example": "127.0.0.1:9" } } }), card = page.locator(".card"), any = page.getByRole("button", { name: "Yes, to any site" }); await page.setViewportSize({ width: 1300, height: 800 }); await say("Go on.");
	await card.getByText(/for all your Bots, until you change it in Settings/).waitFor(); await any.click(); await card.getByText("Oohki wants to do this on a schedule").waitFor(); assert.equal(await any.count(), 0); await page.getByRole("tab", { name: "What it may do" }).click(); await page.getByText("Any public website", { exact: true }).waitFor(); await card.getByRole("button", { name: "Yes", exact: true }).click(); await page.locator(".thread").getByText("There.").waitFor();
	await page.getByRole("button", { name: "Settings" }).click(); const it = page.getByRole("switch", { name: "Any website without asking" }); assert.equal(await it.getAttribute("aria-checked"), "true"); await it.click(); await until(() => !a.oohki.web); await page.getByRole("button", { name: "Back to Oohki" }).click(); await page.getByText("Any public site.").waitFor({ state: "detached" }); await end();
});

test("whoever scrolls up a little while it writes stays there, and is not thrown to the end by what others bring; what they say themselves is in view", async () => {
	const model = http.createServer(async (req, res) => {
		for await (const _ of req); if (req.url!.endsWith("/models")) { res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [{ id: "small" }] })); return; }
		const send = (delta: object, finish: string | null = null) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: "small", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`); res.writeHead(200, { "content-type": "text/event-stream" }); send({ role: "assistant" });
		for (let i = 0; i < 2_000 && !res.destroyed; i++) { send({ content: `- word ${i}\n` }); if (i > 60) await new Promise((r) => setTimeout(r, 20)); } send({}, "stop"); res.end("data: [DONE]\n\n");
	}); await new Promise<void>((r) => model.listen(0, "127.0.0.1", r));
	const { page, a, say, end } = await set(() => "ok", { connect: false }); await a.ask("connect", { source: "other", address: `http://127.0.0.1:${(model.address() as { port: number }).port}/v1`, key: KEY, model: "small" }); await say("Write."); await page.getByText("word 70", { exact: true }).waitFor();
	const thread = page.locator(".thread"), at = () => thread.evaluate((v) => ({ top: v.scrollTop, left: v.scrollHeight - v.scrollTop - v.clientHeight })); assert.ok((await at()).left < 3, "at the end while it grows"); await page.mouse.move(500, 300);
	await page.mouse.wheel(0, -9); await page.waitForTimeout(60); const { top } = await at(); await page.waitForTimeout(400); const later = await at(); assert.ok(Math.abs(later.top - top) < 2, `stays at ${top}, not ${later.top}`); assert.ok(later.left > 40, `and it goes on below: ${later.left}`);
	a.oohki.bots.tell("oohki", "work 9", "Something has ended."); await until(async () => (await page.locator(".thread .when, .thread [id^=line-]").count()) > 0); await page.waitForTimeout(200); assert.ok(Math.abs((await at()).top - top) < 2, "what is told to the Bot moves nothing");
	await page.mouse.wheel(0, 90_000); await until(async () => (await at()).left < 3); await page.waitForTimeout(300); assert.ok((await at()).left < 3, "back at the end it follows again"); await page.mouse.wheel(0, -300); await page.waitForTimeout(80); await say("And this."); await until(async () => (await at()).left < 3); model.closeAllConnections(); model.close(); await end();
});

test("reading the web: a card for an address it made up, the page's name in the step, and the site can be closed", async () => {
	const site = http.createServer((_, res) => { res.setHeader("content-type", "text/html"); res.end("<title>Ferries</title><p>The ferry leaves at 06:40."); }); await new Promise<void>((r) => site.listen(0, "127.0.0.1", r)); const hosts = { "ferry.example": `127.0.0.1:${(site.address() as { port: number }).port}` };
	const call = (q: string) => ({ tool: "read_page", input: { url: `http://ferry.example/times?from=${q}`, why: "to see when it leaves" } }), calls = [call("a"), call("b"), { tool: "read_page", input: { url: "http://localhost/" } }]; let n = 0;
	const { page, a, say, end } = await set(() => calls[n++] ?? "At 06:40.", { shut: true, app: { hosts } }), card = page.locator(".card"), thread = page.locator(".thread"), panel = page.getByRole("complementary", { name: "About Oohki" }); await page.setViewportSize({ width: 1300, height: 800 }); await say("When does the ferry leave?");
	await card.getByText("Oohki wants to read ferry.example").waitFor(); await panel.getByRole("tab", { name: "What it may do" }).click(); await panel.locator(".inside").getByText("Wants to read ferry.example", { exact: true }).waitFor(); const said = await card.innerText(); assert.match(said, /http:\/\/ferry\.example\/times\?from=a/); assert.match(said, /to see when it leaves/); assert.match(said, /made up/); assert.match(said, /until you close it/); await card.getByRole("button", { name: "Yes", exact: true }).click();
	await thread.getByText("At 06:40.", { exact: true }).waitFor(); await panel.getByRole("tab", { name: "What it does" }).click(); await panel.getByText("Read ferry.example/times?from=b").waitFor(); await panel.getByText("Tried to read localhost/. Did not work").waitFor(); await panel.getByRole("tab", { name: "What it may do" }).click();
	await panel.getByText("May read any page there").waitFor(); await panel.getByRole("button", { name: "Close ferry.example" }).click(); await until(async () => await panel.getByText("May read any page there").count() === 0); assert.deepEqual(a.oohki.bots.sites("oohki"), []);
	n = 0; calls.splice(0, 9, call("c"), call("d"), call("e")); await say("And later?"); await card.getByRole("button", { name: "Yes", exact: true }).click(); await panel.getByRole("tab", { name: "What it does" }).click(); await panel.getByText("Read 3 web pages").waitFor(); site.close(); await end();
});
