// How much of the computer the Bots may take. With real programs and real memory where that is what can go wrong.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { GB, Room, roomFor, type Process, type RoomOptions } from "../../src/app/room.ts";
import { guarded, guards, isThere, programs, type Guarded } from "../../src/harness/process.ts";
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
const room = (more: Partial<RoomOptions> = {}): Room => new Room({ home: newHome(), limits: { memory: null, disk: null }, busy: () => true, ...more });

test("over the memory that is allowed the largest command is ended, and not the program that began it", async () => {
	const p = await program({ commands: [90, 300] }), [small, large] = p.commands, r = room({ limits: { memory: 0.35, disk: null } }); await until(async () => { await r.look(); return !isAlive(large!); }, 10_000);
	await r.look(); assert.deepEqual([isAlive(small!), isAlive(p.pid)], [true, true]); assert.ok(r.page.memory < 0.35, String(r.page.memory)); r.limits = { memory: null, disk: null }; await r.look(); assert.equal(isAlive(small!), true);
	p.to.end(); await p.to.over; await until(async () => { await r.look(); return !isAlive(small!); }); await until(() => !isThere(p.pid), 8_000); assert.equal(programs.has(p.pid), false);
});

test("a program that takes too much by itself is ended too, and it is said why", async () => {
	const p = await program({ own: 300 }), r = room({ limits: { memory: 0.2, disk: null } }); await until(async () => { await r.look(); return !isAlive(p.pid); }, 10_000); const { why } = await p.to.over; assert.match(why!, /more than the 0\.2 GB of memory/);
});

test("what a program leaves behind is ended after it, and nothing that others have begun", async () => {
	const other = spawn(process.execPath, ["-e", holds(1)], { detached: true, stdio: "ignore" }), p = await program({ commands: [1] }), r = room(); begun.add(other.pid!); await r.look(); p.to.send({}); await p.to.over; assert.equal(isAlive(p.commands[0]!), true, "nobody else ends it");
	await until(async () => { await r.look(); return !isAlive(p.commands[0]!); }); assert.equal(isAlive(other.pid!), true); other.kill("SIGKILL");
});

test("over the disk whoever still writes is ended, and who makes room is not", async () => {
	let taken = 10 * GB, free = 100 * GB, now = 0; const ended: number[] = [], rows: Process[] = [{ pid: 77_001, parent: process.pid, group: 77_001, size: 1e6 }], next = async (to: number, left = free): Promise<number[]> => { taken = to; free = left; now += 60_000; ended.length = 0; await r.look(); return [...ended]; };
	const r = room({ limits: { memory: null, disk: 20 }, look: async () => rows, count: async () => taken, free: () => free, end: (pid) => { ended.push(pid); }, now: () => now });
	assert.deepEqual(await next(10 * GB), []); assert.equal(r.tight, undefined); assert.deepEqual(await next(17 * GB), []); assert.match(r.tight!, /takes 17 GB of 20\. First delete/); assert.deepEqual(await next(21 * GB), [77_001]); assert.deepEqual(await next(20.5 * GB), [], "it deletes"); assert.deepEqual(await next(20.5 * GB + 1e6), [], "Oohki's own log"); assert.deepEqual(await next(12 * GB), []);
	r.limits = { memory: null, disk: null }; assert.deepEqual(await next(50 * GB), []); assert.deepEqual(await next(51 * GB, 4 * GB), [77_001], "hardly anything is left for the person");
	// Not counted again each time, but at once when much has gone.
	let counts = 0; const q = room({ look: async () => [], count: async () => { counts++; return GB; }, free: () => free, now: () => now }); await q.look(); now += 5_000; await q.look(); assert.equal(counts, 1); free -= 2 * GB; await q.look(); assert.equal(counts, 2);
});

test("over the disk its commands are ended, and neither the program nor who sees to its end", async () => {
	let taken = 21 * GB, now = 0; const p = await program({ commands: [1] }), r = room({ limits: { memory: null, disk: 20 }, count: async () => taken, now: () => now }); await r.look(); taken = 22 * GB; now = 60_000; await r.look(); await until(() => !isAlive(p.commands[0]!)); assert.equal(isAlive(p.pid), true);
	assert.equal(guards.size, 1); assert.equal(isAlive([...guards][0]!), true, "or nobody would end it when Oohki is gone"); p.to.end(); await p.to.over; await until(() => !isThere(p.pid), 8_000);
});

test("while nobody is at work nothing is looked at", async () => { let looks = 0; const r = room({ busy: () => false, look: async () => { looks++; return []; }, count: async () => 0 }); await r.look(); assert.equal(looks, 0); assert.equal(r.full, false); });

test("the limits are the person's: kept, told to the Bots and to the page, and only amounts are taken", async () => {
	const a = await app(), p = await a.page(), first = p.state().room; assert.deepEqual(first.limits, roomFor()); assert.deepEqual([roomFor(8 * GB).memory, roomFor(64 * GB).memory, roomFor(200 * GB).memory], [4, 16, 16]);
	assert.equal((await a.ask("room", { memory: 6, disk: null })).ok, true); await until(() => p.events.some((e) => e.type === "room" && e.room.limits.memory === 6 && e.room.limits.disk === null)); assert.match(a.oohki.room.told!, /may take 6 GB of memory together/);
	for (const memory of [0, -1, "8", 1e9]) assert.equal((await a.ask("room", { memory, disk: 1 } as never)).status, 400); p.close(); await a.close();
	const b = await app({ home: a.home, keys: a.keys }); assert.deepEqual(b.oohki.room.limits, { memory: 6, disk: null }); await b.close();
});
