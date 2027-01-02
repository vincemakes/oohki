// Talking to Codex. A stand-in answers as the real one was seen to: no model, no sign-in, no keychain.
import test, { suite } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { codex } from "../../src/harness/codex.ts";
import { isThere } from "../../src/harness/process.ts";
import { newHome, until } from "../bot/scripted.ts";
import { begin, stand, todo } from "./stand.ts";

const place = (): string => fs.realpathSync(newHome());

// Each waits for programs to start and end, so some of them do that together.
suite("Codex", { concurrency: 3 }, () => {

test("it does the work, says what it is at, and its last word and what it used come back", async () => {
	const s = stand({ by: "codex" }), w = begin(s, todo({ write: "src/new.ts" }, { run: "npm test\nmore" }, { run: `grep -c 'a b' "$HOME/\\x"` }, { says: "All green." })), end = await w.end;
	assert.deepEqual(end, { how: "done", says: "All green.", used: { steps: 1, read: 120, kept: 3000, written: 40 } }); assert.equal(fs.readFileSync(path.join(w.folder, "src/new.ts"), "utf8"), "x"); assert.deepEqual(w.asks(), []);
	assert.deepEqual(w.heard.flatMap((h) => h.type === "doing" && h.doing.kind !== "think" ? [h.doing] : []), [{ kind: "change", what: "src/new.ts" }, { kind: "run", what: "npm test" }, { kind: "run", what: `grep -c 'a b' "$HOME/\\x"` }]); const types = w.heard.map((h) => h.type); assert.ok(types.indexOf("session") < types.indexOf("doing", types.indexOf("process")), "how to go on is known before anything is done"); assert.equal(types.at(-1), "end"); assert.equal(types.filter((x) => x === "end").length, 1);
});

test("a helper of its own that ends does not end the work", async () => {
	const s = stand({ by: "codex" }), go = s.at("go"), w = begin(s, todo({ wait: go }, { write: "late.txt" })); await until(() => s.text("task")); await new Promise((r) => setTimeout(r, 900)); assert.ok(!w.heard.some((h) => h.type === "end")); fs.writeFileSync(go, ""); assert.equal((await w.end).how, "done"); assert.deepEqual(fs.readdirSync(w.folder), ["late.txt"]);
});

test("what it may not do by itself is asked, and nothing happens before a yes or after a no", async () => {
	const s = stand({ by: "codex" }), folder = place(), w = begin(s, todo({ write: "b.txt", content: "new" }, { edit: "c.txt", diff: "@@ -1,2 +1,2 @@\n same\n-old\n+new\n" }, { run: "docker ps", loose: true }, { run: "npm test", net: true }), { ground: "theirs", folder }); const ask = await until(() => w.asks()[0]);
	assert.deepEqual({ ...ask, id: "" }, { id: "", kind: "change", what: "b.txt", after: "new" }); await new Promise((r) => setTimeout(r, 100)); assert.deepEqual(fs.readdirSync(folder), [], "written without a yes"); w.run.answer("another", true); w.run.answer(ask.id, false);
	const edit = await until(() => w.asks()[1]); assert.deepEqual(fs.readdirSync(folder), [], "written after a no"); assert.deepEqual({ ...edit, id: "" }, { id: "", kind: "change", what: "c.txt", before: "same\nold", after: "same\nnew" }); w.run.answer(edit.id, true);
	const run = await until(() => w.asks()[2]); assert.deepEqual(fs.readdirSync(folder), ["c.txt"]); assert.deepEqual({ ...run, id: "" }, { id: "", kind: "run", what: "npm test", net: true }, "what would leave its sandbox is refused, and nobody is asked"); assert.equal(s.text("ran"), ""); w.run.answer(run.id, true); w.run.answer(run.id, false); assert.equal((await w.end).how, "done"); assert.equal(s.text("ran"), "npm test\n");
	const other = begin(s, todo({ run: "npm ci", net: true }, { tool: "mail" }, { tool: "mail", form: { to: {} } }, { asks: "item/tool/requestUserInput" }, { asks: "item/tool/call" }), { yes: (a) => a.kind === "other" }); assert.equal((await other.end).how, "done");
	assert.deepEqual(other.asks().map(({ id: _, ...a }) => a), [{ kind: "run", what: "npm ci", net: true }, { kind: "other", what: "mail", input: "Allow it to send?" }]); assert.equal(s.text("ran"), "npm test\n", "a no holds");
	const got = s.text("tool").trim().split("\n").map((l) => JSON.parse(l)); assert.equal(got[0].action, "accept"); assert.equal(got[1].action, "decline", "a yes is no answer to a form"); assert.match(got[2].answers.q1.answers[0], /Nobody can be asked/); assert.equal(got[3].refused.code, -32601);
});

test("whose ground it is on decides what is shut, and nothing of the person's own settings opens it", async () => {
	const s = stand({ by: "codex" }), more = { shut: ["/o/token", '/o/a "b"'], fixed: ["/r/a.txt"], open: ["/r/.git"], env: { GIT_CONFIG_COUNT: "0" } }, seen: Record<string, string[]> = {}, folders: Record<string, string> = {}, zsh: Record<string, string> = {};
	for (const ground of ["copy", "own", "theirs"] as const) { const w = begin(s, todo({ says: "ok" }), { ground, ...more }); await w.end; folders[ground] = w.folder; const { args, env } = s.calls().at(-1)!; zsh[ground] = path.join(env["TMPDIR"]!, "zsh"); assert.equal(args[0], "app-server"); seen[ground] = args.filter((_, i) => args[i - 1] === "-c"); }
	const files = (ground: string): Record<string, string> => Object.fromEntries([...seen[ground]!.find((x) => x.startsWith("permissions.oohki="))!.matchAll(/"((?:[^"\\]|\\.)*)"="(\w+)"/g)].map((m) => [JSON.parse(`"${m[1]}"`), m[2]!])), shut = { ":root": "read", "/o/token": "deny", '/o/a "b"': "deny", "/r/a.txt": "read" };
	assert.deepEqual(files("copy"), { ...shut, ":tmpdir": "write", "/r/.git": "write", [folders["copy"]!]: "write", [path.join(folders["copy"]!, ".git")]: "read" }); assert.deepEqual(files("own"), { ...shut, ":tmpdir": "write", "/r/.git": "write", [folders["own"]!]: "write" }); assert.deepEqual(files("theirs"), shut, "every change is asked for");
	for (const [ground, set] of Object.entries(seen)) { for (const x of ['default_permissions="oohki"', 'approval_policy="on-request"', 'approvals_reviewer="user"', "features.exec_permission_approvals=true", `projects={${JSON.stringify(folders[ground])}={trust_level="untrusted"}}`, `shell_environment_policy.set={"TMPPREFIX"=${JSON.stringify(zsh[ground])},"GIT_CONFIG_COUNT"="0"}`]) assert.ok(set.some((s) => s.replace(/"SSL_CERT_FILE"="[^"]+\/certificates\.pem",/, "") === x), x); assert.match(set.find((x) => x.startsWith("permissions."))!, /network=\{enabled=false\}/); assert.ok(!set.some((x) => /^model/.test(x)), "the model is the person's choice"); }
	assert.equal(s.text(".codex/config.toml"), "", "their settings stay as they are");
});

test("what the folder says about how to work there is not lost with its settings", async () => {
	const s = stand({ by: "codex" }), folder = place(); fs.writeFileSync(path.join(folder, "AGENTS.md"), "Use tabs."); await begin(s, todo({ says: "ok" }), { folder }).end; assert.match(s.text("task"), /AGENTS\.md[^]*no command runs outside your sandbox/); await begin(s, todo({ says: "ok" })).end; assert.doesNotMatch(s.text("task"), /AGENTS\.md/);
});

test("nothing of Oohki's and no sign-in reaches it", async () => {
	const secrets = { OPENAI_API_KEY: "sk-secret-0001", CODEX_API_KEY: "secret-0002", CODEX_ACCESS_TOKEN: "secret-0003", OOHKI_HOME: "/secret-0004", ANTHROPIC_API_KEY: "secret-0005", OPENAI_BASE_URL: "https://secret-0006", NODE_OPTIONS: "--no-warnings", GIT_DIR: "/secret-0007" };
	const s = stand({ by: "codex", env: { ...secrets, HTTPS_PROXY: "http://127.0.0.1:7890", CODEX_HOME: "/theirs" } }); await begin(s, todo({ says: "ok" }), { env: { GIT_X: "1" } }).end; const { env, args } = s.calls()[0]!;
	assert.ok(!JSON.stringify({ env, args }).includes("secret-000")); for (const n of Object.keys(secrets)) assert.equal(env[n], undefined, n); assert.deepEqual([env["HTTPS_PROXY"], env["CODEX_HOME"], env["GIT_X"], env["HOME"]], ["http://127.0.0.1:7890", "/theirs", "1", s.home]);
});

test("missing, signed out or broken: a plain sentence, beforehand and when it turns out later", async () => {
	const none = codex({ env: { HOME: place(), PATH: "/usr/bin:/bin", SHELL: "/usr/bin/false" } }); assert.deepEqual(await none.trouble(), { code: "missing", message: "Codex is not installed on this computer, or Oohki cannot find it." });
	const s = stand({ by: "codex" }); assert.equal(await s.harness.trouble(), undefined); assert.equal(await s.harness.trouble(), undefined); assert.equal(s.text("asked"), "x", "not asked again at once");
	const out = stand({ by: "codex" }); fs.writeFileSync(out.at("signed-out"), ""); assert.equal((await out.harness.trouble())?.code, "signed_out"); const w = begin(out, todo({ write: "x" })), end = await w.end; assert.deepEqual([end.how, end.problem?.code], ["failed", "signed_out"]); assert.match(end.problem!.message, /^Codex is not signed in\. The person signs in themselves/); assert.deepEqual(fs.readdirSync(w.folder), []);
	const bad = stand({ by: "codex" }); fs.writeFileSync(bad.at("broken"), ""); const broke = await begin(bad, todo({ write: "x" })).end; assert.deepEqual(broke.problem, { code: "ended", message: "Codex ended before it was done (1). It said: error loading config: unknown variant `x`" });
});

test("when it fails: a sentence, no trace of its insides and no key", async () => {
	const s = stand({ by: "codex" }), end = async (step: object) => (await begin(s, todo(step)).end).problem; assert.deepEqual(await end({ ends: 7 }), { code: "ended", message: "Codex ended before it was done (7)." });
	assert.deepEqual(await end({ fails: "You have hit your limit. It is back at 3 pm. sk-secret-0001", code: "usageLimitExceeded" }), { code: "limit", message: "Codex could not finish. It said: You have hit your limit. It is back at 3 pm. [left out]" }); assert.equal((await end({ fails: "401", code: "unauthorized" }))?.code, "signed_out"); assert.equal((await end({ fails: "Odd.", code: { httpConnectionFailed: { httpStatusCode: 500 } } }))?.code, "other");
});

test("a session is gone on with, and only what is new is counted; one that never was is said to be lost", async () => {
	const s = stand({ by: "codex" }), first = begin(s, todo({ write: "one.txt" }, { ends: 9 }, { says: "The end." })); await first.end; const id = first.heard.find((h) => h.type === "session")!.id, file = s.at(`session-${id}.json`); fs.writeFileSync(file, s.text(`session-${id}.json`).replace('"done":1', '"done":2'));
	const again = begin(s, "Go on.", { session: id, folder: first.folder }), end = await again.end; assert.deepEqual([end.how, end.says, end.used.steps], ["done", "The end.", 1]); assert.equal(fs.readFileSync(path.join(first.folder, "one.txt"), "utf8"), "x", "not done twice"); assert.equal(s.harness.byHand(id), `codex resume ${id}`);
	assert.equal((await begin(s, "Go on.", { session: "0c6f4d2e-0000-4000-8000-000000000000" }).end).how, "lost");
});

test("stop ends it in order, also while it waits for an answer; cut ends it at once and what it started", async () => {
	const s = stand({ by: "codex" }), w = begin(s, todo({ wait: "/never" })); await until(() => s.text("task")); w.run.stop(); assert.equal((await w.end).how, "stopped"); const soon = begin(s, todo({ write: "x" })); soon.run.stop(); assert.equal((await soon.end).how, "stopped", "before it has begun"); assert.deepEqual(fs.readdirSync(soon.folder), []);
	const asking = begin(s, todo({ run: "x", net: true })); await until(() => asking.asks().length); asking.run.stop(); assert.equal((await asking.end).how, "stopped"); assert.ok(asking.heard.some((h) => h.type === "settled"), "the card goes");
	const deaf = begin(s, todo({ hang: true })); await until(() => s.text("beat").length > 2); const pid = deaf.heard.flatMap((h) => h.type === "process" ? [h.id] : [])[0]!; await deaf.run.cut(); await until(() => !isThere(pid)); const beats = s.text("beat").length; await new Promise((r) => setTimeout(r, 100)); assert.equal(s.text("beat").length, beats); assert.ok(!deaf.heard.some((h) => h.type === "end"), "whoever cut it knows");
});

});
