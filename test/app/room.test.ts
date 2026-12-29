// How much of the computer the Bots may take. With real programs and real memory where that is what can go wrong.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { GB, Room, roomFor, type Process, type RoomOptions } from "../../src/app/room.ts";
import { guarded, guards, isThere, programs, type Guarded } from "../../src/harness/process.ts";
import { canBox, runBoxed } from "../../src/bot/index.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app } from "./page.ts";

/** Whatever a test that failed has left running. */
const begun = new Set<number>(); after(() => { for (const pid of begun) try { process.kill(pid, "SIGKILL"); } catch { /* it has ended */ } });
const isAlive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** Holds so many megabytes until it is ended. */
const holds = (mb: number): string => `const b = Buffer.alloc(${mb}e6, 1); setInterval(() => b[0], 1000);`;
/** A program that holds memory itself and begins commands, each in a group of its own. It says their numbers, and ends when it is told anything. */
async function program({ own = 0, commands = [] as number[] }): Promise<{ readonly to: Guarded; readonly pid: number; readonly commands: number[] }> {
	let said: number[] | undefined;
	const code = `${holds(own)} const { spawn } = require("node:child_process"); const all = ${JSON.stringify(commands.map(holds))}.map((c) => spawn(process.execPath, ["-e", c], { detached: true, stdio: "ignore" })); setTimeout(() => console.log(JSON.stringify({ pids: all.map((c) => c.pid) })), 400); process.stdin.on("data", () => process.exit(0));`;
	const to = guarded(process.execPath, ["-e", code], { cwd: newHome(), env: { PATH: process.env["PATH"]! }, hear: (m) => { said = m["pids"]; } });
	const pids = await until(() => said, 10_000);
	for (const pid of [to.pid!, ...pids]) begun.add(pid);
	return { to, pid: to.pid!, commands: pids };
}
const room = (more: Partial<RoomOptions> = {}): Room => new Room({ home: newHome(), limits: { memory: null, disk: null, cores: null }, busy: () => true, ...more });

test("over the memory that is allowed the largest command is ended, and not the program that began it", async () => {
	const p = await program({ commands: [90, 300] }), [small, large] = p.commands, r = room({ limits: { memory: 0.35, disk: null, cores: null } }); await until(async () => { await r.look(); return !isAlive(large!); }, 10_000);
	await r.look(); assert.deepEqual([isAlive(small!), isAlive(p.pid)], [true, true]); assert.ok(r.page.memory < 0.35, String(r.page.memory)); r.limits = { memory: null, disk: null, cores: null }; await r.look(); assert.equal(isAlive(small!), true);
	p.to.end(); await p.to.over; await until(async () => { await r.look(); return !isAlive(small!); }); await until(() => !isThere(p.pid), 8_000); assert.equal(programs.has(p.pid), false);
});

test("whoever began the command that is ended is told why: a program that a Bot runs on, and a command in a box", { skip: !canBox }, async () => {
	const p = await program({ commands: [300] }), home = newHome(), person = newHome(); let pid = 0; const ran = runBoxed(`echo $$; exec ${JSON.stringify(process.execPath)} -e ${JSON.stringify(holds(310))}`, { own: [home], look: [], change: [], shut: [], network: false, person, scratch: newHome(), seconds: 30, heard: (s) => { pid ||= Number(/^\d+$/m.exec(s)?.[0] ?? 0); /* the shell may complain in the same piece */ } }); await until(() => pid, 10_000); await new Promise((r) => setTimeout(r, 500));
	const r = room({ limits: { memory: 0.2, disk: null, cores: null } }); await until(async () => { await r.look(); return !isAlive(pid) && !isAlive(p.commands[0]!); }, 10_000); const why = "Oohki ended this command: what runs for all Bots took more than the 0.2 GB of memory that the person allows. Run less at once.";
	assert.equal((await ran).lost, why); assert.equal(p.to.lost(), why); assert.equal(p.to.lost(), undefined, "once"); p.to.end(); await p.to.over;
});

test("a program that takes too much by itself is ended too, and it is said why", async () => {
	const p = await program({ own: 300 }), r = room({ limits: { memory: 0.2, disk: null, cores: null } }); await until(async () => { await r.look(); return !isAlive(p.pid); }, 10_000); const { why } = await p.to.over; assert.match(why!, /more than the 0\.2 GB of memory/);
});

test("what a program leaves behind is ended after it, and nothing that others have begun", async () => {
	const other = spawn(process.execPath, ["-e", holds(1)], { detached: true, stdio: "ignore" }), p = await program({ commands: [1] }), r = room(); begun.add(other.pid!); await r.look(); p.to.send({}); await p.to.over; assert.equal(isAlive(p.commands[0]!), true, "nobody else ends it");
	await until(async () => { await r.look(); return !isAlive(p.commands[0]!); }); assert.equal(isAlive(other.pid!), true); other.kill("SIGKILL");
});

test("over the disk whoever still writes is ended, and who makes room is not", async () => {
	let taken = 10 * GB, free = 100 * GB, now = 0; const ended: number[] = [], rows: Process[] = [{ pid: 77_001, parent: process.pid, group: 77_001, size: 1e6, spent: 0, says: "sh" }], next = async (to: number, left = free): Promise<number[]> => { taken = to; free = left; now += 60_000; ended.length = 0; await r.look(); return [...ended]; };
	const r = room({ limits: { memory: null, disk: 20, cores: null }, look: async () => rows, count: async () => taken, free: () => free, end: (pid) => { ended.push(pid); }, now: () => now });
	assert.deepEqual(await next(10 * GB), []); assert.equal(r.tight, undefined); assert.deepEqual(await next(17 * GB), []); assert.match(r.tight!, /takes 17 GB of 20\. First delete/); assert.deepEqual(await next(21 * GB), [77_001]); assert.deepEqual(await next(20.5 * GB), [], "it deletes"); assert.deepEqual(await next(20.5 * GB + 1e6), [], "Oohki's own log"); assert.deepEqual(await next(12 * GB), []);
	r.limits = { memory: null, disk: null, cores: null }; assert.deepEqual(await next(50 * GB), []); assert.deepEqual(await next(51 * GB, 4 * GB), [77_001], "hardly anything is left for the person");
	// Not counted again each time, but at once when much has gone.
	let counts = 0; const q = room({ look: async () => [], count: async () => { counts++; return GB; }, free: () => free, now: () => now }); await q.look(); now += 5_000; await q.look(); assert.equal(counts, 1); free -= 2 * GB; await q.look(); assert.equal(counts, 2);
});

test("over the disk its commands are ended, and neither the program nor who sees to its end", async () => {
	let taken = 21 * GB, now = 0; const p = await program({ commands: [1] }), r = room({ limits: { memory: null, disk: 20, cores: null }, count: async () => taken, now: () => now }); await r.look(); taken = 22 * GB; now = 60_000; await r.look(); await until(() => !isAlive(p.commands[0]!)); assert.equal(isAlive(p.pid), true);
	assert.equal(guards.size, 1); assert.equal(isAlive([...guards][0]!), true, "or nobody would end it when Oohki is gone"); p.to.end(); await p.to.over; await until(() => !isThere(p.pid), 8_000);
});

test("while nobody is at work nothing is looked at", async () => { let looks = 0; const r = room({ busy: () => false, look: async () => { looks++; return []; }, count: async () => 0 }); await r.look(); assert.equal(looks, 0); assert.equal(r.full, false); });

test("the limits are the person's: kept and told to the page, and only amounts are taken", async () => {
	const a = await app(), p = await a.page(), first = p.state().room; assert.deepEqual(first.limits, roomFor()); assert.deepEqual([2, 10, 18].map((n) => roomFor(GB, n).cores), [2, 3, 6]); assert.deepEqual([roomFor(8 * GB).memory, roomFor(64 * GB).memory, roomFor(200 * GB).memory], [4, 16, 16]);
	assert.equal((await a.ask("room", { memory: 6, disk: null, cores: 2 })).ok, true); await until(() => p.events.some((e) => e.type === "room" && e.room.limits.memory === 6 && e.room.limits.disk === null));
	for (const n of [0, -1, "8", 1e9]) for (const given of [{ memory: n, disk: 1, cores: 1 }, { memory: 1, disk: 1, cores: n }, { memory: 1, disk: 1 }]) assert.equal((await a.ask("room", given as never)).status, 400); p.close(); await a.close();
	const b = await app({ home: a.home, keys: a.keys }); assert.deepEqual(b.oohki.room.limits, { memory: 6, disk: null, cores: 2 }); await b.close();
});

/** One that would take so many cores if it were left alone, and is held or not. */
const worker = (pid: number, cores: number) => { let spent = 0, at = Date.now(), still = false; const now = (): number => { const t = Date.now(); if (!still) spent += (t - at) / 1_000 * cores; at = t; return spent; }; return { pid, now, turn: (on: boolean) => { now(); still = !on; } }; };

test("over the processor that is allowed all commands get slower, none is ended, and with less to do they are left alone", async () => {
	const all = [...Array.from({ length: 10 }, (_, i) => worker(88_001 + i, 1)), worker(88_020, 6)], ended: number[] = [], quiet = new Set<number>();
	const look = async (): Promise<Process[]> => all.map((w) => ({ pid: w.pid, parent: process.pid, group: w.pid, size: 1e6, spent: w.now(), says: "node" })), sum = (): number => all.reduce((n, w) => n + w.now(), 0);
	const r = room({ limits: { memory: null, disk: null, cores: 4 }, look, count: async () => 0, end: (pid) => { ended.push(pid); }, tell: (pid, to) => { all.find((w) => w.pid === pid)!.turn(to === "SIGCONT"); if (to === "SIGSTOP") quiet.add(pid); } });
	r.start(); await new Promise((d) => setTimeout(d, 9_000)); const was = sum(), at = Date.now(), some = all.map((w) => w.now()); await new Promise((d) => setTimeout(d, 4_000)); const took = (sum() - was) / (Date.now() - at) * 1_000;
	assert.ok(took > 2.8 && took < 5.2, `${took} cores`); assert.ok(all.every((w, i) => w.now() > some[i]!), "each goes on"); assert.equal(quiet.size, 11); assert.ok(Math.abs(r.page.cores - 4) <= 1, String(r.page.cores)); assert.deepEqual(ended, []);
	r.limits = { memory: null, disk: null, cores: null }; r.changed(); const from = sum(), then = Date.now(); await new Promise((d) => setTimeout(d, 500)); assert.ok((sum() - from) / (Date.now() - then) * 1_000 > 15, "nobody is held any more"); await r.close();
});

test("what is held goes on when Oohki ends, and a real command is held", { skip: process.platform !== "darwin" }, async () => {
	const p = spawn(process.execPath, ["-e", "for (;;);"], { stdio: "ignore" }), r = room({ limits: { memory: null, disk: null, cores: 0.3 } }), state = async (): Promise<string> => { const s = spawn("/bin/ps", ["-o", "state=", "-p", String(p.pid)]); let out = ""; for await (const x of s.stdout) out += x; return out.trim(); }; begun.add(p.pid!);
	r.start(); await until(async () => /^T/.test(await state()), 15_000); await r.close(); for (let i = 0; i < 5; i++) { assert.match(await state(), /^R/); await new Promise((d) => setTimeout(d, 60)); } p.kill("SIGKILL");
});

test("what the system has begun for them counts too: its memory and its share of the processor. It is ended after commands and before a program, and looked at until it is gone", async () => {
	let busy = true, now = 0, size = 3 * GB, there = true, begun = true, rests = 0; const ended: string[] = [], p = await program({ own: 60 }), rows = (): Process[] => !begun ? [] : [{ pid: p.pid, parent: process.pid, group: p.pid, size: 2 * GB, spent: 0, says: "program" }, { pid: 88_100, parent: 1, group: 88_100, size: 9 * GB, spent: now / 1_000, says: "theirs" }, ...(ended.includes("88200") ? [] : [{ pid: 88_200, parent: p.pid, group: 88_200, size: 1 * GB, spent: 0, says: "sh" }])];
	const r = room({ limits: { memory: 8, disk: null, cores: 1 }, busy: () => busy, look: async () => rows(), count: async () => 0, now: () => now, end: (pid) => { ended.push(String(pid)); }, tell: () => {} }), next = async (): Promise<string[]> => { ended.length = 0; now += 5_000; await r.look(); return [...ended]; };
	const outside = { look: async (all: readonly Process[], commands: readonly Process[]) => { assert.deepEqual(commands.map((c) => c.pid), begun ? [88_200] : []); return there ? [{ size, parts: all.filter((x) => x.pid === 88_100), end: (why: string) => { ended.push(why); } }] : []; }, rest: () => { rests++; } };
	r.counts(outside); r.counts(outside); assert.deepEqual(await next(), []); await next(); assert.deepEqual([r.page.memory, r.page.cores], [6, 1], "once, and by its own count");
	busy = false; await next(); assert.deepEqual([r.page.memory, rests], [6, 0], "it is still there"); size = 7 * GB; const all = await next(); assert.equal(all[0], "88200"); assert.match(all[1]!, /^what runs for all Bots took more than the 8 GB/); assert.equal(all.length, 2, "the program is left alone");
	begun = false; size = GB; await next(); await next(); assert.deepEqual([r.page.memory, rests], [1, 0], "all else has ended"); there = false; await next(); await next(); assert.deepEqual([r.page.memory, rests], [0, 1]); p.to.end(); await p.to.over;
});
