// Tests in an iPhone simulator are the one thing that Oohki starts for a Bot outside every box. So here is held what of that
// command is the Bot's. Xcode is a stand-in that writes down how it was called: no simulator is touched.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { newHome, until } from "./scripted.ts";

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
const { handTools, Reach } = await import("../../src/bot/hands.ts"), seen = (name: string): string => fs.readFileSync(path.join(fake, name), "utf8"), isThere = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

function one() {
	const person = fs.realpathSync(newHome()), oohki = fs.realpathSync(newHome()), dir = path.join(oohki, "bots/ios"), scratch = path.join(oohki, "scratch/ios"); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(person, "a.xctestrun"), "theirs");
	const reach = new Reach({ dir, oohki, person, shared: () => [], lent: () => [] }), { tool } = handTools(reach, scratch, () => false).find((t) => t.tool.name === "xcode")!; fs.writeFileSync(path.join(reach.own, "a.xctestrun"), "made"); fs.writeFileSync(path.join(reach.own, "a.txt"), "x"); fs.symlinkSync(path.join(person, "a.xctestrun"), path.join(reach.own, "away.xctestrun"));
	for (const f of ["pid", "args", "env", "home", "long"]) fs.rmSync(path.join(fake, f), { force: true });
	return { person, own: reach.own, scratch, does: async (input: object, signal?: AbortSignal) => { const r = await tool.execute(input as never, { signal } as never); return { text: String(r.content), failed: r.isError }; } };
}

test("the command is Oohki's: of the Bot are the file, the simulator and the tests", HERE, async () => {
	const s = one(), r = await s.does({ tests: { file: "a.xctestrun", simulator: ID, only: ["A", "A/B/testC"] } }), args = seen("args").trimEnd().split("\n"), all = path.join(s.scratch, "tests"), home = /^HOME=(.*)$/m.exec(seen("env"))![1]!;
	assert.deepEqual(args, ["test-without-building", "-xctestrun", path.join(s.own, "a.xctestrun"), "-destination", `platform=iOS Simulator,id=${ID}`, "-derivedDataPath", path.join(home, "derived"), "-resultBundlePath", path.join(all, `${ID}.xcresult`), "-parallel-testing-enabled", "NO", "-collect-test-diagnostics", "never", "-only-testing:A", "-only-testing:A/B/testC"]);
	assert.ok(home.startsWith(`${all}/home-`)); assert.deepEqual([seen("home"), fs.existsSync(home), seen("env").includes("secret")], ["", false, false]);
	assert.equal(r.failed, true); assert.match(r.text, /^exit 65\n.*testC.* passed.*\n.*B\.swift:7: error.*\n✘ Test e\(\).*\n\*\* TEST EXECUTE FAILED \*\*\n/); assert.doesNotMatch(r.text, /noise/); assert.match(fs.readFileSync(path.join(all, `${ID}.log`), "utf8"), /noise of the app/);
	fs.writeFileSync(path.join(all, `${ID}.xcresult/it`), "old"); await s.does({ tests: { file: "a.xctestrun", simulator: ID } }); assert.equal(fs.readFileSync(path.join(all, `${ID}.xcresult/it`), "utf8"), "new\n"); assert.deepEqual(fs.readdirSync(all).sort(), [`${ID}.log`, `${ID}.xcresult`]);
});

test("nothing is started for what is not a Bot's, or is something else than it says", HERE, async () => {
	const s = one(), good = { file: "a.xctestrun", simulator: ID };
	for (const input of [{}, { command: "true", tests: good }, { tests: { ...good, file: path.join(s.person, "a.xctestrun") } }, { tests: { ...good, file: "away.xctestrun" } }, { tests: { ...good, file: "a.txt" } }, { tests: { ...good, file: "none.xctestrun" } }, { tests: { ...good, simulator: "booted" } }, { tests: { ...good, simulator: `${ID},platform=macOS` } }, { tests: { ...good, only: ["@/etc/hosts"] } }, { tests: { ...good, only: ["A\n-B"] } }]) assert.equal((await s.does(input)).failed, true, JSON.stringify(input));
	assert.equal(fs.existsSync(path.join(fake, "args")), false);
});

test("it ends with its time, with a stop, and with Oohki", HERE, async () => {
	const tests = { file: "a.xctestrun", simulator: ID }, long = (): void => fs.writeFileSync(path.join(fake, "long"), ""), pid = async (): Promise<number> => { await until(() => fs.existsSync(path.join(fake, "home"))); return Number(seen("pid")); };
	let s = one(); long(); const late = s.does({ tests, seconds: 1 }), a = await pid(); assert.match((await late).text, /longer than 1 second/); await until(() => !isThere(a));
	s = one(); long(); const stop = new AbortController(), stopped = s.does({ tests }, stop.signal), b = await pid(); stop.abort(); assert.match((await stopped).text, /^Stopped\./); await until(() => !isThere(b));
	s = one(); long(); const child = spawn(process.execPath, ["--input-type=module", "-e", `const { runTests } = await import(${JSON.stringify(path.resolve("src/bot/simulator.ts"))}); await runTests(${JSON.stringify({ ...tests, file: path.join(s.own, "a.xctestrun") })}, { scratch: ${JSON.stringify(s.scratch)}, seconds: 60 });`], { stdio: "ignore" }), c = await pid(); child.kill("SIGKILL"); await until(() => !isThere(c));
});
