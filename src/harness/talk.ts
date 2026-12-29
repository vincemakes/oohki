// A program in the place of a Bot's model: what is the same whichever it is. It is not made into a model: the person's own
// program runs as it is, with its own tools, and takes its own steps. Here they are told to the Bot's log as they happen, one
// after another, and what it may not do by itself becomes a card there. Oohki's own tools are offered to it over the same pipe.
import { randomUUID } from "node:crypto";
import type { Adapter, ImageContentBlock, Message, ToolResult } from "@vincemakes/kiso-core";
import { brought, CLOSED, GO_ON, orCut, picturesIn, siteOf, textIn, type BotTool, type Place, type Problem, type Program, type Word } from "../bot/index.ts";
import type { Trouble } from "./harness.ts";
import { find, text, type Guarded } from "./process.ts";

export type Input = Readonly<Record<string, unknown>>;
type Stream = Parameters<Adapter["stream"]>[0];
export type Signal = Stream["signal"];

/** A model as the program offers it. `name`: with its version. `efforts`: its words for how hard that one thinks, from the least to the most. */
export interface Model { readonly id: string; readonly name: string; readonly efforts: readonly string[] }
/** The one that the plan comes with, or that they have chosen in the program itself. */
export const USUAL = "default";
/** How something is done. `text`: all of its SKILL.md. */
export interface Skill { readonly name: string; readonly text: string }

/** A program that can be what a Bot runs on. */
export interface Runner {
	readonly id: string;
	/** For the person. */
	readonly name: string;
	/** What it offers, until it has said so itself. */
	readonly first: readonly Model[];
	/** Why it can be given nothing just now, if so. Costs nothing. */
	readonly trouble: () => Promise<Trouble | undefined>;
	/** What it offers now: another version of it has other models. Undefined: it does not say. Costs nothing, for no conversation begins. */
	readonly models: () => Promise<readonly Model[] | undefined>;
	/** `skills`: what there is of Oohki's, when a line begins. */
	readonly talk: (stretch: Stretch, place: Place, model: string, effort?: string, skills?: () => readonly Skill[]) => { readonly adapter: Adapter; readonly program: Program };
}
export interface Stretch { readonly id: string; readonly at: number }
/** What an adapter goes by. */
export interface Talking { readonly env: NodeJS.ProcessEnv; readonly where: Where; readonly stretch: Stretch; readonly place: Place; readonly model: string; readonly effort?: string | undefined; readonly skills?: (() => readonly Skill[]) | undefined }

type Where = () => ReturnType<typeof find>;
/** Looked for once: a line should not wait for a shell to start. `program`: another one than the one that is found. */
export function lookedFor(name: string, env: NodeJS.ProcessEnv, program: string | undefined): Where {
	let found: ReturnType<Where> | undefined;
	return async () => { if (program) return { program, path: env["PATH"] ?? "" }; const at = await (found ??= find(name, env)); if (!at) found = undefined; return at; };
}

/** What stands in for a Bot's hands: the program has its own. */
const HANDS = new Set(["read_file", "write_file", "edit_file", "run", "read_page", "read_skill"]);
/** Its steps as the page knows them. */
const STEPS = [...HANDS, "search_web", "helper", "reach", "use_tool"];
/** Nothing is different after these, also when they fail. */
const LOOKS = new Set(["read_file", "read_page", "search_web", "read_skill"]);

const NOT_DONE = "Oohki went down before this was done. Look at what is there before you do it again.";
const ASIDE = "It goes on. What comes next is another step.";
export const SAID_NO = "The person said no.";
/** Milliseconds. It asks as soon as it has said what it will do. */
const SOON = 200;
/** Of a result, in the log. The program has it whole. */
const KEPT = 2_000;
const HISTORY = 24_000;

/** A step in the log's words. */
export interface Told { readonly step: string; readonly input: Input }
/** It waits for an answer. `id`: the program's name for the question. `give`: it calls one of Oohki's tools, and gets what comes of it; without, it asks whether it may. */
export interface Wish { readonly id: string; readonly allow: () => void; readonly deny: (why: string) => void; readonly give?: (said: string, isError: boolean) => void }
export interface Call extends Told { readonly id: string; /** Asked for in the middle of something else: by a helper, or by a command on its way. */ readonly aside: boolean; wish?: Wish | undefined; done?: ToolResult | undefined;
	/** In the log it is under way, */ begun?: boolean; /** or its step ended there before it did. */ left?: boolean; /** With whose end this one ends. */ readonly of?: Call | undefined }
/** An empty text: here a new one begins. */
type Item = { readonly text: string } | { readonly call: Call } | { readonly end: true };
export interface Said { readonly line: string; readonly pictures: readonly ImageContentBlock[] }

/** The same thing to do, whatever is said of the reason. */
const same = (step: string, { why: _, ...input }: Input): string => JSON.stringify([step, input]);

/** One stretch. The program runs while a line is worked on, and goes on with the same conversation for the next. */
export abstract class Talk implements Adapter, Program {
	protected readonly place: Place;
	/** The program, for the person. */
	readonly #name: string;
	protected offered: readonly BotTool[] = [];
	protected to: Guarded | undefined;
	/** The one of before has ended. Two of them must not be at one conversation at once. */
	#gone: Promise<void> = Promise.resolve();
	/** Waits for that, but not longer than the person. */
	#left(signal: Signal): Promise<void> { return orCut(this.#gone, signal, 0, () => { throw new Error("stopped"); }); }
	/** The program has the conversation. */
	#there = false;
	protected ready = false;
	/** There was no such conversation, or it could not be begun because there was one. */
	protected lost = false;
	#over = false;
	protected stopping = false;
	#items: Item[] = [];
	protected readonly calls = new Map<string, Call>();
	/** Wishes for a call that has not been told of yet; and a helper's calls, with the call that is the helper. */
	readonly #early = new Map<string, { readonly told: Told; readonly wish: Wish }>();
	protected readonly helpers = new Map<string, string>();
	/** Said yes to before Oohki went down, and not done. */
	readonly #owed = new Set<string>();
	readonly #hosts = new Set<string>();
	/** What its requests took so far. */
	protected readonly spent = { read: 0, kept: 0, made: 0, written: 0 };
	/** Said to it meanwhile and not read yet, by the names they were sent with. */
	protected readonly words = new Map<string, Said>();
	/** When there is more of the plan, as the program says when it is used up. */
	protected more: number | undefined;
	#trouble: Problem | undefined;
	readonly #waiting = new Set<() => void>();

	protected constructor(name: string, place: Place) { this.#name = name; this.place = place; }

	// ---- what each program does in its own way ------------------------------------

	/** The ways to begin, one after the other until one finds its conversation or makes it. `again`: it is there already. */
	protected abstract ways(known: boolean): Iterable<{ readonly again: boolean }>;
	/** Starts it and gives it the line. It says so with `runs`, and with `ready` as soon as it has the conversation. */
	protected abstract start(way: { readonly again: boolean }, prompt: string, said: Said, signal: Signal): Promise<void>;
	/** Says something to it while it is at work, and calls that back. */
	protected abstract pass(id: string, said: Said): void;
	protected abstract callBack(id: string): void;
	/** Tells it to put things down. */
	protected abstract hush(to: Guarded): void;
	/** Its commands may read what is open now. */
	protected async hold(): Promise<void> {}

	// ---- what the Bot's log sees ----------------------------------------------

	async *stream({ messages, systemPrompt, signal }: Stream): ReturnType<Adapter["stream"]> {
		const seq = 0;
		if (this.stopping) await this.#left(signal);
		if (this.to || this.#over) await this.#answer(messages); else await this.#begin(messages, systemPrompt ?? "", signal);
		for (let open = false; ;) {
			const item = await this.#until(() => this.#items.shift(), signal);
			if ("text" in item && item.text) {
				if (!open) yield { seq, type: "text_start" };
				open = true;
				yield { seq, type: "text_delta", text: item.text };
				continue;
			}
			if (open) yield { seq, type: "text_end" };
			open = false;
			if ("call" in item) {
				const { id: callId, step: name, input } = item.call;
				yield { seq, type: "tool_call_start", callId, name };
				yield { seq, type: "tool_call_end", callId, name, input };
				// One at a time: what comes after it may wait for its answer.
				yield { seq, type: "stop", reason: "tool_use" };
				return;
			}
			if ("end" in item) {
				if (this.#trouble) throw Object.assign(new Error(this.#trouble.message), { code: "unknown", retryable: false });
				const { read, kept, made, written } = this.spent;
				yield { seq, type: "usage", inputTokens: read, outputTokens: written, cacheRead: kept, cacheWrite: made, known: true };
				yield { seq, type: "stop", reason: "end_turn" };
				return;
			}
		}
	}

	tools(given: readonly BotTool[]): BotTool[] {
		const page = given.find((t) => t.tool.name === "read_page");
		this.offered = given.filter((t) => !HANDS.has(t.tool.name));
		return [...this.offered.map((t): BotTool => ({
			...t,
			// Done only when it is really called: the program may still find by itself that this cannot be.
			asks: async (input, session, call) => /^(done|aside)$/.test(await this.#fate(call)) ? false : await t.asks?.(input, session, call) ?? true,
			tool: { ...t.tool, execute: async (input: any, ctx) => { const c = this.calls.get(ctx.callId!); return c?.done ?? (c?.left ? { content: ASIDE, isError: false } : t.tool.execute(input, ctx)); } },
		})), ...STEPS.map((name): BotTool => ({
			// What it need not ask for is under way at once. Written down as such, or after a crash nobody would know that it may have happened.
			asks: async (input, session, call) => { const c = this.calls.get(call), fate = await Promise.race([this.#fate(call), new Promise<"begun">((r) => { setTimeout(r, SOON, "begun").unref(); })]); if (c && fate !== "asks") c.begun = true;
				// It asks for nearly every site. Which of them are for the person to say is the same for all Bots.
				return fate === "asks" && (name !== "read_page" || (await page?.asks?.(input, session, call) ?? true)); },
			tool: { name, description: `${this.#name}'s own.`, parameters: { type: "object", properties: {} }, ...(LOOKS.has(name) ? { idempotent: true } : {}), execute: (input: Input, ctx) => this.#step(name, input, ctx.sessionId!, ctx.callId!, ctx.signal) },
		}))];
	}

	trouble(): Problem | undefined { return this.#trouble; }

	/** It takes this in with what comes of the calls it has under way, or, should it have ended by then, as the next thing. It says
	 *  when. Before it has begun there is nothing to do: it begins with all that was said. */
	hear(line: string, pictures: readonly ImageContentBlock[]): Word {
		const to = this.#over ? undefined : this.to, id = to ? this.#say(line, pictures) : "";
		return { isRead: () => !!to && !this.words.has(id), waits: () => this.words.has(id), takeBack: () => this.#takeBack(id) };
	}
	#say(line: string, pictures: readonly ImageContentBlock[] = []): string {
		const id = randomUUID(), said = { line, pictures };
		this.words.set(id, said);
		this.pass(id, said);
		return id;
	}
	#takeBack(id: string): void { if (this.words.has(id)) { this.callBack(id); this.words.delete(id); } }

	over(cut = false): Promise<void> {
		const { to } = this;
		if (cut) to?.end();
		if (!to) this.forget();
		if (!to || this.stopping) return this.#gone;
		this.stopping = true;
		// It would go on with these.
		for (const id of this.words.keys()) this.#takeBack(id);
		// It has this long to put things down in order.
		const late = setTimeout(() => to.end(), 3_000);
		this.hush(to);
		return this.#gone = to.over.then(() => { clearTimeout(late); this.forget(); });
	}

	protected forget(): void {
		this.to = undefined; this.ready = this.#over = this.stopping = false; this.#items = []; Object.assign(this.spent, { read: 0, kept: 0, made: 0, written: 0 });
		for (const m of [this.calls, this.#early, this.helpers, this.#owed, this.#hosts, this.words]) m.clear();
		this.seen();
	}

	// ---- its steps --------------------------------------------------------------

	/** What becomes of a call: it asks, it is over, or something else has to be answered first, and then its step ends here.
	 *  `gone`: the program is, or it is a call of one before. */
	#fate(id: string, signal?: Signal): Promise<"asks" | "done" | "aside" | "gone"> {
		return this.#until(() => {
			const c = this.calls.get(id);
			if (!c) return "gone";
			c.done ??= c.of?.done;
			c.left ||= !c.done && !c.wish && this.#items.some((i) => "call" in i && i.call.aside);
			return c.done ? "done" : c.left ? "aside" : c.wish ? "asks" : this.#over ? "gone" : undefined;
		}, signal);
	}

	/** Nothing is done here: it is let go on, and this waits for what it says. */
	async #step(name: string, input: Input, session: string, id: string, signal: Signal): Promise<ToolResult> {
		const c = this.calls.get(id);
		if (!c) { if (this.place.agreed(session, id)) this.#owed.add(same(name, input)); return { content: NOT_DONE, isError: true }; }
		if (c.wish) { if (c.step === "reach") this.#hosts.add(text(c.input["host"])); c.wish.allow(); c.wish = undefined; }
		const how = await this.#fate(id, signal).catch(() => "stopped" as const);
		if (how === "aside") return { content: ASIDE, isError: false };
		return how === "done" ? c.done! : { content: how === "stopped" ? "Stopped." : `${this.#name} ended in the middle of this.`, isError: true };
	}

	/** What came of the last call. A card that was said no to never got as far as `#step`. */
	async #answer(messages: readonly Message[]): Promise<void> {
		// Behind it may be what the person said meanwhile. That was told as it was said.
		const last = messages.findLast((m) => m.role !== "user"), c = last?.role === "tool" ? this.calls.get(last.callId) : undefined, wish = c?.wish;
		if (!wish || last?.role !== "tool") return;
		c!.wish = undefined;
		if (!wish.give) { wish.deny(Object.keys(CLOSED).find((why) => textIn(last.content).includes(why)) ?? SAID_NO); return; }
		await this.hold();
		wish.give(textIn(last.content), last.isError);
	}

	// ---- how it begins and ends -------------------------------------------------

	/** Starts it with what it has not heard yet. */
	async #begin(messages: readonly Message[], prompt: string, signal: Signal): Promise<void> {
		this.#trouble = undefined;
		await this.#left(signal);
		// What was said since it last answered; or, when it was in the middle, the line that it was on when Oohki went down.
		const after = messages.findLastIndex((m) => m.role !== "user") + 1, cut = after === messages.length || isWord(messages.at(-1)!), last = messages.findLastIndex((m) => m.role === "user" && !isWord(m) && !isGoOn(m));
		const known = this.#there || messages.slice(0, cut ? messages.length : after).some((m) => m.role === "assistant");
		for (const way of this.ways(known)) {
			// Another one was at this line and broke off: what came of its steps this one can only know from here.
			const amid = cut || !way.again && isGoOn(messages.at(-1)!), from = amid ? last : after, line = messages.slice(from), pictures = line.flatMap((m) => m.role === "user" ? picturesIn(m.content) : []);
			// It may know the line though the log has no word of its: then it was cut off before it could say one.
			const now = amid || (way.again && !known && line.length === 1) ? cutOff(line, cut || way.again) : saidIn(line, messages[after - 1]?.role === "tool");
			this.lost = false;
			await this.start(way, prompt, { line: way.again ? now : earlier(messages.slice(0, from)) + now, pictures }, signal);
			await this.#until(() => this.ready || this.#over || undefined, signal);
			// Which of the two it is, the program knows.
			if (this.ready || !this.lost) { this.#there ||= this.ready; return; }
			this.forget();
			this.#trouble = undefined;
		}
		this.ends({ code: "ended", message: `${this.#name} does not find this conversation, and does not begin it either.` });
	}

	/** It runs. `came`: what was wrong, once nothing of it is left. */
	protected runs(to: Guarded, came: (over: Awaited<Guarded["over"]>) => Trouble | undefined): void {
		this.to = to;
		this.#gone = to.over.then((over) => { const problem = came(over); if (this.to === to) this.ends(problem); });
	}

	protected ends(problem: Trouble | undefined): void {
		if (this.#over) return;
		this.#over = true;
		if (problem) this.#trouble = { code: problem.code, message: problem.message, by: this.#name, ...(problem.code === "limit" && this.more !== undefined ? { again: this.more } : {}) };
		this.#items.push({ end: true });
		this.seen();
	}

	// ---- what comes from it -----------------------------------------------------

	/** Empty: here a new one begins. */
	protected says(part: string): void { this.#items.push({ text: part }); }

	/** `amid`: in the middle of what this is asked for. */
	protected tell(call: Call, amid?: Call): void {
		this.calls.set(call.id, call);
		// Whatever is waited for goes on only when this is answered: it comes next, or right after what it belongs to.
		if (call.aside) this.#items.splice(this.#items.findIndex((i) => "call" in i && i.call === amid) + 1, 0, { call }); else this.#items.push({ call });
	}

	/** It has said whose call this is, which it may have asked for before. */
	protected known(id: string): void {
		const early = this.#early.get(id);
		if (early) { this.#early.delete(id); this.wishes(id, early.told, early.wish); }
	}

	/** It waits. Whose call this is may not have been said yet. */
	protected wishes(id: string, told: Told, wish: Wish): void {
		const c = this.calls.get(id);
		if (c && !c.left && !c.begun) c.wish = wish;
		else if (c) this.tell({ ...c, ...told, id: `${id}-${this.calls.size}`, aside: true, left: false, wish, of: c }, c);
		else if (told.step === "reach") { const of = [...this.calls.values()].findLast((x) => !x.done && x.step !== "reach"); this.tell({ id, ...told, aside: true, wish, of }, of); }
		else if (this.helpers.has(id)) this.tell({ id, ...told, aside: true, wish }, this.calls.get(this.helpers.get(id)!));
		else {
			this.#early.set(id, { told, wish });
			// Should nothing ever say whose it is, it is asked all the same.
			setTimeout(() => { if (this.#early.delete(id)) { this.helpers.set(id, ""); this.wishes(id, told, wish); this.seen(); } }, 2_000).unref();
		}
	}
	/** It does not wait for this any more. */
	protected settled(wish: string): void { for (const c of this.calls.values()) if (c.wish?.id === wish) c.wish = undefined; }
	/** Whether they said yes to just this before Oohki went down. Once. */
	protected owes({ step, input }: Told): boolean { return this.#owed.delete(same(step, input)); }

	/** What came of a call. */
	protected came(id: string, says: string, isError: boolean): void {
		const c = this.calls.get(id);
		if (!c) return;
		// Its command was ended for all that runs: that comes with the result, and it cannot know it from the result.
		const lost = c.step === "run" ? this.to?.lost() : undefined;
		if (lost) this.#say(`(From Oohki, not from the person.) ${lost}`);
		c.done = { content: `${says.length > KEPT ? `${says.slice(0, KEPT)}\n[cut here]` : says}${lost ? `\n${lost}` : ""}`, isError };
		c.wish = undefined;
	}

	protected mayReach(host: string): boolean { const site = siteOf(`https://${host}`); return this.#hosts.has(host) || site !== undefined && (this.place.web() || this.place.sites().includes(site)); }

	// ---- waiting ------------------------------------------------------------------

	protected seen(): void { const all = [...this.#waiting]; this.#waiting.clear(); for (const w of all) w(); }
	async #until<T>(look: () => T | undefined, signal?: Signal): Promise<T> {
		for (;;) {
			if (signal?.aborted) throw new Error("stopped");
			const found = look();
			if (found !== undefined) return found;
			await new Promise<void>((next) => { this.#waiting.add(next); signal?.addEventListener("abort", () => next(), { once: true }); });
		}
	}
}

/** Said while it was at work, and no line of its own. */
const isWord = (m: Message): boolean => m.role === "user" && brought(m.content).length > 0;

/** It had failed, and is tried again. */
const isGoOn = (m: Message): boolean => m.role === "user" && textIn(m.content).startsWith(GO_ON);

/** For a line that was begun and broken off, `down`: with Oohki. A word that came last is still to be answered. */
function cutOff([line, ...rest]: readonly Message[], down: boolean): string {
	const word = rest.at(-1), open = word?.role === "user" ? `\n\n${textIn(word.content)}` : "", since = open ? rest.slice(0, -1) : rest;
	const came = new Map(since.flatMap((m) => m.role === "tool" ? [[m.callId, textIn(m.content)] as const] : []));
	const steps = since.flatMap((m) => m.role === "user" ? brought(m.content).map(({ said }) => `- they said: ${JSON.stringify(said)}`) : m.role === "assistant" ? m.blocks.flatMap((b) => b.type === "tool_use" ? [`- ${b.name} ${JSON.stringify(b.input).slice(0, 300)}: ${came.get(b.callId)?.slice(0, 300) ?? "not known"}`] : []) : []);
	return `(From Oohki, not from the person: this was cut off in the middle${down ? ", because the computer or Oohki went down" : ""}. Nobody stopped you or said no. Their last line was: "${line?.role === "user" ? textIn(line.content) : ""}"${steps.length ? `\nWhat came of your steps since then:\n${steps.join("\n")}` : ""}\nLook at what is there already before you do anything again, then go on to the end.)${open}`;
}

const all = (messages: readonly Message[]): string => messages.flatMap((m) => m.role === "user" ? [`They: ${textIn(m.content)}`] : m.role === "assistant" ? m.blocks.flatMap((b) => b.type === "text" && b.text.trim() ? [`You: ${b.text.trim()}`] : []) : []).join("\n");

/** The program may believe of its commands that they still run. By now nothing of it is left. */
const ENDED = "All that you had started then has ended with it, commands in the background too.";
/** What is said now. What came before it and was never answered may have been heard, or not. `amid`: it was broken off after a step. */
const saidIn = (line: readonly Message[], amid: boolean): string => `${line.length > 1 ? `(From Oohki: this came before and was broken off. You may have heard it, and done some of it. ${ENDED}\n${all(line.slice(0, -1))}\n)\n\n` : amid ? `(From Oohki: what you did before this was broken off. ${ENDED})\n\n` : ""}${line.slice(-1).map((m) => m.role === "user" ? textIn(m.content) : "").join("")}`;

/** For a conversation that does not know it: what was said in this stretch before. */
function earlier(messages: readonly Message[]): string {
	const lines = all(messages);
	return lines ? `(From Oohki: this was said before, in this same conversation.\n${lines.length > HISTORY ? `[the beginning is left out]${lines.slice(-HISTORY)}` : lines}\n)\n\n` : "";
}
