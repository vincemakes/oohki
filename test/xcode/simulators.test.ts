// Whose simulator it is, and how many there are. They are made up: none of this computer's is looked at.
import test from "node:test";
import assert from "node:assert/strict";
import { GB, Room, type Process } from "../../src/app/room.ts";
import { Simulators } from "../../src/xcode/simulators.ts";
import { newHome } from "../bot/scripted.ts";

const [mine, one, two] = ["1", "A", "B"].map((x) => `${x.repeat(8)}-0000-0000-0000-000000000000`) as [string, string, string];
const command = (pid: number, id: string): Process => ({ pid, parent: process.pid, group: pid, size: 1e6, spent: 0, says: `xcodebuild build -destination id=${id}` });
function set(limit = 16) {
	const shut: string[] = []; let now = 0, busy = true, rows: Process[] = [];
	const watch = new Simulators({ sizes: async () => new Map(rows.map((x) => [x.pid, 1.5 * GB])), shut: (id) => { shut.push(id); }, now: () => now });
	const r = new Room({ home: newHome(), limits: { memory: limit, disk: null, cores: null }, busy: () => busy, look: async () => rows, count: async () => 0, free: () => 100 * GB, now: () => now, tell: () => {}, end: () => {} }); r.counts(watch);
	return {
		r, watch, rest: (on: boolean) => { busy = !on; }, wait: (ms: number) => { now += ms; },
		sim: (pid: number, id: string): Process[] => [{ pid, parent: 1, group: pid, size: 9 * GB, spent: 0, says: `launchd_sim /Users/x/Library/Developer/CoreSimulator/Devices/${id}/data/var/run/launchd_bootstrap.plist` }, { pid: pid + 1, parent: pid, group: pid + 1, size: 9 * GB, spent: now / 1_000, says: "/x/SpringBoard" }],
		next: async (...all: Process[][]): Promise<string[]> => { rows = all.flat(); now += 5_000; shut.length = 0; await r.look(); return [...shut]; },
	};
}

test("an iPhone simulator that a Bot has started counts, one at a time and not for ever; the person's own is left alone", async () => {
	const { r, sim, next, rest, wait, watch } = set();
	assert.deepEqual(await next(sim(100, mine)), []); assert.deepEqual(await next(sim(100, mine), [command(50, mine)]), []); assert.equal(r.page.memory, 0, "it was there before");
	assert.deepEqual(await next(sim(100, mine), [command(51, one)]), []); assert.deepEqual(await next(sim(100, mine), [command(51, one)], sim(200, one)), []); await next(sim(100, mine), [command(51, one)], sim(200, one)); assert.deepEqual([r.page.memory, r.page.cores], [3, 1]);
	assert.deepEqual(await next(sim(100, mine), [command(51, one), command(52, two)], sim(200, one), sim(300, two)), [two], "the second"); assert.deepEqual(await next(sim(100, mine), [command(51, one), command(52, two)], sim(200, one), sim(300, two)), [], "told once"); assert.match(watch.why(`boot ${two}`)!, /one at a time/); assert.equal(watch.why(two), undefined); assert.deepEqual(await next(sim(100, mine), sim(200, one)), []);
	rest(true); wait(200_000); assert.deepEqual(await next(sim(100, mine), sim(200, one)), [], "it may be used again soon"); wait(100_000); assert.deepEqual(await next(sim(100, mine), sim(200, one)), [one], "it was forgotten"); assert.match(watch.why(one)!, /5 minutes/); assert.deepEqual(await next(sim(100, mine)), []); assert.equal(r.page.memory, 0);
	// What the person starts while no Bot is at work is theirs, also when a Bot names it later.
	await next(sim(100, mine), sim(400, two)); rest(false); assert.deepEqual(await next(sim(100, mine), sim(400, two), [command(53, two)]), []); await next(sim(100, mine), sim(400, two), [command(53, two)]); assert.equal(r.page.memory, 0);
});

test("a command that has ended before the next look has named it all the same; what a Bot used an hour ago is the person's when they start it", async () => {
	const { r, sim, next, wait, watch } = set(); await next(); watch.named(`xcrun simctl boot ${one}`); await next(sim(200, one)); assert.equal(r.page.memory, 3); await next();
	wait(3_600_000); await next(); assert.deepEqual(await next(sim(200, one)), []); wait(3_600_000); assert.deepEqual(await next(sim(200, one)), []); assert.equal(r.page.memory, 0);
});

test("over the memory that is allowed it is shut, and the Bot is told why", async () => {
	const { r, sim, next, watch } = set(2); await next(); watch.named(one); assert.deepEqual(await next(sim(200, one)), [one]); assert.equal(watch.why(one), `Oohki shut down the simulator ${one}: what runs for all Bots took more than the 2 GB of memory that the person allows. Run less at once.`); await next(); assert.equal(r.page.memory, 0);
});
