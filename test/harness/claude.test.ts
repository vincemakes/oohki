// Talking to Claude Code. A stand-in answers as the real one was seen to: no model, no sign-in, no keychain.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { claudeCode } from "../../src/harness/claude.ts";
import type { Ask, End, Ground, Heard, Job, Run } from "../../src/harness/harness.ts";
import { isThere } from "../../src/harness/process.ts";
import { newHome, until } from "../bot/scripted.ts";
import { stand, todo, type Stand } from "./stand.ts";

function begin(s: Stand, task: string, { ground = "copy", yes, ...more }: { ground?: Ground; yes?: (ask: Ask) => boolean } & Partial<Job> = {}): { run: Run; heard: Heard[]; end: Promise<End>; folder: string; asks: () => Ask[] } {
	const folder = more.folder ?? fs.realpathSync(newHome()), heard: Heard[] = []; let done = (_: End): void => {}; const end = new Promise<End>((r) => { done = r; });
	const run: Run = s.harness.start({ task, folder, ground, shut: [], fixed: [], env: {}, ...more }, (h) => { heard.push(h); if (h.type === "asks" && yes) queueMicrotask(() => run.answer(h.ask.id, yes(h.ask))); if (h.type === "end") done(h.end); });
	return { run, heard, end, folder, asks: () => heard.flatMap((h) => h.type === "asks" ? [h.ask] : []) };
}
/** Without what the program lays there for itself while it runs. */
const there = (folder: string): string[] => fs.readdirSync(folder).filter((n) => n !== ".claude");

test("it does the work, says what it is at, and its last word and what it used come back", async () => {
	const s = stand(), w = begin(s, todo({ write: "src/new.ts" }, { run: "npm test\nmore" }, { says: "All green." })), end = await w.end;
	assert.deepEqual(end, { how: "done", says: "All green.", used: { steps: 3, read: 120, kept: 3000, written: 40 } }); assert.equal(fs.readFileSync(path.join(w.folder, "src/new.ts"), "utf8"), "x"); assert.deepEqual(w.asks(), []);
	assert.deepEqual(w.heard.flatMap((h) => h.type === "doing" && h.doing.kind !== "think" ? [h.doing] : []), [{ kind: "change", what: "src/new.ts" }, { kind: "run", what: "npm test" }]); assert.equal(w.heard[0]!.type, "session", "how to go on is known before anything is done"); assert.equal(w.heard.at(-1)!.type, "end");
});

test("what it may not do by itself is asked, and nothing happens before a yes or after a no", async () => {
	const s = stand(), folder = fs.realpathSync(newHome()), w = begin(s, todo({ write: "b.txt", content: "new" }, { run: "rm x" }), { ground: "theirs", folder }); const ask = await until(() => w.asks()[0]);
	assert.deepEqual({ ...ask, id: "" }, { id: "", kind: "change", what: "b.txt", after: "new" }); await new Promise((r) => setTimeout(r, 100)); assert.deepEqual(there(folder), [], "written without a yes");
	w.run.answer("another", true); w.run.answer(ask.id, false); const next = await until(() => w.asks()[1]); assert.deepEqual(there(folder), [], "written after a no"); assert.equal(next.what, "rm x"); w.run.answer(next.id, true); w.run.answer(next.id, false); assert.equal((await w.end).how, "done"); assert.equal(s.text("ran"), "rm x\n");
	const other = begin(s, todo({ write: "/elsewhere/b.txt" }, { run: "docker ps", loose: true }, { net: "example.com" }, { tool: "mcp__mail__send" }, { tool: "AskUserQuestion" }), { yes: (a) => a.kind === "reach" }); await other.end;
	assert.deepEqual(other.asks().map((a) => [a.kind, a.what, a.loose]), [["change", "/elsewhere/b.txt", undefined], ["run", "docker ps", true], ["reach", "example.com", undefined], ["other", "mcp__mail__send", undefined]], "a question that yes does not answer is not put to the person"); assert.equal(s.text("net"), "true\n"); assert.equal(s.text("tool"), "false\nfalse\n");
});

test("its sandbox is on, on nobody's ground does another's setting decide, and Oohki's things are shut", async () => {
	const s = stand(), of = async (ground: Ground) => { await begin(s, todo({ says: "ok" }), { ground, shut: ["/h/.oohki/page-token"], fixed: ["/h/my [work]/.git/HEAD"] }).end; const { args } = s.calls().at(-1)!; return { settings: JSON.parse(args[args.indexOf("--settings") + 1]!), rest: args.slice(args.indexOf("--permission-mode")) }; };
	const [copy, own, theirs] = [await of("copy"), await of("own"), await of("theirs")]; for (const x of [copy, own, theirs]) { assert.equal(x.settings.sandbox.enabled, true); assert.equal(x.settings.sandbox.failIfUnavailable, true); assert.deepEqual(x.settings.sandbox.filesystem.denyWrite, ["/h/my [work]/.git/HEAD"]); assert.ok(x.settings.permissions.deny.includes("Read(//h/.oohki/page-token/**)")); assert.ok(x.settings.permissions.deny.includes("Edit(//h/my \\[work\\]/.git/HEAD)")); }
	assert.deepEqual(copy.rest, ["--permission-mode", "acceptEdits"]); assert.deepEqual(own.rest, ["--permission-mode", "acceptEdits", "--setting-sources", "user"], "a Bot could have put settings there"); assert.deepEqual(theirs.rest, ["--permission-mode", "manual", "--setting-sources", ""]); assert.equal(theirs.settings.sandbox.autoAllowBashIfSandboxed, false);
});

test("nothing of Oohki's and no sign-in reaches it", async () => {
	const secrets = { ANTHROPIC_API_KEY: "sk-ant-secret-0001", ANTHROPIC_AUTH_TOKEN: "secret-0002", CLAUDE_CODE_OAUTH_TOKEN: "secret-0003", OOHKI_HOME: "/secret-0004", OPENAI_API_KEY: "secret-0005", ANTHROPIC_BASE_URL: "https://secret-0006", CLAUDECODE: "1", NODE_OPTIONS: "--no-warnings", GIT_DIR: "/secret-0007" };
	const s = stand({ env: { ...secrets, HTTPS_PROXY: "http://127.0.0.1:7890" } }); await begin(s, todo({ says: "ok" })).end; const [{ env, args }] = s.calls() as [ReturnType<Stand["calls"]>[number]];
	assert.ok(!JSON.stringify({ env, args }).includes("secret-000")); for (const n of Object.keys(secrets)) assert.equal(env[n], undefined, n); assert.equal(env["HTTPS_PROXY"], "http://127.0.0.1:7890", "without it some cannot reach the service"); assert.equal(env["HOME"], s.home);
});

test("missing or signed out: a plain sentence, beforehand and when it turns out later", async () => {
	const empty = fs.realpathSync(newHome()), none = claudeCode({ env: { HOME: empty, PATH: "/usr/bin:/bin", SHELL: "/usr/bin/false" } }); assert.deepEqual(await none.trouble(), { code: "missing", message: "Claude Code is not installed on this computer, or Oohki cannot find it." });
	const s = stand(); assert.equal(await s.harness.trouble(), undefined); assert.equal(await s.harness.trouble(), undefined); assert.equal(s.text("asked"), "x", "not asked again at once");
	const out = stand(); fs.writeFileSync(out.at("signed-out"), ""); assert.equal((await out.harness.trouble())?.code, "signed_out"); const end = await begin(out, todo({ write: "x" })).end; assert.equal(end.how, "failed"); assert.equal(end.problem?.code, "signed_out"); assert.match(end.problem!.message, /^Claude Code is not signed in\. The person signs in themselves/);
});

test("it is found where the person's shell finds it, when Oohki was started from the Dock", async () => {
	const s = stand(), shell = s.at("shell"); fs.writeFileSync(shell, `#!/bin/sh\necho hello from a chatty profile\nPATH="${s.at("bin")}:$PATH"\nshift\neval "$1"\n`, { mode: 0o755 });
	const h = claudeCode({ env: { HOME: s.home, PATH: "/usr/bin:/bin", SHELL: shell } }); assert.equal(await h.trouble(), undefined); const w = begin({ ...s, harness: h }, todo({ says: "found" })); assert.equal((await w.end).says, "found"); assert.ok(s.calls()[0]!.env["PATH"]!.startsWith(s.at("bin")));
});

test("when it breaks: a sentence, no trace of its insides and no key", async () => {
	const s = stand(), broke = await begin(s, todo({ ends: 7 })).end; assert.deepEqual([broke.how, broke.problem], ["failed", { code: "ended", message: "Claude Code ended before it was done (7)." }]);
	const limit = await begin(s, todo({ fails: "You have reached your limit. It is back at 3 pm. sk-ant-secret-0001" })).end; assert.equal(limit.problem!.message, "Claude Code could not finish. It said: You have reached your limit. It is back at 3 pm. [left out]");
});

test("a session is gone on with; one that never was is said to be lost", async () => {
	const s = stand(), first = begin(s, todo({ write: "one.txt" }, { ends: 9 })); await first.end; const id = first.heard.find((h) => h.type === "session")!.id;
	const again = begin(s, "Go on.", { session: id, folder: first.folder }); assert.equal((await again.end).how, "failed"); assert.equal(fs.readFileSync(path.join(first.folder, "one.txt"), "utf8"), "x", "not done twice"); assert.deepEqual(s.calls().map((c) => c.args.includes("--resume")), [false, true]);
	assert.equal((await begin(s, "Go on.", { session: "0c6f4d2e-0000-4000-8000-000000000000" }).end).how, "lost");
});

test("stop ends it in order, also while it waits for an answer; cut ends it at once and what it started", async () => {
	const s = stand(), w = begin(s, todo({ wait: "/never" })); await until(() => s.calls().length && s.text(`session-${(w.heard[0] as { id: string }).id}.json`)); w.run.stop(); assert.equal((await w.end).how, "stopped");
	const asking = begin(s, todo({ run: "x" }), { ground: "theirs" }); await until(() => asking.asks().length); asking.run.stop(); assert.equal((await asking.end).how, "stopped"); assert.ok(asking.heard.some((h) => h.type === "settled"), "the card goes");
	const deaf = begin(s, todo({ hang: true })); await until(() => s.text("beat").length > 2); const pid = deaf.heard.flatMap((h) => h.type === "process" ? [h.id] : [])[0]!; await deaf.run.cut(); await until(() => !isThere(pid)); const beats = s.text("beat").length; await new Promise((r) => setTimeout(r, 100)); assert.equal(s.text("beat").length, beats); assert.ok(!deaf.heard.some((h) => h.type === "end"), "whoever cut it knows");
});
