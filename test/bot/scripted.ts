// A model that does what the test says, and a clock the test moves. No key, no network.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Adapter, StreamOptions } from "@vincemakes/kiso-core";
import { Bots, type Bot, type BotsOptions, type Problem, type Step } from "../../src/bot/index.ts";

export const HOUR = 3_600_000, DAY = 24 * HOUR;
/** `says`: what it says before the step. */
export type Call = { readonly tool: string; readonly input: Record<string, unknown>; readonly says?: string };
export interface Asked { readonly line: string; readonly step: number; readonly system: string; readonly results: readonly string[]; readonly request: StreamOptions }
/** What the model does: says something, or calls a tool. `step` counts the requests made for this line so far. */
export type Script = (asked: Asked) => string | Call | Promise<string | Call>;

export const textOf = (content: unknown): string => typeof content === "string" ? content : (content as (string | { text?: string })[] ?? []).map((b) => typeof b === "string" ? b : b.text ?? "").join("");

let calls = 0;
export function scripted(script: Script, log: Asked[] = []): Adapter {
	return {
		async *stream(request) {
			const { messages } = request, from = messages.findLastIndex((m) => m.role === "user");
			const asked: Asked = {
				line: textOf([(messages[from] as { content: unknown }).content].flat().filter((b) => (b as { type?: string }).type !== "image").slice(0, 1)), step: messages.slice(from).filter((m) => m.role === "assistant").length, system: request.systemPrompt ?? "",
				results: messages.slice(from).filter((m) => m.role === "tool").map((m) => textOf((m as { content: unknown }).content)), request: structuredClone({ ...request, signal: undefined }) as StreamOptions,
			};
			log.push(asked);
			// Like a real connection, it breaks when the run is stopped.
			const broken = new Promise<never>((_, no) => request.signal?.addEventListener("abort", () => no(new Error("aborted")), { once: true }));
			const does = await Promise.race([script(asked), broken]);
			const text = typeof does === "string" ? does : does.says;
			if (text !== undefined) {
				yield { seq: 0, type: "text_start" };
				yield { seq: 0, type: "text_delta", text };
				yield { seq: 0, type: "text_end" };
			}
			if (typeof does !== "string") {
				const callId = `call-${process.pid}-${++calls}`;
				yield { seq: 0, type: "tool_call_start", callId, name: does.tool };
				yield { seq: 0, type: "tool_call_end", callId, name: does.tool, input: does.input };
			}
			yield { seq: 0, type: "stop", reason: typeof does === "string" ? "end_turn" : "tool_use" };
		},
	};
}

export const NEST: Bot = { id: "nest", name: "Nest", role: "You plan trips." };
export const newHome = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "oohki-bot-"));

export interface Set { bots: Bots; log: Asked[]; home: string; clock: { now: number } }
/** `trouble`: why a Bot's request is not even made. */
export function set(script: Script, options: Partial<BotsOptions> & { clock?: { now: number }; trouble?: (bot: string) => Problem | undefined } = {}): Set {
	const { clock = { now: Date.UTC(2026, 11, 23, 9) }, home = newHome(), trouble, ...rest } = options, log: Asked[] = [];
	const bots = new Bots({ home, now: () => clock.now, timeZone: "UTC", codes: (n) => `g${n}`, connect: ({ id }) => {
		const adapter = scripted(script, log);
		let why: Problem | undefined;
		return { model: "scripted", windowTokens: 1_000_000, ...(trouble ? { trouble: () => why, adapter: { async *stream(o) { why = trouble(id); if (why) throw Object.assign(new Error(why.message), { code: "quota", retryable: false }); yield* adapter.stream(o); } } } : { adapter }) };
	}, ...rest });
	if (!bots.list().length) bots.create(NEST);
	return { bots, log, home, clock };
}

export async function until<T>(look: () => T | Promise<T>, ms = 5_000): Promise<NonNullable<T>> {
	for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 10))) {
		const found = await look();
		if (found) return found;
	}
	throw new Error(`waited ${ms} ms for: ${look}`);
}

/** The smallest pictures there are: a red point and a blue one. */
export const [RED, BLUE] = ["iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC", "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC"].map((s) => Buffer.from(s, "base64")) as [Buffer, Buffer];

/** Something that waits for the person's yes, and does nothing without it: the Bot wants to look into a folder of theirs. */
export function aFolder() {
	const dir = fs.realpathSync(newHome());
	return { look: { tool: "read_file", input: { path: dir } } satisfies Call, opened: (bots: Bots, bot = "nest"): boolean => bots.opened(bot).includes(dir) };
}

/** Milliseconds of work in this, not of waiting: other tests run at the same time, and browsers beside them. */
export function workIn(what: () => void): number {
	const began = process.cpuUsage();
	what();
	const { user, system } = process.cpuUsage(began);
	return Math.round((user + system) / 1000);
}

/** Say it and wait for its end. */
export async function say(bots: Bots, text: string) {
	const id = bots.say("nest", text);
	await bots.quiet();
	return bots.turn(id)!;
}

export const cardOf = (bots: Bots) => until(() => bots.turns("nest").flatMap((t) => t.steps).find((s) => s.card)?.card);
export function gate() { let open = (): void => {}; const shut = new Promise<void>((r) => { open = r; }); return { shut, open }; }

/** A Bot that does the calls it is given for a line, one after another. */
export type Worker = Set & { readonly plans: Map<string, readonly Call[]> };
export function worker(options: Partial<BotsOptions> = {}): Worker {
	const plans = new Map<string, readonly Call[]>();
	return { ...set(({ line, step }) => plans.get(line)?.[step] ?? "done", options), plans };
}
let jobs = 0;
/** Says something that makes it do these calls, and answers its cards in turn. */
export async function does(s: Worker, calls: readonly Call[], ...answers: boolean[]): Promise<{ steps: readonly Step[]; asked: readonly Step[]; results: string[] }> { return doesFor(s, `job ${++jobs}`, calls, ...answers); }
/** The same with a line of one's own. */
export async function doesFor(s: Worker, line: string, calls: readonly Call[], ...answers: boolean[]): Promise<{ steps: readonly Step[]; asked: readonly Step[]; results: string[] }> {
	const asked: Step[] = []; s.plans.set(line, calls);
	const id = s.bots.say("nest", line), end = s.bots.quiet().then(() => "over" as const), now = () => s.bots.turn(id)!.steps;
	for (let over = false; !over;) {
		over = await Promise.race([end, new Promise((r) => setTimeout(r, 5))]) === "over"; const step = now().find((x) => x.card && !asked.some((a) => a.card === x.card));
		if (over || !step) continue;
		asked.push(step); const yes = answers.shift(); assert.notEqual(yes, undefined, `asked without need: ${step.tool} ${JSON.stringify(step.input)}`); await s.bots.answer("nest", step.card!, yes!);
	}
	assert.equal(answers.length, 0, "asked less often than expected"); return { steps: now(), asked, results: now().map((x) => x.result ?? "") };
}
