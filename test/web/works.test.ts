// Handing work over in a real browser: what the person reads before a yes, while it runs, and when it has ended.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newHome, until } from "../bot/scripted.ts";
import { lastIsResult, lastSaid } from "../app/page.ts";
import { repository, stand, todo } from "../harness/stand.ts";
import { set } from "./browser.ts";

test("from the card to the end: what it means, what it is at, what it asks, and what came of it", async () => {
	const person = fs.realpathSync(newHome()), repo = repository(path.join(person, "shop"), { "a.txt": "one\n", ".claude/settings.json": "{}" }), s = stand(), go = path.join(person, "go"), shown: string[] = []; fs.writeFileSync(path.join(repo, "a.txt"), "changed");
	const task = todo({ write: "b.txt" }, { wait: go }, { run: "docker ps", loose: true }, { run: "docker pull", loose: true }, { run: "docker push", loose: true }, { net: "registry.npmjs.org" }, { says: "**It works** now." });
	const { page, a, say, end } = await set((m) => { const said = lastSaid(m); return lastIsResult(m) ? "It is on its way." : said === "Fix the login" ? { tool: "hand_over", input: { to: "claude", title: "The login", folder: repo, task } } : said.includes("From Oohki") ? "The login is fixed." : "I am here."; }, { shut: true, app: { person, harnesses: [s.harness], reveal: (f) => { shown.push(f); } } });
	fs.writeFileSync(path.join(a.home, "oohki/bots/oohki/opened.json"), JSON.stringify([repo])); const thread = page.locator(".thread"), card = page.locator(".card"), yes = card.getByRole("button", { name: "Yes", exact: true });
	let answer = (): void => {}; const shut = new Promise<void>((r) => { answer = r; }); await page.route("**/api/look", async (r) => { await shut; await r.continue(); }); await say("Fix the login"); await card.getByText("Oohki wants to hand this over").waitFor(); assert.equal(await yes.isDisabled(), true, "no yes before it says what to"); answer();
	await card.getByText("Oohki wants to hand this to Claude Code").waitFor(); const said = await card.innerText(); for (const x of [/on your own plan/, /The login/, /a copy of ~\/shop, on a new branch/, /One file has changes that you have not committed/, /its own settings for Claude Code/, /Please\./]) assert.match(said, x); await yes.click();
	const work = page.locator(".card.work"); await work.getByText("Claude Code · Changing b.txt").waitFor(); await say("Are you there?"); await thread.getByText("I am here.").waitFor(); await work.getByRole("button", { name: "Stop" }).waitFor(); fs.writeFileSync(go, "");
	await card.getByText("Claude Code wants to run a command").waitFor(); assert.match(await thread.innerText(), /For “The login”\. Outside its sandbox/); assert.match(await thread.innerText(), /docker ps/); await page.locator(".pill").getByText("Needs you").waitFor(); await card.getByRole("button", { name: "No", exact: true }).click();
	await card.getByText("docker pull").waitFor(); assert.match(await card.last().innerText(), /also in your browser, payments too/); assert.equal(await yes.count(), 0); await card.getByRole("button", { name: "Yes, until it is done" }).click();
	await card.getByText("Claude Code wants to reach registry.npmjs.org").waitFor(); await yes.click(); await thread.getByText("The login is fixed.").waitFor(); assert.deepEqual(s.text("ran").match(/docker \w+/g), ["docker pull", "docker push"]); assert.equal(s.text("net"), "true\n");
	const done = page.locator(".card.ended"); assert.match(await done.innerText(), /The login\s+Claude Code · Done/); assert.match(await done.innerText(), /One file changed on the branch oohki\/1-the-login, ~\/shop\. Nothing is committed\./); assert.equal(await thread.getByText("not from the person").count(), 0); await done.getByText("What it says, and its files").click();
	assert.equal(await done.locator("strong").innerText(), "It works"); await done.getByText("b.txt", { exact: true }).waitFor(); await done.getByText(/3 steps and 160 tokens, and 3,000 more from its cache/).waitFor(); await done.getByText(/&& claude --resume /).waitFor(); await done.getByRole("button", { name: "Show the folder" }).click(); await until(() => shown.length); assert.deepEqual(shown, [a.oohki.works.get(1)!.place]);
	await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".card")].every((e) => e.getBoundingClientRect().right <= innerWidth))); await page.reload(); await done.getByText("The login").waitFor(); await end();
});

test("Stop ends the work and not the conversation; what cannot be begun any more has no Yes", async () => {
	const person = fs.realpathSync(newHome()), notes = path.join(person, "notes"), s = stand(); fs.mkdirSync(notes);
	const { page, a, say, end } = await set((m) => { const said = lastSaid(m); return lastIsResult(m) ? "Well." : said.startsWith("in ") ? { tool: "hand_over", input: { to: "claude", title: said, folder: said.slice(3), task: todo({ wait: "/never" }) } } : "Well."; }, { app: { person, harnesses: [s.harness] } }), card = page.locator(".card"), yes = card.getByRole("button", { name: "Yes", exact: true });
	const opened = path.join(a.home, "oohki/bots/oohki/opened.json"); fs.writeFileSync(opened, JSON.stringify([notes])); await say("in ."); await card.getByText("in Oohki’s own folder and does not ask").waitFor(); await yes.click(); const work = page.locator(".card.work"); await work.getByRole("button", { name: "Stop" }).waitFor(); await until(() => s.calls().length); await work.getByRole("button", { name: "Stop" }).click();
	const done = page.locator(".card.ended"); await done.getByText("Claude Code · Stopped").waitFor(); assert.match(await done.innerText(), /No file changed/); await until(() => a.oohki.bots.turns("oohki").length === 2 && a.oohki.bots.turns("oohki")[1]!.state === "done");
	await say(`in ${notes}`); await card.getByText("in ~/notes itself and asks before it changes anything").waitFor(); fs.writeFileSync(opened, "[]"); await page.reload(); await card.getByText("this cannot be begun").waitFor(); assert.equal(await yes.count(), 0); await card.getByRole("button", { name: "No", exact: true }).click(); await page.getByRole("button", { name: "Details" }).click(); await page.getByText(/^Did not hand over “in .*notes”\. You said no$/).waitFor(); await end();
});

test("Codex asks for the internet alone, and the card says what that means", async () => {
	const s = stand({ by: "codex" }), { page, say, end } = await set((m) => lastSaid(m) === "Set it up" && !lastIsResult(m) ? { tool: "hand_over", input: { to: "codex", title: "Set it up", task: todo({ run: "npm ci", net: true }, { says: "Ready." }) } } : "Well.", { app: { harnesses: [s.harness] } }), card = page.locator(".card"), yes = card.getByRole("button", { name: "Yes", exact: true });
	await say("Set it up"); await card.getByText("Oohki wants to hand this to Codex").waitFor(); await yes.click(); await card.getByText("Codex wants to run a command").waitFor(); const said = await page.locator(".thread").innerText(); assert.match(said, /With the internet: whatever it can read could be sent there\./); assert.doesNotMatch(said, /Outside its sandbox/); assert.match(said, /npm ci/); await yes.click();
	const done = page.locator(".card.ended"); await done.getByText("Codex · Done").waitFor(); assert.equal(s.text("ran"), "npm ci\n"); await done.getByText("What it says, and its files").click(); await done.getByText(/&& codex resume /).waitFor(); await end();
});
