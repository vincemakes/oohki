// Tests in an iPhone simulator are the one thing that Oohki starts for a Bot outside every box. So here is held what of that
// command is the Bot's. Xcode is a stand-in that writes down how it was called: no simulator is touched.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Process } from "../../src/app/room.ts";
import { connected, ended } from "../app/page.ts";
import { newHome, until } from "../bot/scripted.ts";
import { talker } from "../harness/stand.ts";

const HERE = { skip: process.platform === "darwin" ? false : "no commands are held here" }, ID = "0FF32AF5-6CDD-4DE1-AE46-0E2554F568FC";
const fake = path.join(fs.realpathSync(newHome()), "Developer"); fs.mkdirSync(path.join(fake, "usr/bin"), { recursive: true }); fs.writeFileSync(path.join(fake, "usr/bin/simctl"), "#!/bin/sh\n", { mode: 0o755 });
fs.writeFileSync(path.join(fake, "usr/bin/xcodebuild"), `#!/bin/sh
at=${fake}; echo $$ > "$at/pid"; printf '%s\\n' "$@" > "$at/args"; env > "$at/env"; ls -A "$HOME" > "$at/home"
while [ $# -gt 0 ]; do [ "$1" = -resultBundlePath ] && mkdir "$2" && echo new > "$2/it"; shift; done
echo "noise of the app"; echo "Test Case '-[A.B testC]' passed (1.0 seconds)."; echo "/x/B.swift:7: error: -[A.B testD] : XCTAssertTrue failed"; echo "✘ Test e() failed after 0.1 seconds."
[ -f "$at/long" ] && sleep 30 & wait
printf '** TEST EXECUTE FAILED **'; exit 65
`, { mode: 0o755 });
const before = process.env["DEVELOPER_DIR"]; process.env["DEVELOPER_DIR"] = fake; process.env["A_KEY"] = "secret"; after(() => { if (before === undefined) delete process.env["DEVELOPER_DIR"]; else process.env["DEVELOPER_DIR"] = before; });
const { one: bot } = await import("./one.ts"), seen = (name: string): string => fs.readFileSync(path.join(fake, name), "utf8"), isThere = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function one(): Promise<Awaited<ReturnType<typeof bot>>> {
	const s = await bot(); fs.writeFileSync(path.join(s.own, "a.xctestrun"), "made"); fs.writeFileSync(path.join(s.own, "a.txt"), "x"); fs.symlinkSync(path.join(s.work, "a.xctestrun"), path.join(s.own, "away.xctestrun"));
	for (const f of ["pid", "args", "env", "home", "long"]) fs.rmSync(path.join(fake, f), { force: true });
	return s;
}

test("the command is Oohki's: of the Bot are the file, the simulator and the tests", HERE, async () => {
	const s = await one(), r = await s.does({ tests: { file: "a.xctestrun", simulator: ID, only: ["A", "A/B/testC"] } }), args = seen("args").trimEnd().split("\n"), all = path.join(s.scratch, "tests"), home = /^HOME=(.*)$/m.exec(seen("env"))![1]!;
	assert.deepEqual(args, ["test-without-building", "-xctestrun", path.join(s.own, "a.xctestrun"), "-destination", `platform=iOS Simulator,id=${ID}`, "-derivedDataPath", path.join(home, "derived"), "-resultBundlePath", path.join(all, `${ID}.xcresult`), "-parallel-testing-enabled", "NO", "-collect-test-diagnostics", "never", "-only-testing:A", "-only-testing:A/B/testC"]);
	assert.ok(home.startsWith(`${all}/home-`)); assert.deepEqual([seen("home"), fs.existsSync(home), seen("env").includes("secret")], ["", false, false]);
	assert.equal(r.failed, true); assert.match(r.text, /^exit 65\n.*testC.* passed.*\n.*B\.swift:7: error.*\n✘ Test e\(\).*\n\*\* TEST EXECUTE FAILED \*\*\n/); assert.doesNotMatch(r.text, /noise/); assert.match(fs.readFileSync(path.join(all, `${ID}.log`), "utf8"), /noise of the app/);
	fs.writeFileSync(path.join(all, `${ID}.xcresult/it`), "old"); await s.does({ tests: { file: "a.xctestrun", simulator: ID } }); assert.equal(fs.readFileSync(path.join(all, `${ID}.xcresult/it`), "utf8"), "new\n"); assert.deepEqual(fs.readdirSync(all).sort(), [`${ID}.log`, `${ID}.xcresult`]);
});

test("nothing is started for what is not a Bot's, or is something else than it says", HERE, async () => {
	const s = await one(), good = { file: "a.xctestrun", simulator: ID };
	for (const input of [{}, { command: "true", tests: good }, { tests: { ...good, file: path.join(s.work, "a.xctestrun") } }, { tests: { ...good, file: "away.xctestrun" } }, { tests: { ...good, file: "a.txt" } }, { tests: { ...good, file: "none.xctestrun" } }, { tests: { ...good, simulator: "booted" } }, { tests: { ...good, simulator: `${ID},platform=macOS` } }, { tests: { ...good, only: ["@/etc/hosts"] } }, { tests: { ...good, only: ["A\n-B"] } }]) assert.equal((await s.does(input)).failed, true, JSON.stringify(input));
	assert.equal(fs.existsSync(path.join(fake, "args")), false);
});

test("it ends with its time, with a stop, and with Oohki", HERE, async () => {
	const tests = { file: "a.xctestrun", simulator: ID }, long = (): void => fs.writeFileSync(path.join(fake, "long"), ""), pid = async (): Promise<number> => { await until(() => fs.existsSync(path.join(fake, "home"))); return Number(seen("pid")); };
	let s = await one(); long(); const late = s.does({ tests, seconds: 1 }), a = await pid(); assert.match((await late).text, /longer than 1 second/); await until(() => !isThere(a));
	s = await one(); long(); const stop = new AbortController(), stopped = s.does({ tests }, stop.signal), b = await pid(); stop.abort(); assert.match((await stopped).text, /^Stopped\./); await until(() => !isThere(b));
	s = await one(); long(); const child = spawn(process.execPath, ["--input-type=module", "-e", `const { runTests } = await import(${JSON.stringify(path.resolve("src/xcode/tests.ts"))}); await runTests(${JSON.stringify({ ...tests, file: path.join(s.own, "a.xctestrun") })}, { scratch: ${JSON.stringify(s.scratch)}, seconds: 60 });`], { stdio: "ignore" }), c = await pid(); child.kill("SIGKILL"); await until(() => !isThere(c));
});

test("one that is ended for the memory it takes says so, and so does a simulator that was shut", HERE, async () => {
	const s = await one(), tests = { file: "a.xctestrun", simulator: ID }; fs.writeFileSync(path.join(fake, "long"), ""); const r = s.does({ tests }); await until(() => fs.existsSync(path.join(fake, "home")));
	const pid = Number(seen("pid")), { boxes } = await import("../../src/bot/index.ts"); assert.deepEqual([...boxes.keys()], [pid]); boxes.get(pid)!("Too much."); process.kill(pid, "SIGKILL"); assert.match((await r).text, /^It was cut off\.\nToo much\.\n/); assert.equal(boxes.size, 0);
	const sim: Process = { pid: 7, parent: 1, group: 7, size: 1, spent: 0, says: `launchd_sim /x/CoreSimulator/Devices/${ID}/data/x` }; s.simulators.rest(); await s.simulators.look([], []); s.simulators.named(ID); const [apart] = await s.simulators.look([sim], []); apart!.end("too much runs.");
	assert.equal((await s.does({ command: `echo ${ID}` })).text, `${ID}\nOohki shut down the simulator ${ID}: too much runs.`); assert.equal((await s.does({ command: `echo ${ID}` })).text, ID, "once");
});

test("a whole Oohki offers it by its name to a Bot on Claude Code and to one on Codex, and a Bot on a key has none", HERE, async () => {
	const c = talker(), x = talker(undefined, "codex"); let tools = ""; const a = await connected((_, t) => { tools = t; return "ok"; }, { runners: [c.runner, x.runner] }), p = await a.page(), say = async (): Promise<unknown> => ended(p, (await a.ask("say", { text: "hi" })).id); await say(); assert.ok(tools); assert.doesNotMatch(tools, /xcode/i);
	assert.equal((await a.ask("connect", { source: "claude", model: "default" })).ok, true); await say(); const its = c.all("offered").at(-1).filter((t: { name: string }) => t.name === "xcode"); assert.equal(its.length, 1); assert.equal(its[0]._meta, undefined, "what is said of it is fetched when it is wanted");
	assert.equal((await a.ask("connect", { source: "codex", model: "gpt-6.1-sol" })).ok, true); await say(); const [space] = x.all("threads").at(-1).dynamicTools, there = space.tools.filter((t: { name: string }) => t.name === "xcode"); assert.deepEqual(there.map((t: { deferLoading?: boolean }) => t.deferLoading), [true]); assert.match(space.description, /There when they are wanted: .*\bxcode\b/); await a.close();
});
