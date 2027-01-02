// The connections themselves: no trouble to anybody when a service is slow, gone or talks nonsense, and signed in to in the
// person's own browser.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { KeysUntilExit, type Keys } from "../../src/app/keys.ts";
import { mayAsk, measured } from "../../src/app/link.ts";
import { Services } from "../../src/app/services.ts";
import { newHome, until } from "../bot/scripted.ts";
import { begin, crew, give, plan } from "../bot/team.ts";
import { command, mcp } from "./mcp.ts";

process.env["SHELL"] = "/bin/sh";
const lines = (file: string): any[] => fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
const isThere = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** What a test that failed has left open would hold the file until its time is up. */
const left: Services[] = [], serves = async (...how: Parameters<typeof mcp>): ReturnType<typeof mcp> => { const s = await mcp(...how); closes.push(s.close); return s; }, closes: (() => void)[] = [];
after(async () => { for (const c of closes) c(); await Promise.all(left.map((s) => s.close())); });
/** The services alone, with little patience. */
function alone({ keys = new KeysUntilExit(), agreed = () => true, ...patience }: { keys?: Keys; agreed?: () => boolean; connect?: number; wait?: number; call?: number; again?: number; idle?: number } = {}) {
	const folder = newHome(); let kept: unknown[] = []; const all = new Services({ keys, kept: [], keep: (now) => { kept = [...now]; }, changed: () => {}, agreed, filesOf: () => folder, leads: () => true, patience }); left.push(all);
	const call = async (tool: "see_service" | "use_service", input: object, signal?: AbortSignal): Promise<{ text: string; failed: boolean; asked: boolean }> => { const t = all.tools("nest").find((x) => x.tool.name === tool)!, asked = await t.asks!(input as never, "s", "c"), r = await t.tool.execute(input as never, { sessionId: "s", executionId: "e", callId: "c", ...(signal ? { signal } : {}) } as never); return { text: String(r.content), failed: r.isError, asked }; };
	return { all, folder, kept: () => kept, call, use: (tool: string, input: object = {}, signal?: AbortSignal) => call("use_service", { service: "Issues", tool, input }, signal) };
}
const took = async <T>(what: Promise<T>): Promise<[T, number]> => { const began = Date.now(), r = await what; return [r, Date.now() - began]; };

test("a service is told who asks, and in which version", async () => {
	const folder = newHome(), o = alone(); await o.all.add({ name: "Issues", command: command(folder) });
	const { version } = JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string }; assert.deepEqual(lines(`${folder}/heard`).find((m) => m.method === "initialize").params.clientInfo, { name: "Oohki", version }); await o.all.close();
});

test("slow, gone or talking nonsense: a Bot is told soon, by address and by command, and asked again it is told at once", async () => {
	await Promise.all((["address", "command"] as const).map(async (by) => {
		const s = await serves(), folder = newHome(), o = alone({ connect: 2_000, wait: 700, call: 1_000, again: 60_000 }); await o.all.add({ name: "Issues", ...(by === "address" ? { address: s.at } : { command: `test -e ${folder}/mute && exec ${command(folder, { mute: true })}; test -e ${folder}/odd && exec ${command(folder, { odd: "shapeless" })}; exec ${command(folder)}` }) }); const id = o.all.page[0]!.id;
		const slept = await took(o.use("sleep")); assert.ok(slept[0].failed && slept[1] < 2_500, `${by}: ${slept[1]}`); assert.match(slept[0].text, /may still have happened/); assert.match((await o.use("find_issues", { query: "x" })).text, /2 issues/, "the others go on");
		const died = await o.use("die"); assert.ok(died.failed); assert.match(died.text, /ended|broke/); assert.match((await o.use("find_issues", { query: "y" })).text, /2 issues/, "and it is begun again");
		for (const how of ["mute", "odd"] as const) {
			if (by === "address") { s.how.mute = how === "mute"; if (how === "odd") s.how.odd = "page"; else delete s.how.odd; } else { fs.rmSync(`${folder}/mute`, { force: true }); fs.writeFileSync(`${folder}/${how}`, ""); }
			await o.all.turn(id, false); const turned = o.all.turn(id, true); const [r, ms] = await took(o.use("find_issues", { query: "x" })); assert.ok(r.failed && !r.asked && ms < 2_500, `${by} ${how}: ${ms} ${r.text}`); await turned; await until(() => o.all.page[0]!.state === "failed"); const [again, at] = await took(o.use("find_issues", { query: "x" })); assert.ok(again.failed && at < 50, `${by} ${how} again: ${at}`); assert.ok(o.all.page[0]!.problem);
		}
		await o.all.close(); s.close();
	}));
	const o = alone({ connect: 400, wait: 250 }); await assert.rejects(o.all.add({ name: "Nobody", address: "http://127.0.0.1:9/mcp" }), /Nothing answers/); await o.all.close();
});

test("an answer without an end and a list without a shape are given up; Oohki goes on meanwhile", async () => {
	const s = await serves({ odd: "endless" }), folder = newHome(), o = alone({ connect: 8_000 }); let longest = 0, last = Date.now(); const beat = setInterval(() => { longest = Math.max(longest, Date.now() - last); last = Date.now(); }, 10), before = process.memoryUsage().rss;
	await assert.rejects(o.all.add({ name: "Endless", address: s.at })); await assert.rejects(o.all.add({ name: "Endless", command: command(folder, { odd: "endless" }) })); clearInterval(beat); assert.ok(longest < 1_000, `held up for ${longest} ms`); assert.ok(process.memoryUsage().rss - before < 700e6); s.how.odd = "shapeless"; await assert.rejects(o.all.add({ name: "Shapeless", address: s.at })); await o.all.close(); s.close();
});

test("the person's stop ends the wait, and a session that the service forgot is begun anew", async () => {
	const s = await serves(), o = alone(); await o.all.add({ name: "Issues", address: s.at }); const stop = new AbortController(); setTimeout(() => stop.abort(), 100); const [r, ms] = await took(o.use("sleep", {}, stop.signal)); assert.ok(r.failed && ms < 1_000);
	assert.ok(await until(() => s.heard.some((h) => h.what === "notifications/cancelled")), "the service is told"); const began = s.heard.filter((h) => h.what === "initialize").length; s.forget(); assert.match((await o.use("create_issue", { title: "z" })).text, /Created: z/); assert.equal(s.heard.filter((h) => h.what === "initialize").length, began + 1); assert.equal(s.used.filter(([n]) => n === "create_issue").length, 1); await o.all.close(); s.close();
});

test("it runs only while it is wanted", async () => {
	const folder = newHome(), o = alone({ idle: 300 }); await o.all.add({ name: "Issues", command: command(folder) }); const [{ pid }] = lines(`${folder}/started`); assert.ok(isThere(pid)); await until(() => !isThere(pid)); assert.equal(o.all.page[0]!.state, "ready", "nothing is wrong with it"); assert.match((await o.use("find_issues", { query: "x" })).text, /2 issues/); assert.equal(lines(`${folder}/started`).length, 2); await o.all.close();
});

test("without the person's yes to this very call nothing is changed there", async () => {
	const s = await serves(), o = alone({ agreed: () => false }); await o.all.add({ name: "Issues", address: s.at }); const r = await o.use("create_issue", { title: "x" }); assert.ok(r.asked && r.failed); assert.match(r.text, /not asked/); assert.deepEqual(s.used, []); await o.all.close(); s.close();
});

test("in a goal with a time, a card that nobody answers for ten minutes is a no, and nothing was changed there", async () => {
	const s = await serves(), o = alone({ agreed: () => { throw new Error("nobody agreed"); } }); await o.all.add({ name: "Issues", address: s.at });
	const c = crew({ next: (_, step) => step ? "There it is." : { tool: "end_goal", input: { goal: "g1", checks: [{ met: true, how: "Looked." }, { met: true, how: "Looked." }] } }, tools: () => [...o.all.tools("builder")] }), work = plan([{ tool: "use_service", input: { service: "Issues", tool: "find_issues", input: { query: "x" } } }, { tool: "use_service", input: { service: "Issues", tool: "create_issue", input: { title: "x" } } }], "Without it.");
	c.bots.say("chief", plan([begin({ hours: 9 }), give("Builder", work)])); await c.yes(); const steps = () => c.bots.turns("builder")[0]?.steps ?? []; await until(() => steps()[1]?.card); assert.equal(steps()[0]!.state, "done", "to look is not asked about"); c.bots.look(); await new Promise((r) => setTimeout(r, 20)); c.clock.now += 11 * 60_000; c.bots.look();
	await c.bots.quiet(); assert.deepEqual([steps()[1]!.state, steps()[1]!.unanswered], ["refused", true]); assert.equal(c.bots.turns("builder")[0]!.reply, "Without it."); assert.deepEqual(s.used.map(([n]) => n), ["find_issues"]); await c.bots.close(); await o.all.close(); s.close();
});

// ---- signing in --------------------------------------------------------------

/** The person opens the address in their browser and says yes there. */
const saysYes = async (at: string): Promise<string> => (await fetch(at)).text();
test("a service that wants a sign-in gets one in the person's browser; it is renewed by itself, once, and they are told when it no longer can be", async () => {
	const s = await serves({ signs: true }), keys = new KeysUntilExit(), o = alone({ keys, again: 0 }), { id, signIn } = await o.all.add({ name: "Issues", address: s.at }), now = () => o.all.page[0]!; assert.equal(now().state, "sign"); assert.equal(signIn, now().signIn, "whoever added it can go there at once"); assert.match((await o.use("find_issues", { query: "x" })).text, /sign in.*settings/i);
	const at = new URL(now().signIn!); assert.equal(at.origin, s.origin); assert.equal(at.searchParams.get("code_challenge_method"), "S256"); const back = at.searchParams.get("redirect_uri")!; assert.match(back, /^http:\/\/127\.0\.0\.1:\d+\//);
	// Somebody else's answer is not the one that is waited for.
	assert.equal((await fetch(`${back}?code=stolen&state=guessed`)).status, 400); assert.equal(now().state, "sign"); assert.match(await saysYes(at.href), /signed in/i); await until(() => now().state === "ready"); assert.equal(now().signIn, undefined); await assert.rejects(fetch(back), "nobody listens there any more");
	assert.match((await o.use("find_issues", { query: "x" })).text, /2 issues/); assert.doesNotMatch(JSON.stringify([o.kept(), now()]), /access-|refresh-/); const kept = await keys.get(`service ${id}`); assert.match(kept!, /refresh-/);
	s.signs.expire(); const both = await Promise.all(["a", "b", "c"].map((query) => o.use("find_issues", { query }))); assert.deepEqual(both.map((r) => r.failed), [false, false, false]); assert.deepEqual([s.signs.renewed, s.signs.twice], [1, 0]); assert.notEqual(await keys.get(`service ${id}`), kept, "the new one is kept");
	s.signs.expire(); s.signs.revoke(); const out = await o.use("find_issues", { query: "x" }); assert.ok(out.failed); assert.match(out.text, /sign in/i); assert.equal(now().state, "sign"); assert.equal(now().signIn, undefined, "the person begins it"); await o.all.signIn(id); await saysYes(now().signIn!); await until(() => now().state === "ready"); assert.match((await o.use("find_issues", { query: "x" })).text, /2 issues/); await o.all.close(); s.close();
});

test("a sign-in goes to the web or to where the service is, and a service on the web is not led to this computer, not in two steps either", async (t) => {
	const web = new URL("https://mail.example/mcp"), near = new URL("http://127.0.0.1:4000/mcp");
	assert.ok(mayAsk(web, new URL("https://login.example/authorize"))); for (const bad of ["http://login.example/", "http://127.0.0.1:8080/", "https://192.168.1.1/", "https://localhost/", "file:///etc/passwd", "javascript:alert(1)"]) assert.ok(!mayAsk(web, new URL(bad)), bad); assert.ok(mayAsk(near, new URL("http://127.0.0.1:4100/token")));
	const went: string[] = [], leads: Record<string, string> = { "https://mail.example/a": "/b", "https://mail.example/b": "https://login.example/c", "https://mail.example/bad": "http://127.0.0.1:8080/" };
	t.mock.method(globalThis, "fetch", async (to: URL, how: RequestInit) => { went.push(to.href); assert.equal(how.redirect, "manual"); const on = leads[to.href]; return new Response("there", on ? { status: 302, headers: { location: on } } : {}); });
	assert.equal(await (await measured(web)("https://mail.example/a")).text(), "there"); await assert.rejects(async () => measured(web)("https://mail.example/bad"), /does not go to/); assert.equal((await measured(web)("https://mail.example/a", { method: "POST" })).status, 302); assert.deepEqual(went, ["https://mail.example/a", "https://mail.example/b", "https://login.example/c", "https://mail.example/bad", "https://mail.example/a"]);
});
