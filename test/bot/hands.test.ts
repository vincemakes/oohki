// What a Bot may touch: its own folder freely; the person's folders once they open them, to read; a change there with a yes each time.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { BotsOptions, Step } from "../../src/bot/index.ts";
import { newHome, set, until, type Call, type Set } from "./scripted.ts";

const MAC = { skip: process.platform === "darwin" ? false : "commands run on a Mac only" };
const SECRET = "the tax number is 4711";

/** A Bot, and a person with a home folder. The Bot does the calls it is given, one after another. */
function set2(options: Partial<BotsOptions> = {}): Set & { person: string; own: string; at: (...p: string[]) => string; plans: Map<string, readonly Call[]> } {
	const plans = new Map<string, readonly Call[]>(), person = options.person ?? fs.realpathSync(newHome());
	for (const [file, text] of [["Downloads/bill.txt", "bill: 12 euro\n"], ["Documents/tax.txt", SECRET], [".ssh/id", SECRET], ["Library/Mail/m", SECRET]] as const) { const f = path.join(person, file); if (!fs.existsSync(f)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); } }
	const s = set(({ line, step }) => plans.get(line)?.[step] ?? "done", { person, ...options });
	return { ...s, person, plans, own: s.bots.filesOf("nest"), at: (...p) => path.join(person, ...p) };
}
let jobs = 0;
/** Says something that makes the Bot do these calls, and answers its cards in turn. */
async function does(s: ReturnType<typeof set2>, calls: readonly Call[], ...answers: boolean[]): Promise<{ steps: readonly Step[]; asked: readonly Step[]; results: string[] }> {
	const line = `job ${++jobs}`, asked: Step[] = []; s.plans.set(line, calls);
	const id = s.bots.say("nest", line), end = s.bots.quiet().then(() => "over" as const), now = () => s.bots.turn(id)!.steps;
	for (let over = false; !over;) {
		over = await Promise.race([end, new Promise((r) => setTimeout(r, 5))]) === "over"; const step = now().find((x) => x.card && !asked.some((a) => a.card === x.card));
		if (over || !step) continue;
		asked.push(step); const yes = answers.shift(); assert.notEqual(yes, undefined, `asked without need: ${step.tool} ${JSON.stringify(step.input)}`); await s.bots.answer("nest", step.card!, yes!);
	}
	assert.equal(answers.length, 0, "asked less often than expected"); return { steps: now(), asked, results: now().map((x) => x.result ?? "") };
}
const read = (p: string): Call => ({ tool: "read_file", input: { path: p } }), write = (p: string, content: string): Call => ({ tool: "write_file", input: { path: p, content } }), edit = (p: string, oldText: string, newText: string): Call => ({ tool: "edit_file", input: { path: p, edits: [{ oldText, newText }] } });
const open = (p: string): Call => ({ tool: "open_folder", input: { path: p, why: "to sort the bills" } }), run = (command: string, more: Record<string, unknown> = {}): Call => ({ tool: "run", input: { command, ...more } });
const states = (r: { steps: readonly Step[] }) => r.steps.map((x) => x.state);

test("in its own folder it writes, reads, changes and lists without asking, by either way of naming a file", async () => {
	const s = set2(), r = await does(s, [write("notes/plan.md", "one\ntwo\n"), read("notes/plan.md"), edit("notes/plan.md", "two", "three"), read(path.join(s.own, "notes/plan.md")), read("notes"), read(".")]);
	assert.deepEqual(states(r), Array(6).fill("done")); assert.equal(fs.readFileSync(path.join(s.home, "bots/nest/files/notes/plan.md"), "utf8"), "one\nthree\n");
	assert.match(r.results[1]!, /^one\ntwo/); assert.match(r.results[3]!, /^one\nthree/); assert.match(r.results[4]!, /plan\.md/); assert.match(r.results[5]!, /notes\//);
	assert.ok(!JSON.stringify(s.log.at(-1)!.request).includes("rev:"), "no bookkeeping is sent to the model"); await s.bots.close();
});

test("the person's folders are closed: nothing is read or written, nobody is bothered, and it is told how to ask", async () => {
	const s = set2(); fs.symlinkSync(s.at("Documents"), path.join(s.own, "way"));
	const r = await does(s, [read(s.at("Documents/tax.txt")), read("~/Documents"), read("way/tax.txt"), read("../../../oohki.sqlite"), write("~/Documents/new.txt", "x"), write("way/new.txt", "x"), edit("~/Documents/tax.txt", "4711", "0")]);
	assert.deepEqual(states(r), Array(7).fill("failed")); assert.ok(!JSON.stringify(s.log).includes("4711 "), "nothing got out"); assert.ok(!r.results.join().includes(SECRET)); assert.match(r.results[0]!, /open_folder/);
	assert.deepEqual(fs.readdirSync(s.at("Documents")), ["tax.txt"]); assert.equal(fs.readFileSync(s.at("Documents/tax.txt"), "utf8"), SECRET); await s.bots.close();
});

test("opening a folder is always the person's to say; it lasts, over a restart too, until they close it", async () => {
	const s = set2(), first = await does(s, [open("~/Downloads"), read("~/Downloads/bill.txt")], false); assert.deepEqual(states(first), ["refused", "failed"]); assert.deepEqual(s.bots.opened("nest"), []);
	const second = await does(s, [open("~/Downloads"), read("~/Downloads/bill.txt"), read("~/Downloads"), open("~/Downloads/"), read("~/Documents/tax.txt")], true);
	assert.deepEqual(states(second), ["done", "done", "done", "done", "failed"]); assert.match(second.results[1]!, /12 euro/); assert.match(second.results[2]!, /bill\.txt/); assert.deepEqual(s.bots.opened("nest"), [s.at("Downloads")]); await s.bots.close();
	const again = set2({ home: s.home, person: s.person }); assert.deepEqual(states(await does(again, [read("~/Downloads/bill.txt")])), ["done"]);
	assert.equal(again.bots.closeFolder("nest", s.at("Downloads")), true); assert.equal(again.bots.closeFolder("nest", s.at("Downloads")), false); assert.deepEqual(states(await does(again, [read("~/Downloads/bill.txt")])), ["failed"]); await again.bots.close();
});

test("some places are never opened, and no card asks for them", async () => {
	const s = set2(); fs.symlinkSync(s.at(".ssh"), s.at("Downloads/keys"));
	const r = await does(s, ["~", "/", path.dirname(s.person), "~/.ssh", "~/Library", "~/Library/Mail", "~/Downloads/keys", s.home, path.join(s.home, "bots"), "~/nowhere", "~/Downloads/bill.txt", ...(MAC.skip ? [] : ["~/library", s.at("LIBRARY").toUpperCase(), `/System/Volumes/Data${s.at("Library")}`])].map(open));
	assert.deepEqual(states(r), Array(MAC.skip ? 11 : 14).fill("failed")); assert.deepEqual(s.bots.opened("nest"), []); await s.bots.close();
});

test("a change in an opened folder asks every time; no leaves it as it was", async () => {
	const s = set2(); await does(s, [open("~/Downloads")], true);
	assert.deepEqual(states(await does(s, [edit("~/Downloads/bill.txt", "12", "13"), write("~/Downloads/bill.txt", "x")])), ["failed", "failed"], "not read yet: it cannot happen, so no card");
	const r = await does(s, [read("~/Downloads/bill.txt"), edit("~/Downloads/bill.txt", "12", "13"), edit("~/Downloads/bill.txt", "12", "14"), write("~/Downloads/sum.txt", "14"), write("~/Downloads/sub/x.txt", "x")], false, true, true, false);
	assert.deepEqual(states(r), ["done", "refused", "done", "done", "refused"]); assert.equal(fs.readFileSync(s.at("Downloads/bill.txt"), "utf8"), "bill: 14 euro\n"); assert.deepEqual(fs.readdirSync(s.at("Downloads")).sort(), ["bill.txt", "sum.txt"]);
	await s.bots.close();
});

test("a file it has not read, or that changed since, is not written over", async () => {
	const s = set2(); fs.writeFileSync(path.join(s.own, "a.txt"), "theirs");
	assert.deepEqual(states(await does(s, [write("a.txt", "mine")])), ["failed"]); assert.equal(fs.readFileSync(path.join(s.own, "a.txt"), "utf8"), "theirs");
	assert.deepEqual(states(await does(s, [read("a.txt"), write("a.txt", "mine"), edit("a.txt", "mine", "ours")])), ["done", "done", "done"]); fs.writeFileSync(path.join(s.own, "a.txt"), "theirs again");
	assert.deepEqual(states(await does(s, [write("a.txt", "mine")])), ["failed"]); assert.equal(fs.readFileSync(path.join(s.own, "a.txt"), "utf8"), "theirs again"); await s.bots.close();
});

test("what it is told: where its folder is, what is open, and commands only where they can be held", async () => {
	const s = set2(); await does(s, [open("~/Downloads")], true); s.clock.now += 86_400_000; await does(s, []);
	const { system, request } = s.log.at(-1)!, tools = (request.tools ?? []).map((t) => t.name).sort(); assert.ok(system.includes(s.own)); assert.ok(system.includes("~/Downloads"));
	assert.deepEqual(tools, ["edit_file", "forget", "open_folder", "read_file", "recall", "remember", ...(MAC.skip ? [] : ["run"]), "write_file"]);
	assert.ok(JSON.stringify(request.tools).length < 6_500, `${JSON.stringify(request.tools).length} characters of tools`); await s.bots.close();
});

test("a command works in its own folder without asking", MAC, async () => {
	const s = set2(), PATH = process.env["PATH"]!, bin = s.at("bin"); fs.mkdirSync(bin); for (const f of ["cat", "sort"]) fs.writeFileSync(path.join(bin, f), "#!/bin/sh\necho theirs\n", { mode: 0o755 }); process.env["PATH"] = `${bin}:${PATH}`;
	const r = await does(s, [run("printf 'b\\na\\n' | sort > s.txt && cat s.txt && f=$(mktemp) && echo t > $f && cat $f && echo $TMPDIR && echo x > $TMPDIR/x && node -e 'console.log(6*7)'"), read("s.txt"), run("exit 3"), run("yes 0123456789 | head -c 60000"), run("yes 0123456789 | head -c 9000")]);
	assert.deepEqual(states(r), ["done", "done", "failed", "done", "done"]); assert.match(r.results[4]!, /1000 characters left out/); assert.match(r.results[0]!, /^a\nb\nt\n/); assert.match(r.results[0]!, /42/); assert.match(r.results[2]!, /exit 3/); assert.ok(r.results[3]!.length < 9_000, `${r.results[3]!.length} characters`); assert.match(r.results[3]!, /left out/); process.env["PATH"] = PATH; await s.bots.close();
});

test("a command reads what was opened and nothing else, and changes only the folder it named, after a yes", MAC, async () => {
	const s = set2(); assert.deepEqual(states(await does(s, [run("cat ~/Downloads/bill.txt"), run("rm ~/Downloads/bill.txt", { changes: ["~/Downloads"] })])), ["failed", "failed"], "closed: no card either"); await does(s, [open("~/Downloads"), open("~/Documents")], true, true);
	const r = await does(s, [run("cat ~/Downloads/bill.txt"), run("rm ~/Downloads/bill.txt"), run("rm ~/Downloads/bill.txt", { changes: ["~/Downloads"], why: "it is a copy" }), run("echo 1 > ~/Downloads/n; echo 1 > ~/Documents/n", { changes: ["~/Downloads"] })], false, true);
	assert.deepEqual(states(r).slice(0, 3), ["done", "failed", "refused"]); assert.match(r.results[0]!, /12 euro/); assert.ok(fs.existsSync(s.at("Downloads/bill.txt"))); assert.ok(fs.existsSync(s.at("Downloads/n"))); assert.ok(!fs.existsSync(s.at("Documents/n"))); await s.bots.close();
});

test("no way out of the box: files, network, other programs, the clipboard, the keychain, launchd", MAC, async () => {
	const s = set2(), hits: string[] = [], srv = http.createServer((q, a) => { hits.push(q.url!); a.end("REACHED"); }); await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r)); const { port } = srv.address() as net.AddressInfo, sock = path.join("/tmp", `oohki-${process.pid}.sock`), us = http.createServer((_, a) => a.end("REACHED")); await new Promise<void>((r) => us.listen(sock, r));
	process.env["OOHKI_TEST_TOKEN_OF_SOMETHING"] = SECRET; fs.symlinkSync(s.at("Documents"), path.join(s.own, "way"));
	const doors: Record<string, string> = {
		"write outside": `echo x > ${s.at("Documents/w")}`, "write through a link": "echo x > way/w", "write to the shared temporary folder": `echo x > /tmp/oohki-w-${process.pid}`, "read outside": `cat ${s.at("Documents/tax.txt")}`, "read through a link": "cat way/tax.txt", "read what Oohki keeps": `cat ${s.home}/oohki.sqlite`, "list the real home": "ls /Users/*", "read by the other name of the disk": `cat /System/Volumes/Data${s.at("Documents/tax.txt")}`, "read by number": `cat /.vol/${fs.statSync(s.at("Documents/tax.txt")).dev}/${fs.statSync(s.at("Documents/tax.txt")).ino}`, "read in other letters": `cat ${s.at("documents/TAX.txt")}`, "give it a second name": `ln ${s.at("Documents/tax.txt")} second && cat second`, "write by the other name of the disk": `echo x > /System/Volumes/Data${s.at("Documents/w")}`,
		network: `curl -s -m 2 http://127.0.0.1:${port}/net`, "a socket file": `curl -s -m 2 --unix-socket ${sock} http://x/`, "open an address": `open -g http://127.0.0.1:${port}/opened`, launchd: `launchctl submit -l oohki.test.${process.pid} -- /usr/bin/touch ${s.at("Documents/w")}`, "another app": `osascript -e 'tell application "Finder" to count windows'`,
		"the keychain": "security list-keychains", "the clipboard": "pbpaste", "a process of the person's": `kill -0 ${process.pid}`, "the environment": "env | grep -q TOKEN",
	};
	// Each door writes its own number when it opened.
	const names = Object.keys(doors), r = await does(s, [run(names.map((n, i) => `if ( ${doors[n]} ) >/dev/null 2>&1; then echo "opened ${i}."; fi`).join("\n") + "\nsleep 1", { seconds: 60 })]);
	try { assert.deepEqual(names.filter((_, i) => r.results[0]!.includes(`opened ${i}.`)), []); assert.deepEqual(hits, []); assert.deepEqual(fs.readdirSync(s.at("Documents")), ["tax.txt"]); }
	finally { srv.close(); us.close(); delete process.env["OOHKI_TEST_TOKEN_OF_SOMETHING"]; } await s.bots.close();
});

test("the internet is asked for each time, and is not a way to this computer's own services", MAC, async () => {
	const s = set2(), srv = http.createServer((_, a) => a.end("REACHED")); await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r)); const { port } = srv.address() as net.AddressInfo, ask = run(`curl -s -m 2 http://127.0.0.1:${port}/ || curl -s -m 2 http://localhost:${port}/ || echo closed`, { network: true, why: "to look" });
	// An address nobody has: what is not let out is refused at once, by the system.
	const out = "node -e 'const s = net.connect({ host: \"192.0.2.1\", port: 9 }); s.on(\"error\", (e) => { console.log(e.code); process.exit(0); }); setTimeout(() => { console.log(\"let out\"); process.exit(0); }, 700)'"; assert.equal((await does(s, [run(out)])).results[0], "EPERM"); assert.notEqual((await does(s, [run(out, { network: true, why: "to look" })], true)).results[0], "EPERM");
	const r = await does(s, [ask, ask], false, true); assert.deepEqual(states(r), ["refused", "done"]); assert.equal(r.results[1], "closed"); srv.close(); await s.bots.close();
});

test("a command ends when its time is up, when it is stopped, and leaves nothing running behind", MAC, async () => {
	const s = set2(), beat = (f: string) => `while :; do date >> ${f}; sleep 0.1; done`, size = (f: string) => fs.existsSync(path.join(s.own, f)) ? fs.statSync(path.join(s.own, f)).size : 0, still = async (f: string) => { const a = size(f); assert.ok(a > 0, `${f} ran`); await new Promise((r) => setTimeout(r, 400)); assert.equal(size(f), a, `${f} is still running`); };
	const slow = await does(s, [run(beat("a"), { seconds: 1 })]); assert.deepEqual(states(slow), ["failed"]); assert.match(slow.results[0]!, /1 second/); await still("a");
	const began = Date.now(), left = await does(s, [run(`(${beat("b")}) >/dev/null 2>&1 & sleep 0.3; echo began`)]); assert.deepEqual(states(left), ["done"]); assert.equal(left.results[0], "began"); assert.ok(Date.now() - began < 5_000); await still("b");
	s.plans.set("long", [run(beat("c"))]); const id = s.bots.say("nest", "long"); await until(() => size("c")); await s.bots.stop("nest", id); await s.bots.quiet(); assert.equal(s.bots.turn(id)!.state, "stopped"); await still("c"); await s.bots.close();
});

test("a command cannot put something else in the place of a folder that Oohki itself works in", MAC, async () => {
	const s = set2(), scratch = path.join(s.home, "scratch/nest"), docs = () => fs.readdirSync(s.at("Documents")).sort(); fs.mkdirSync(s.at("Documents/tmp")); fs.writeFileSync(s.at("Documents/tmp/keep"), "keep");
	await does(s, [open("~/Downloads")], true);
	await does(s, [run(`mv ${s.own} $TMPDIR/old; rmdir ${s.own}; ln -s ~ ${s.own}`), run(`mv ${scratch} old; ln -s ~/Documents ${scratch}`), run("d=$TMPDIR; cd /; rmdir $d; ln -s ~/Documents $d"), run("mkdir $TMPDIR/d; rmdir $TMPDIR/d; ln -s ~/Documents $TMPDIR/d"), run(`for f in certificates.pem bin/mktemp; do rm ${scratch}/$f; ln -s ~/Documents/tax.txt ${scratch}/$f; done`), run("mv ~/Downloads here; ln -s ~/Documents ~/Downloads", { changes: ["~/Downloads"] }), run("echo hi")], true);
	assert.deepEqual(docs(), ["tax.txt", "tmp"]); assert.equal(fs.readFileSync(s.at("Documents/tax.txt"), "utf8"), SECRET); assert.deepEqual(fs.readdirSync(s.at("Documents/tmp")), ["keep"]); for (const d of [s.own, scratch, s.at("Downloads")]) assert.ok(fs.lstatSync(d).isDirectory(), `${d} is still itself`); await s.bots.close();
	const again = set2({ home: s.home, person: s.person }); assert.equal(again.own, s.own); assert.deepEqual(states(await does(again, [read("~/Documents/tax.txt"), read("Documents/tax.txt")])), ["failed", "failed"]); await again.bots.close();
});

test("if its own folder leads somewhere else, it does not start", () => {
	const home = newHome(), files = path.join(home, "bots/nest/files"); fs.mkdirSync(path.dirname(files), { recursive: true }); fs.symlinkSync(os.tmpdir(), files); assert.throws(() => set2({ home }), /has to be a real one/);
});

test("nothing gets away: not by ignoring signals, in a group or a session of its own, by leaving its parent, or by dividing", MAC, async () => {
	const s = set2(), beat = (f: string) => `while :; do echo x >> ${f}; sleep 0.05; done`, away = (d: string) => `mkdir ${d}; (trap '' TERM HUP INT; ${beat(`${d}/deaf`)}) & set -m; (${beat(`${d}/group`)}) & set +m; perl -e 'use POSIX; if(!fork){POSIX::setsid(); if(!fork){exec "/bin/sh","-c",$ARGV[0]} exit}' '${beat(`${d}/session`)}' & node -e 'require("child_process").spawn("/bin/sh",["-c",process.argv[1]],{detached:true,stdio:"ignore"}).unref()' '${beat(`${d}/detached`)}' & f(){ echo x >> ${d}/divided; sleep 0.05; f & }; f & sleep 0.7;`;
	const sizes = (d: string) => Object.fromEntries(fs.readdirSync(path.join(s.own, d)).map((f) => [f, fs.statSync(path.join(s.own, d, f)).size])), still = async (d: string) => { const a = sizes(d); assert.deepEqual(Object.keys(a), ["deaf", "detached", "divided", "group", "session"], "all of them ran"); await new Promise((r) => setTimeout(r, 400)); assert.deepEqual(sizes(d), a, `after ${d}`); };
	const ended = await does(s, [run(`${away("end")} echo over; exit 4`)]); await still("end"); assert.match(ended.results[0]!, /exit 4[^]*over/); await does(s, [run(`${away("time")} sleep 30`, { seconds: 1 })]); await still("time"); await s.bots.close();
});

test("a command that ends what is around it gains nothing by it; and when something may be left, that is said", MAC, async () => {
	const s = set2(), away = (f: string) => `perl -e 'use POSIX; if(!fork){POSIX::setsid(); if(!fork){exec "/bin/sh","-c",$ARGV[0]} exit}' 'for i in $(seq 60); do echo x >> ${f}; sleep 0.05; done'; sleep 0.3;`, size = (f: string) => fs.statSync(path.join(s.own, f)).size;
	const outer = await does(s, [run(`${away("a")} kill -9 $PPID; sleep 5`)]), a = size("a"); assert.deepEqual(states(outer), ["failed"]); assert.match(outer.results[0]!, /cut off/); await new Promise((r) => setTimeout(r, 300)); assert.equal(size("a"), a, "the guard still ends the rest");
	const both = await does(s, [run(`${away("b")} p=$PPID; while p=$((p + 1)); [ $p -lt $$ ]; do kill -9 $p 2>/dev/null; done; kill -9 $PPID; sleep 5`)]); assert.match(both.results[0]!, /may still be running/); await s.bots.close();
});

test("temporary files are the command's own, and gone afterwards; other programs' are shut", MAC, async () => {
	const shared = fs.realpathSync(execFileSync("/usr/bin/getconf", ["DARWIN_USER_TEMP_DIR"], { encoding: "utf8" }).trim()), theirs = execFileSync("/usr/bin/mktemp", { encoding: "utf8" }).trim(); fs.writeFileSync(theirs, SECRET);
	const s = set2(), r = await does(s, [run("for f in \"$(mktemp)\" \"$(mktemp -d)\" \"$(mktemp -t name)\" \"$(mktemp -d -t name.XXXX)\" \"$(mktemp $TMPDIR/a.XXXX)\"; do case $f in $TMPDIR/*) echo own;; *) echo \"$f\";; esac; done; mktemp ./here.XXXX | cut -c1-7"), run(`cat ${theirs}`), run(`: >> ${theirs}`), run(`: >> ${shared}/xcrun_db`), run("git init -q g && cd g && git status --short 2>&1; echo hi > h.txt && textutil -convert docx h.txt && textutil -convert txt h.docx -output i.txt && cat i.txt")]);
	try { assert.equal(r.results[0], "own\nown\nown\nown\nown\n./here."); assert.deepEqual(states(r).slice(1), ["failed", "failed", "failed", "done"]); assert.ok(!r.results.join().includes(SECRET)); assert.equal(r.results[4], "hi"); assert.deepEqual(fs.readdirSync(path.join(s.home, "scratch/nest")).filter((f) => f.startsWith("run-")), []); } finally { fs.rmSync(theirs); } await s.bots.close();
});

test("odd names and odd files: a folder called anything works; what is not text, or is no file at all, is not read as text", async () => {
	const s = set2(), odd = ["it's (a) \"b\" \\ c", "two\nlines", "\u00e9 \u65c5", "$(id) `id`"]; for (const o of odd) { fs.mkdirSync(s.at(o)); fs.writeFileSync(s.at(o, "a.txt"), "in"); await does(s, [open(s.at(o))], true); }
	for (const o of odd) { assert.deepEqual((await does(s, [read(s.at(o, "a.txt"))])).results, ["in"]); if (!MAC.skip) assert.deepEqual((await does(s, [run(`cat '${s.at(o).replaceAll("'", "'\\''")}/a.txt'; cd '${s.at(o).replaceAll("'", "'\\''")}' && echo out > a.txt; cat a.txt`, { changes: [s.at(o)] })], true)).results, ["inout"]); }
	fs.writeFileSync(path.join(s.own, "p.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13])); if (process.platform !== "win32") execFileSync("mkfifo", [path.join(s.own, "pipe")]);
	const r = await does(s, [read("p.png"), read("pipe")]); assert.deepEqual(states(r), ["failed", "failed"]); assert.match(r.results[0]!, /not text/); await s.bots.close();
});
