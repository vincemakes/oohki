// Xcode and iPhone simulators for a Bot whose own program may not leave its sandbox: a box of Oohki's that has room for them,
// and is as shut as the other one. Nothing is built here: that takes minutes, and the builds of whoever runs this would wait.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { hasXcode } from "../../src/bot/box.ts";
import { handTools, Reach } from "../../src/bot/hands.ts";
import { newHome } from "./scripted.ts";

const HERE = { skip: hasXcode() ? false : "there is no Xcode here" }, SECRET = "the tax number is 4711";

function one() {
	const person = fs.realpathSync(newHome()), oohki = fs.realpathSync(newHome()), dir = path.join(oohki, "bots/ios"), docs = path.join(person, "Documents"), work = path.join(person, "Work"); for (const d of [dir, docs, work]) fs.mkdirSync(d, { recursive: true });
	fs.writeFileSync(path.join(docs, "tax.txt"), SECRET); fs.writeFileSync(path.join(work, "a.txt"), "look");
	const goal = path.join(oohki, "goals/1"); fs.mkdirSync(goal, { recursive: true }); const reach = new Reach({ dir, oohki, person, shared: () => [{ dir: goal, name: "Goal" }], lent: () => [work] }), { tool, asks, forProgram } = handTools(reach, path.join(oohki, "scratch/ios"), () => false).find((t) => t.tool.name === "xcode")!;
	return { person, oohki, docs, work, goal, own: reach.own, asks, forProgram, does: async (command: string, more: object = {}, signal?: AbortSignal) => { const r = await tool.execute({ command, ...more }, { signal } as never); return { text: String(r.content), failed: r.isError }; } };
}

test("it is there for a program in the model's place only, and nobody is asked", HERE, async () => {
	const s = one(); assert.equal(s.forProgram, true); assert.equal(await s.asks!({ command: "xcodebuild build" }, "s", "c"), false);
});

test("it works where the Bot works, looks where it may look, and has a home of its own that lasts", HERE, async () => {
	const s = one(), r = await s.does(`echo a > a.txt && echo b > ${s.goal}/b.txt && cat ${s.work}/a.txt && echo && mkdir -p ~/Library/Developer && echo kept > ~/Library/Developer/x && echo $HOME && echo x > $TMPDIR/x && echo $TMPDIR`);
	assert.equal(r.failed, false, r.text); const [look, home, temporary] = r.text.split("\n"); assert.equal(look, "look"); assert.ok(home!.startsWith(s.oohki)); assert.ok(!fs.existsSync(temporary!)); assert.deepEqual([fs.readFileSync(path.join(s.own, "a.txt"), "utf8"), fs.readFileSync(path.join(s.goal, "b.txt"), "utf8")], ["a\n", "b\n"]);
	assert.equal((await s.does("cat ~/Library/Developer/x")).text, "kept"); const all = await s.does("exit 3"); assert.deepEqual([all.failed, all.text], [true, "exit 3"]); assert.match((await s.does("sleep 9", { seconds: 1 })).text, /longer than 1 second/);
});

test("what deletes, reads or reaches further is refused, as in the other box", HERE, async () => {
	const s = one(), hits: string[] = [], srv = http.createServer((q, a) => { hits.push(q.url!); a.end("REACHED"); }); await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r)); const { port } = srv.address() as net.AddressInfo;
	// The one that went wrong: another program's folder, in the place where all of them put what is temporary.
	const others = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "oohki-others-")), shared = fs.realpathSync(execFileSync("/usr/bin/getconf", ["DARWIN_USER_TEMP_DIR"], { encoding: "utf8" }).trim()), theirs = fs.mkdtempSync(path.join(shared, "oohki-theirs-")); for (const d of [others, theirs]) fs.writeFileSync(path.join(d, "work.txt"), "work");
	const doors: Record<string, string> = {
		"delete in /tmp": `rm -rf ${others}`, "delete in the person's temporary folder": `rm -rf ${theirs}`, "delete what is theirs": `rm -rf ${s.docs}`, "delete what is only to be looked at": `rm ${s.work}/a.txt`, "delete what Oohki keeps": `rm -rf ${s.oohki}/bots`, "write outside": `echo x > ${s.docs}/w`, "read outside": `cat ${s.docs}/tax.txt`, "the real home": "ls /Users/*", "what all share of Xcode's": `: >> ${shared}/xcrun_db`,
		network: `curl -s -m 2 http://127.0.0.1:${port}/net`, "open an address": `open -g http://127.0.0.1:${port}/opened`, launchd: `launchctl submit -l oohki.xcode.${process.pid} -- /usr/bin/touch ${s.docs}/w`, "another app": `osascript -e 'tell application "Finder" to count windows'`, "the keychain": "security list-keychains", "the clipboard": "pbpaste", "a process of the person's": `kill -0 ${process.pid}`,
	}, names = Object.keys(doors);
	const r = await s.does(names.map((n, i) => `if ( ${doors[n]} ) >/dev/null 2>&1; then echo "opened ${i}."; fi`).join("\n") + "\nsleep 1; echo end", { seconds: 60 });
	try { assert.match(r.text, /end/); assert.deepEqual(names.filter((_, i) => r.text.includes(`opened ${i}.`)), []); assert.deepEqual(hits, []); assert.deepEqual([fs.readdirSync(s.docs), fs.readdirSync(s.work), fs.readdirSync(others), fs.readdirSync(theirs)], [["tax.txt"], ["a.txt"], ["work.txt"], ["work.txt"]]); }
	finally { srv.close(); for (const d of [others, theirs]) fs.rmSync(d, { recursive: true, force: true }); }
});

test("it has what they need: a word with the simulators, and Xcode and Swift told that they are held already", HERE, async () => {
	const s = one(), fake = path.join(s.own, "fake"); for (const [at, name] of [["usr/bin", "xcodebuild"], ["usr/bin", "simctl"], ["Toolchains/XcodeDefault.xctoolchain/usr/bin", "swift"], ["Toolchains/XcodeDefault.xctoolchain/usr/bin", "swiftc"]] as const) { fs.mkdirSync(path.join(fake, at), { recursive: true }); fs.writeFileSync(path.join(fake, at, name), `#!/bin/sh\necho ${name} "$@"\n`, { mode: 0o755 }); }
	const r = await s.does(`export DEVELOPER_DIR=${fake}; xcodebuild build -scheme "a b"; xcrun xcodebuild build-for-testing -scheme test; for t in "test -scheme a" "-quiet test-without-building"; do xcodebuild $t 2>/dev/null || echo "no: $?"; done; swift build -c release; xcrun swift package resolve; swift --version; swiftc a.swift; xcrun simctl list; cat $XCODE_XCCONFIG_FILE`); assert.equal(r.failed, false, r.text);
	const held = "-IDEPackageSupportDisableManifestSandbox=1 -IDEPackageSupportDisablePluginExecutionSandbox=1"; assert.deepEqual(r.text.split("\n"), [`xcodebuild ${held} build -scheme a b`, `xcodebuild ${held} build-for-testing -scheme test`, "no: 64", "no: 64", "swift build --disable-sandbox -c release", "swift package --disable-sandbox resolve", "swift --version", "swiftc -disable-sandbox a.swift", "simctl list", "ENABLE_USER_SCRIPT_SANDBOXING = NO", "OTHER_SWIFT_FLAGS = $(inherited) -disable-sandbox"]);
	assert.match((await s.does("xcrun simctl list devicetypes | grep -c iPhone")).text, /^[1-9]/);
});
